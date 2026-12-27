import crypto from 'crypto';
import {
  ALLOWED_CHAPTER_PANEL_MIME_TYPES,
  CHAPTER_PANEL_MAX_BYTES,
  getPublicImageKitStatus,
  type PublicImageKitStatus,
} from './imagekit.js';

export interface MediaStorageConfig {
  provider: 'local_dev' | 'gcs' | 's3' | 'r2' | 'imagekit';
  bucketConfigured: boolean;
  cdnBaseUrl: string | null;
  imagekit: PublicImageKitStatus;
  maxImageBytes: number;
  maxVideoBytes: number;
  maxAudioBytes: number;
  maxInlineDataUriBytes: number;
  supportedFormats: string[];
  recommendedProductionTransforms: {
    avatar: string;
    cover: string;
    panel: string;
  };
}

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const ALLOWED_VIDEO_MIME_TYPES = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime',
]);

export const ALLOWED_AUDIO_MIME_TYPES = new Set([
  'audio/mpeg',
  'audio/mp4',
  'audio/webm',
  'audio/ogg',
  'audio/wav',
]);

const MEDIA_SIGNING_KEY =
  process.env.MEDIA_SIGNING_SECRET && process.env.MEDIA_SIGNING_SECRET.trim().length >= 16
    ? process.env.MEDIA_SIGNING_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

export function getMediaStorageConfig(): MediaStorageConfig {
  const rawProvider = (process.env.STORAGE_PROVIDER || 'local_dev').toLowerCase();
  const bucket = process.env.STORAGE_BUCKET?.trim() || '';
  const cdnBase = process.env.STORAGE_CDN_URL?.trim() || '';
  const imagekitStatus = getPublicImageKitStatus();
  const provider: MediaStorageConfig['provider'] = imagekitStatus.configured
    ? 'imagekit'
    : bucket && (rawProvider === 'gcs' || rawProvider === 's3' || rawProvider === 'r2')
    ? rawProvider
    : 'local_dev';

  return {
    provider,
    bucketConfigured: Boolean(imagekitStatus.configured || bucket),
    cdnBaseUrl: imagekitStatus.urlEndpoint || cdnBase || null,
    imagekit: imagekitStatus,
    maxImageBytes: CHAPTER_PANEL_MAX_BYTES, // 5 MB
    maxVideoBytes: 20 * 1024 * 1024, // 20 MB
    maxAudioBytes: 5 * 1024 * 1024, // 5 MB
    maxInlineDataUriBytes: 512 * 1024, // 512 KB cap for inline DM/story JSON records
    supportedFormats: [
      ...ALLOWED_IMAGE_MIME_TYPES,
      ...ALLOWED_VIDEO_MIME_TYPES,
      ...ALLOWED_AUDIO_MIME_TYPES,
    ],
    recommendedProductionTransforms: {
      avatar: 'format=auto,width=300,height=300,fit=cover,quality=80',
      cover: 'format=auto,width=720,quality=82',
      panel: 'format=auto,width=1080,quality=82',
    },
  };
}

export function validateUploadMetadata(input: {
  mimeType: unknown;
  sizeBytes: unknown;
  visibility?: unknown;
  purpose?: unknown;
}): { ok: true; mimeType: string; sizeBytes: number; visibility: 'public' | 'private'; maxBytes: number } | { ok: false; error: string } {
  const rawMime = typeof input.mimeType === 'string' ? input.mimeType.trim().toLowerCase() : '';
  const mime = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  const purpose = typeof input.purpose === 'string' ? input.purpose.trim().toLowerCase() : '';
  const size = typeof input.sizeBytes === 'number' && Number.isFinite(input.sizeBytes) ? Math.floor(input.sizeBytes) : -1;
  const cfg = getMediaStorageConfig();

  if (purpose === 'chapter_panel' || purpose === 'chapter_image') {
    if (!(ALLOWED_CHAPTER_PANEL_MIME_TYPES as readonly string[]).includes(mime)) {
      return {
        ok: false,
        error: 'Chapter panels only support image/jpeg, image/png, and image/webp.',
      };
    }
  }

  let maxBytes = 0;
  if (ALLOWED_IMAGE_MIME_TYPES.has(mime)) maxBytes = cfg.maxImageBytes;
  else if (ALLOWED_VIDEO_MIME_TYPES.has(mime)) maxBytes = cfg.maxVideoBytes;
  else if (ALLOWED_AUDIO_MIME_TYPES.has(mime)) maxBytes = cfg.maxAudioBytes;
  else {
    return { ok: false, error: `Unsupported media type: ${mime || 'unknown'}.` };
  }

  if (size <= 0) {
    return { ok: false, error: 'File size must be a positive number.' };
  }
  if (size > maxBytes) {
    const mb = (maxBytes / (1024 * 1024)).toFixed(0);
    return { ok: false, error: `File exceeds the ${mb} MB limit for ${mime}.` };
  }

  const visibility: 'public' | 'private' = input.visibility === 'private' || purpose === 'dm_attachment' ? 'private' : 'public';
  return { ok: true, mimeType: mime, sizeBytes: size, visibility, maxBytes };
}

/**
 * Prevents unbounded inline base64 blobs from bloating JSON records.
 */
export function validateInlineMediaPayload(
  rawUrl: string,
  kind: 'dm' | 'story'
): { ok: true } | { ok: false; error: string } {
  if (!rawUrl.startsWith('data:')) return { ok: true };
  const maxBytes = kind === 'dm' ? 512 * 1024 : 2 * 1024 * 1024;
  if (rawUrl.length > maxBytes) {
    const kb = Math.round(maxBytes / 1024);
    return {
      ok: false,
      error: `Inline ${kind} media exceeds the ${kb} KB safety limit. Configure object storage for larger uploads.`,
    };
  }
  return { ok: true };
}

/**
 * Generates a short-lived signed access token for private DM attachments.
 */
export function signPrivateMediaAccess(objectKey: string, userId: string, ttlSeconds = 300): {
  expiresAt: number;
  signature: string;
} {
  const expiresAt = Math.floor(Date.now() / 1000) + Math.max(30, Math.min(3600, ttlSeconds));
  const payload = `${objectKey}:${userId}:${expiresAt}`;
  const signature = crypto.createHmac('sha256', MEDIA_SIGNING_KEY).update(payload).digest('hex');
  return { expiresAt, signature };
}

export function verifyPrivateMediaAccess(
  objectKey: string,
  userId: string,
  expiresAt: number,
  signature: string
): boolean {
  if (!expiresAt || Math.floor(Date.now() / 1000) > expiresAt) return false;
  const payload = `${objectKey}:${userId}:${expiresAt}`;
  const expected = crypto.createHmac('sha256', MEDIA_SIGNING_KEY).update(payload).digest('hex');
  const a = Buffer.from(signature || '', 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Builds an object key partitioned by visibility, owner, and date (never trusts raw filenames).
 */
export function buildObjectStorageKey(params: {
  visibility: 'public' | 'private';
  ownerId: string;
  mimeType: string;
  purpose?: string;
}): string {
  const extMap: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
    'audio/mpeg': 'mp3',
    'audio/mp4': 'm4a',
    'audio/webm': 'webm',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
  };
  const ext = extMap[params.mimeType] || 'bin';
  const safeOwner = params.ownerId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  const safePurpose = (params.purpose || 'media').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32);
  const datePart = new Date().toISOString().slice(0, 10);
  const id = crypto.randomBytes(12).toString('hex');
  return `${params.visibility}/${safePurpose}/${safeOwner}/${datePart}/${id}.${ext}`;
}
