import crypto from 'crypto';

export const CHAPTER_PANEL_MAX_BYTES = 5 * 1024 * 1024; // 5 MB strict cap per panel
export const ALLOWED_CHAPTER_PANEL_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedChapterPanelMimeType = (typeof ALLOWED_CHAPTER_PANEL_MIME_TYPES)[number];

const CHAPTER_PANEL_EXT_BY_MIME: Record<AllowedChapterPanelMimeType, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const MAX_CHAPTER_PANEL_INDEX = 1000;
export const IMAGEKIT_DELETE_TIMEOUT_MS = 15_000;
const SAFE_SEGMENT_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/;
const DEFAULT_CHAPTER_FOLDER_PREFIX = '/enmmoe/chapters';
const DEFAULT_SERIES_FOLDER_PREFIX = '/enmmoe/series';

export type WebtoonArtworkKind = 'webtoon_cover' | 'webtoon_banner' | 'chapter_thumbnail';

export interface ValidatedWebtoonArtworkInput {
  kind: WebtoonArtworkKind;
  seriesId: string;
  chapterId: string | null;
  folder: string;
  fileName: string;
  mimeType: AllowedChapterPanelMimeType;
  sizeBytes: number;
  buffer: Buffer;
  sha256: string;
}

export interface UploadedWebtoonArtworkAsset {
  fileId: string;
  url: string;
  thumbnailUrl: string | null;
  filePath: string;
  name: string;
  folder: string;
  mimeType: AllowedChapterPanelMimeType;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  sha256: string;
  kind: WebtoonArtworkKind;
  seriesId: string;
  chapterId: string | null;
}

export type ImageKitDeleteResult =
  | {
      deleted: true;
      status: number;
      notFound: boolean;
    }
  | {
      deleted: false;
      status: number | null;
      retryable: boolean;
      error: string;
    };

export interface ImageKitServerConfig {
  configured: boolean;
  publicKey: string;
  privateKey: string;
  urlEndpoint: string | null;
  folderPrefix: string;
  configError?: string;
}

export interface PublicImageKitStatus {
  configured: boolean;
  urlEndpoint: string | null;
  uploadMode: 'server_proxy';
  uploadEndpoint: string;
  maxPanelBytes: number;
  allowedMimeTypes: readonly AllowedChapterPanelMimeType[];
}

export interface ImageKitCredentialVerificationResult {
  configured: boolean;
  verified: boolean;
  status: number | null;
  urlEndpoint: string | null;
  error?: string;
}

export interface ValidatedChapterPanelInput {
  seriesId: string;
  chapterId: string;
  panelIndex: number | null;
  folder: string;
  fileName: string;
  mimeType: AllowedChapterPanelMimeType;
  sizeBytes: number;
  buffer: Buffer;
  sha256: string;
}

export interface UploadedChapterPanelAsset {
  fileId: string;
  url: string;
  thumbnailUrl: string | null;
  filePath: string;
  name: string;
  folder: string;
  mimeType: AllowedChapterPanelMimeType;
  sizeBytes: number;
  width: number | null;
  height: number | null;
  sha256: string;
  seriesId: string;
  chapterId: string;
  panelIndex: number | null;
}

function normalizeUrlEndpoint(raw: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'IMAGEKIT_URL_ENDPOINT is not configured.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { ok: false, error: 'IMAGEKIT_URL_ENDPOINT must use HTTPS.' };
    }
    if (parsed.username || parsed.password) {
      return { ok: false, error: 'IMAGEKIT_URL_ENDPOINT must not include URL credentials.' };
    }
    if (parsed.search || parsed.hash) {
      return { ok: false, error: 'IMAGEKIT_URL_ENDPOINT must not include query or hash parameters.' };
    }
    return { ok: true, url: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
  } catch {
    return { ok: false, error: 'IMAGEKIT_URL_ENDPOINT is not a valid URL.' };
  }
}

function normalizeFolderPrefix(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_CHAPTER_FOLDER_PREFIX;
  const parts = trimmed
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0 || parts.some((p) => !SAFE_SEGMENT_RE.test(p))) {
    return DEFAULT_CHAPTER_FOLDER_PREFIX;
  }
  return `/${parts.join('/')}`;
}

export function getImageKitConfig(): ImageKitServerConfig {
  const publicKey = (process.env.IMAGEKIT_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.IMAGEKIT_PRIVATE_KEY || '').trim();
  const rawEndpoint = (process.env.IMAGEKIT_URL_ENDPOINT || '').trim();
  const folderPrefix = normalizeFolderPrefix(process.env.IMAGEKIT_CHAPTER_FOLDER_PREFIX);

  const endpointCheck = rawEndpoint ? normalizeUrlEndpoint(rawEndpoint) : null;
  const urlEndpoint = endpointCheck && endpointCheck.ok ? endpointCheck.url : null;

  let configError: string | undefined;
  if (!publicKey || !privateKey || !rawEndpoint) {
    configError = 'ImageKit credentials are not fully configured on the server.';
  } else if (endpointCheck && endpointCheck.ok === false) {
    configError = endpointCheck.error;
  }

  return {
    configured: Boolean(publicKey && privateKey && urlEndpoint),
    publicKey,
    privateKey,
    urlEndpoint,
    folderPrefix,
    ...(configError ? { configError } : {}),
  };
}

/**
 * Returns non-secret ImageKit configuration safe for API status responses.
 * Never exposes IMAGEKIT_PRIVATE_KEY or IMAGEKIT_PUBLIC_KEY.
 */
export function getPublicImageKitStatus(): PublicImageKitStatus {
  const cfg = getImageKitConfig();
  return {
    configured: cfg.configured,
    urlEndpoint: cfg.urlEndpoint,
    uploadMode: 'server_proxy',
    uploadEndpoint: '/api/admin/webtoons/:seriesId/chapters/:chapterId/panels',
    maxPanelBytes: CHAPTER_PANEL_MAX_BYTES,
    allowedMimeTypes: ALLOWED_CHAPTER_PANEL_MIME_TYPES,
  };
}

function buildBasicAuthHeader(privateKey: string): string {
  return `Basic ${Buffer.from(`${privateKey}:`, 'utf8').toString('base64')}`;
}

/**
 * Verifies configured ImageKit credentials against ImageKit's management API
 * without printing or returning any secret values.
 */
export async function verifyImageKitCredentials(): Promise<ImageKitCredentialVerificationResult> {
  const cfg = getImageKitConfig();
  if (!cfg.configured || !cfg.urlEndpoint) {
    return {
      configured: false,
      verified: false,
      status: null,
      urlEndpoint: cfg.urlEndpoint,
      error: cfg.configError || 'ImageKit is not configured on the server.',
    };
  }

  try {
    const response = await fetch('https://api.imagekit.io/v1/files?limit=1', {
      method: 'GET',
      headers: {
        Authorization: buildBasicAuthHeader(cfg.privateKey),
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10_000),
    });

    if (response.ok) {
      return {
        configured: true,
        verified: true,
        status: response.status,
        urlEndpoint: cfg.urlEndpoint,
      };
    }

    return {
      configured: true,
      verified: false,
      status: response.status,
      urlEndpoint: cfg.urlEndpoint,
      error:
        response.status === 401 || response.status === 403
          ? 'ImageKit rejected the configured API credentials.'
          : `ImageKit verification failed with HTTP ${response.status}.`,
    };
  } catch {
    return {
      configured: true,
      verified: false,
      status: null,
      urlEndpoint: cfg.urlEndpoint,
      error: 'Unable to reach ImageKit verification endpoint.',
    };
  }
}

/**
 * Sniffs actual binary magic bytes to ensure uploaded buffers are real JPEG, PNG, or WebP images.
 */
export function detectChapterPanelMimeFromBytes(
  buffer: Buffer
): AllowedChapterPanelMimeType | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: "RIFF" <4-byte size> "WEBP"
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    const riffSize = buffer.readUInt32LE(4);
    if (riffSize >= 4) {
      return 'image/webp';
    }
  }

  return null;
}

function normalizeDeclaredImageMime(raw?: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.split(';')[0].trim().toLowerCase();
  if (!cleaned) return null;
  if (cleaned === 'image/jpg' || cleaned === 'image/pjpeg') return 'image/jpeg';
  return cleaned;
}

function validateDeclaredExtensionAgainstMime(
  originalName: unknown,
  detectedMime: AllowedChapterPanelMimeType
): { ok: true } | { ok: false; error: string } {
  if (typeof originalName !== 'string' || !originalName.trim()) {
    return { ok: true };
  }
  const baseName = originalName.trim().split(/[/\\]/).pop() || '';
  const dotIdx = baseName.lastIndexOf('.');
  if (dotIdx <= 0 || dotIdx === baseName.length - 1) {
    return { ok: true };
  }
  const ext = baseName.slice(dotIdx + 1).toLowerCase();
  const allowedExtsByMime: Record<AllowedChapterPanelMimeType, string[]> = {
    'image/jpeg': ['jpg', 'jpeg'],
    'image/png': ['png'],
    'image/webp': ['webp'],
  };
  const validExts = allowedExtsByMime[detectedMime];
  if (!validExts.includes(ext)) {
    return {
      ok: false,
      error: `File extension ".${ext}" does not match detected ${detectedMime} image content.`,
    };
  }
  return { ok: true };
}

export function validateChapterPanelUploadInput(params: {
  buffer?: Buffer;
  declaredMimeType?: unknown;
  originalName?: unknown;
  seriesId?: unknown;
  chapterId?: unknown;
  panelIndex?: unknown;
  requestedFolder?: unknown;
}):
  | { ok: true; value: ValidatedChapterPanelInput }
  | { ok: false; status: number; error: string } {
  const seriesId = typeof params.seriesId === 'string' ? params.seriesId.trim() : '';
  const chapterId = typeof params.chapterId === 'string' ? params.chapterId.trim() : '';

  if (!seriesId || !SAFE_SEGMENT_RE.test(seriesId)) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid seriesId. Use 1-80 alphanumeric, underscore, or hyphen characters.',
    };
  }
  if (!chapterId || !SAFE_SEGMENT_RE.test(chapterId)) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid chapterId. Use 1-80 alphanumeric, underscore, or hyphen characters.',
    };
  }

  const cfg = getImageKitConfig();
  const canonicalFolder = `${cfg.folderPrefix}/${seriesId}/${chapterId}`;

  if (params.requestedFolder !== undefined && params.requestedFolder !== null) {
    const rawFolder = typeof params.requestedFolder === 'string' ? params.requestedFolder.trim() : '';
    if (rawFolder) {
      const normalizedRequested = `/${rawFolder.replace(/^\/+|\/+$/g, '')}`;
      if (
        normalizedRequested.includes('..') ||
        normalizedRequested.includes('\\') ||
        normalizedRequested !== canonicalFolder
      ) {
        return {
          ok: false,
          status: 400,
          error: `Destination folder must equal ${canonicalFolder}.`,
        };
      }
    }
  }

  let panelIndex: number | null = null;
  if (params.panelIndex !== undefined && params.panelIndex !== null && String(params.panelIndex).trim() !== '') {
    const parsedIndex = Number(params.panelIndex);
    if (!Number.isInteger(parsedIndex) || parsedIndex < 1 || parsedIndex > MAX_CHAPTER_PANEL_INDEX) {
      return {
        ok: false,
        status: 400,
        error: `panelIndex must be an integer between 1 and ${MAX_CHAPTER_PANEL_INDEX}.`,
      };
    }
    panelIndex = parsedIndex;
  }

  const buffer = params.buffer;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'A non-empty image file is required.',
    };
  }

  if (buffer.length > CHAPTER_PANEL_MAX_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'Chapter panel exceeds the 5 MB file size limit.',
    };
  }

  const detectedMime = detectChapterPanelMimeFromBytes(buffer);
  if (!detectedMime) {
    return {
      ok: false,
      status: 415,
      error: 'Unsupported or invalid image file. Only genuine JPEG, PNG, and WebP images are allowed.',
    };
  }

  const declaredMime = normalizeDeclaredImageMime(params.declaredMimeType);
  if (
    declaredMime &&
    declaredMime !== 'application/octet-stream' &&
    declaredMime !== detectedMime
  ) {
    return {
      ok: false,
      status: 400,
      error: `Declared MIME type (${declaredMime}) does not match actual ${detectedMime} file content.`,
    };
  }

  const extCheck = validateDeclaredExtensionAgainstMime(params.originalName, detectedMime);
  if (extCheck.ok === false) {
    return {
      ok: false,
      status: 400,
      error: extCheck.error,
    };
  }

  const ext = CHAPTER_PANEL_EXT_BY_MIME[detectedMime];
  const indexSegment = panelIndex !== null ? String(panelIndex).padStart(3, '0') : 'panel';
  const rand = crypto.randomBytes(6).toString('hex');
  const fileName = `${indexSegment}-${Date.now()}-${rand}.${ext}`;
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    ok: true,
    value: {
      seriesId,
      chapterId,
      panelIndex,
      folder: canonicalFolder,
      fileName,
      mimeType: detectedMime,
      sizeBytes: buffer.length,
      buffer,
      sha256,
    },
  };
}

/**
 * Validates that an ImageKit-returned filePath stays strictly inside the server-generated
 * target folder and contains no path traversal, backslash, query/hash, or encoded separator sequences.
 */
export function validateReturnedFilePath(
  rawFilePath: unknown,
  expectedFolder: string,
  fallbackFileName: string
): { ok: true; filePath: string } | { ok: false; error: string } {
  const cleanFolder = expectedFolder.trim().replace(/\/+$/, '');
  if (!cleanFolder.startsWith('/') || cleanFolder.includes('..') || cleanFolder.includes('\\')) {
    return { ok: false, error: 'Invalid server target folder configuration.' };
  }

  if (rawFilePath === undefined || rawFilePath === null || (typeof rawFilePath === 'string' && !rawFilePath.trim())) {
    return { ok: true, filePath: `${cleanFolder}/${fallbackFileName}` };
  }
  if (typeof rawFilePath !== 'string') {
    return { ok: false, error: 'ImageKit returned an invalid filePath type.' };
  }

  const candidate = rawFilePath.trim();
  if (
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.includes('\\') ||
    candidate.includes('\0') ||
    candidate.includes('?') ||
    candidate.includes('#') ||
    /%2e|%2f|%5c/i.test(candidate)
  ) {
    return {
      ok: false,
      error: 'ImageKit returned an unsafe filePath outside the allowed folder.',
    };
  }

  const segments = candidate.split('/').slice(1);
  if (segments.length === 0 || segments.some((seg) => !seg || seg === '.' || seg === '..')) {
    return {
      ok: false,
      error: 'ImageKit returned a filePath containing invalid path segments.',
    };
  }

  const normalizedPath = `/${segments.join('/')}`;
  const folderPrefix = `${cleanFolder}/`;
  if (!normalizedPath.startsWith(folderPrefix) || normalizedPath.length <= folderPrefix.length) {
    return {
      ok: false,
      error: 'ImageKit returned a filePath outside the server-assigned upload folder.',
    };
  }

  return { ok: true, filePath: normalizedPath };
}

function buildSafeAssetUrl(
  urlEndpoint: string,
  rawUrl: unknown,
  rawFilePath: unknown
): string | null {
  const endpointOrigin = new URL(urlEndpoint).origin;
  if (typeof rawUrl === 'string' && rawUrl.trim()) {
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.origin === endpointOrigin && parsed.toString().startsWith(urlEndpoint)) {
        return parsed.toString();
      }
    } catch {
      // Fall through to path reconstruction
    }
  }
  if (typeof rawFilePath === 'string' && rawFilePath.startsWith('/')) {
    return `${urlEndpoint}${rawFilePath}`;
  }
  return null;
}

/**
 * Uploads a single validated webtoon chapter panel from the server to ImageKit.
 */
export async function uploadChapterPanelToImageKit(
  input: ValidatedChapterPanelInput,
  uploadedByUserId: string
): Promise<
  | { ok: true; asset: UploadedChapterPanelAsset }
  | { ok: false; status: number; error: string }
> {
  const cfg = getImageKitConfig();
  if (!cfg.configured || !cfg.urlEndpoint) {
    return {
      ok: false,
      status: 503,
      error: cfg.configError || 'ImageKit is not configured on this server.',
    };
  }

  const form = new FormData();
  const blob = new Blob([Uint8Array.from(input.buffer)], { type: input.mimeType });
  form.append('file', blob, input.fileName);
  form.append('fileName', input.fileName);
  form.append('folder', input.folder);
  form.append('useUniqueFileName', 'false');
  form.append(
    'tags',
    [
      'enmmoe',
      'chapter_panel',
      `series_${input.seriesId.slice(0, 40)}`,
      `chapter_${input.chapterId.slice(0, 40)}`,
      `uploader_${uploadedByUserId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}`,
    ].join(',')
  );

  let response: Response;
  try {
    response = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
      method: 'POST',
      headers: {
        Authorization: buildBasicAuthHeader(cfg.privateKey),
      },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Failed to connect to ImageKit upload service.',
    };
  }

  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !payload || typeof payload.fileId !== 'string') {
    const remoteMsg =
      payload && typeof payload.message === 'string' && !/key|secret|auth/i.test(payload.message)
        ? payload.message.slice(0, 160)
        : 'ImageKit upload failed.';
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      error: remoteMsg,
    };
  }

  const pathCheck = validateReturnedFilePath(payload.filePath, input.folder, input.fileName);
  if (pathCheck.ok === false) {
    return {
      ok: false,
      status: 502,
      error: pathCheck.error,
    };
  }
  const safeFilePath = pathCheck.filePath;

  const safeUrl = buildSafeAssetUrl(cfg.urlEndpoint, payload.url, safeFilePath);
  if (!safeUrl) {
    return {
      ok: false,
      status: 502,
      error: 'ImageKit returned an unexpected asset URL outside the configured endpoint.',
    };
  }

  const safeThumbUrl = buildSafeAssetUrl(cfg.urlEndpoint, payload.thumbnailUrl, null);

  return {
    ok: true,
    asset: {
      fileId: payload.fileId,
      url: safeUrl,
      thumbnailUrl: safeThumbUrl,
      filePath: safeFilePath,
      name: typeof payload.name === 'string' ? payload.name : input.fileName,
      folder: input.folder,
      mimeType: input.mimeType,
      sizeBytes: typeof payload.size === 'number' && payload.size > 0 ? payload.size : input.sizeBytes,
      width: typeof payload.width === 'number' && payload.width > 0 ? payload.width : null,
      height: typeof payload.height === 'number' && payload.height > 0 ? payload.height : null,
      sha256: input.sha256,
      seriesId: input.seriesId,
      chapterId: input.chapterId,
      panelIndex: input.panelIndex,
    },
  };
}

export function validateWebtoonArtworkUploadInput(params: {
  kind: WebtoonArtworkKind;
  buffer?: Buffer;
  declaredMimeType?: unknown;
  originalName?: unknown;
  seriesId?: unknown;
  chapterId?: unknown;
}):
  | { ok: true; value: ValidatedWebtoonArtworkInput }
  | { ok: false; status: number; error: string } {
  const seriesId = typeof params.seriesId === 'string' ? params.seriesId.trim() : '';
  if (!seriesId || !SAFE_SEGMENT_RE.test(seriesId)) {
    return {
      ok: false,
      status: 400,
      error: 'Invalid seriesId. Use 1-80 alphanumeric, underscore, or hyphen characters.',
    };
  }

  let chapterId: string | null = null;
  const cfg = getImageKitConfig();
  let folder: string;

  if (params.kind === 'chapter_thumbnail') {
    const rawChapterId = typeof params.chapterId === 'string' ? params.chapterId.trim() : '';
    if (!rawChapterId || !SAFE_SEGMENT_RE.test(rawChapterId)) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid chapterId. Use 1-80 alphanumeric, underscore, or hyphen characters.',
      };
    }
    chapterId = rawChapterId;
    folder = `${cfg.folderPrefix}/${seriesId}/${chapterId}/thumbnail`;
  } else if (params.kind === 'webtoon_cover') {
    folder = `${DEFAULT_SERIES_FOLDER_PREFIX}/${seriesId}/cover`;
  } else if (params.kind === 'webtoon_banner') {
    folder = `${DEFAULT_SERIES_FOLDER_PREFIX}/${seriesId}/banner`;
  } else {
    return {
      ok: false,
      status: 400,
      error: 'Unsupported webtoon artwork kind.',
    };
  }

  const buffer = params.buffer;
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'A non-empty image file is required.',
    };
  }
  if (buffer.length > CHAPTER_PANEL_MAX_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'Image exceeds the 5 MB file size limit.',
    };
  }

  const detectedMime = detectChapterPanelMimeFromBytes(buffer);
  if (!detectedMime) {
    return {
      ok: false,
      status: 415,
      error: 'Unsupported or invalid image file. Only genuine JPEG, PNG, and WebP images are allowed.',
    };
  }

  const declaredMime = normalizeDeclaredImageMime(params.declaredMimeType);
  if (
    declaredMime &&
    declaredMime !== 'application/octet-stream' &&
    declaredMime !== detectedMime
  ) {
    return {
      ok: false,
      status: 400,
      error: `Declared MIME type (${declaredMime}) does not match actual ${detectedMime} file content.`,
    };
  }

  const extCheck = validateDeclaredExtensionAgainstMime(params.originalName, detectedMime);
  if (extCheck.ok === false) {
    return {
      ok: false,
      status: 400,
      error: extCheck.error,
    };
  }

  const ext = CHAPTER_PANEL_EXT_BY_MIME[detectedMime];
  const prefix =
    params.kind === 'webtoon_cover'
      ? 'cover'
      : params.kind === 'webtoon_banner'
        ? 'banner'
        : 'thumb';
  const rand = crypto.randomBytes(6).toString('hex');
  const fileName = `${prefix}-${Date.now()}-${rand}.${ext}`;
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  return {
    ok: true,
    value: {
      kind: params.kind,
      seriesId,
      chapterId,
      folder,
      fileName,
      mimeType: detectedMime,
      sizeBytes: buffer.length,
      buffer,
      sha256,
    },
  };
}

/**
 * Uploads validated series cover, series banner, or chapter thumbnail artwork to ImageKit.
 */
export async function uploadWebtoonArtworkToImageKit(
  input: ValidatedWebtoonArtworkInput,
  uploadedByUserId: string
): Promise<
  | { ok: true; asset: UploadedWebtoonArtworkAsset }
  | { ok: false; status: number; error: string }
> {
  const cfg = getImageKitConfig();
  if (!cfg.configured || !cfg.urlEndpoint) {
    return {
      ok: false,
      status: 503,
      error: cfg.configError || 'ImageKit is not configured on this server.',
    };
  }

  const tags = [
    'enmmoe',
    input.kind,
    `series_${input.seriesId.slice(0, 40)}`,
    ...(input.chapterId ? [`chapter_${input.chapterId.slice(0, 40)}`] : []),
    `uploader_${uploadedByUserId.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40)}`,
  ];

  const form = new FormData();
  const blob = new Blob([Uint8Array.from(input.buffer)], { type: input.mimeType });
  form.append('file', blob, input.fileName);
  form.append('fileName', input.fileName);
  form.append('folder', input.folder);
  form.append('useUniqueFileName', 'false');
  form.append('tags', tags.join(','));

  let response: Response;
  try {
    response = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
      method: 'POST',
      headers: {
        Authorization: buildBasicAuthHeader(cfg.privateKey),
      },
      body: form,
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    return {
      ok: false,
      status: 502,
      error: 'Failed to connect to ImageKit upload service.',
    };
  }

  const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !payload || typeof payload.fileId !== 'string') {
    const remoteMsg =
      payload && typeof payload.message === 'string' && !/key|secret|auth/i.test(payload.message)
        ? payload.message.slice(0, 160)
        : 'ImageKit upload failed.';
    return {
      ok: false,
      status: response.status >= 400 && response.status < 500 ? 400 : 502,
      error: remoteMsg,
    };
  }

  const pathCheck = validateReturnedFilePath(payload.filePath, input.folder, input.fileName);
  if (pathCheck.ok === false) {
    return {
      ok: false,
      status: 502,
      error: pathCheck.error,
    };
  }
  const safeFilePath = pathCheck.filePath;

  const safeUrl = buildSafeAssetUrl(cfg.urlEndpoint, payload.url, safeFilePath);
  if (!safeUrl) {
    return {
      ok: false,
      status: 502,
      error: 'ImageKit returned an unexpected asset URL outside the configured endpoint.',
    };
  }

  const safeThumbUrl = buildSafeAssetUrl(cfg.urlEndpoint, payload.thumbnailUrl, null);

  return {
    ok: true,
    asset: {
      fileId: payload.fileId,
      url: safeUrl,
      thumbnailUrl: safeThumbUrl,
      filePath: safeFilePath,
      name: typeof payload.name === 'string' ? payload.name : input.fileName,
      folder: input.folder,
      mimeType: input.mimeType,
      sizeBytes: typeof payload.size === 'number' && payload.size > 0 ? payload.size : input.sizeBytes,
      width: typeof payload.width === 'number' && payload.width > 0 ? payload.width : null,
      height: typeof payload.height === 'number' && payload.height > 0 ? payload.height : null,
      sha256: input.sha256,
      kind: input.kind,
      seriesId: input.seriesId,
      chapterId: input.chapterId,
    },
  };
}

/**
 * Idempotently deletes an ImageKit file strictly by server-tracked fileId.
 * HTTP 200, 204, and 404 are treated as deleted so retries are safe and idempotent.
 */
export async function deleteImageKitFileById(
  fileId: string,
  options: { signal?: AbortSignal } = {}
): Promise<ImageKitDeleteResult> {
  const cleanFileId = typeof fileId === 'string' ? fileId.trim() : '';
  if (!cleanFileId || cleanFileId.length < 6 || cleanFileId.length > 256 || /\s/.test(cleanFileId)) {
    return {
      deleted: false,
      status: null,
      retryable: false,
      error: 'Invalid ImageKit fileId format.',
    };
  }

  const cfg = getImageKitConfig();
  if (!cfg.configured) {
    return {
      deleted: false,
      status: null,
      retryable: true,
      error: cfg.configError || 'ImageKit is not configured on this server.',
    };
  }

  const timeoutSignal = AbortSignal.timeout(IMAGEKIT_DELETE_TIMEOUT_MS);
  const requestSignal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;

  let response: Response;
  try {
    response = await fetch(
      `https://api.imagekit.io/v1/files/${encodeURIComponent(cleanFileId)}`,
      {
        method: 'DELETE',
        headers: {
          Authorization: buildBasicAuthHeader(cfg.privateKey),
          Accept: 'application/json',
        },
        signal: requestSignal,
      }
    );
  } catch {
    return {
      deleted: false,
      status: null,
      retryable: true,
      error: options.signal?.aborted
        ? 'ImageKit delete cancelled during shutdown.'
        : 'Network error or timeout while contacting ImageKit delete API.',
    };
  }

  if (response.status === 200 || response.status === 204 || response.status === 404) {
    return {
      deleted: true,
      status: response.status,
      notFound: response.status === 404,
    };
  }

  if (response.status === 401 || response.status === 403) {
    return {
      deleted: false,
      status: response.status,
      retryable: false,
      error: 'ImageKit rejected delete API credentials.',
    };
  }

  if (response.status === 400 || response.status === 422) {
    return {
      deleted: false,
      status: response.status,
      retryable: false,
      error: `ImageKit rejected deletion request with HTTP ${response.status}.`,
    };
  }

  return {
    deleted: false,
    status: response.status,
    retryable: true,
    error: `ImageKit delete failed with HTTP ${response.status}.`,
  };
}
