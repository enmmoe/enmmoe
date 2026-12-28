import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ImageOff, RefreshCw } from 'lucide-react';
import { useLanguage } from '../../utils/i18n';
import { AppIcon } from './Icon';
import {
  appendRetryCacheBuster,
  getActiveImageQualityTier,
  getOptimizedImageUrl,
  type ImageKitTransformVariant,
  type ImageQualityTier,
} from '../../utils/imagekit';

export interface SmartImageProps extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'placeholder'> {
  src: string;
  alt: string;
  aspectClassName?: string;
  containerClassName?: string;
  fallbackText?: string;
  showRetryOnError?: boolean;
  preserveNaturalAspect?: boolean;
  imageVariant?: ImageKitTransformVariant;
  imagekitEndpoint?: string;
  containerStyle?: React.CSSProperties;
}

export const SmartImage: React.FC<SmartImageProps> = React.memo(({
  src,
  alt,
  className = '',
  aspectClassName = '',
  containerClassName = '',
  fallbackText,
  showRetryOnError = false,
  preserveNaturalAspect = false,
  imageVariant,
  imagekitEndpoint,
  containerStyle,
  loading = 'lazy',
  decoding = 'async',
  ...rest
}) => {
  const { t } = useLanguage();
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>(src ? 'loading' : 'error');
  const [retryCount, setRetryCount] = useState(0);
  const [qualityTier, setQualityTier] = useState<ImageQualityTier>(() => getActiveImageQualityTier());

  useEffect(() => {
    const syncQuality = () => setQualityTier(getActiveImageQualityTier());
    window.addEventListener('enmmoe:media-prefs-changed', syncQuality);
    const conn =
      typeof navigator !== 'undefined'
        ? (
            navigator as unknown as {
              connection?: {
                addEventListener?: (name: string, fn: () => void) => void;
                removeEventListener?: (name: string, fn: () => void) => void;
              };
            }
          ).connection
        : undefined;
    conn?.addEventListener?.('change', syncQuality);
    return () => {
      window.removeEventListener('enmmoe:media-prefs-changed', syncQuality);
      conn?.removeEventListener?.('change', syncQuality);
    };
  }, []);

  useLayoutEffect(() => {
    setRetryCount(0);
  }, [src]);

  const optimizedSrc = useMemo(
    () =>
      getOptimizedImageUrl(src, {
        variant: imageVariant,
        endpoint: imagekitEndpoint,
        quality: qualityTier,
      }),
    [src, imageVariant, imagekitEndpoint, qualityTier]
  );

  const effectiveSrc = useMemo(
    () => appendRetryCacheBuster(optimizedSrc, retryCount),
    [optimizedSrc, retryCount]
  );

  useLayoutEffect(() => {
    if (!effectiveSrc) {
      setStatus('error');
      return;
    }
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setStatus('loaded');
    } else {
      setStatus('loading');
    }
  }, [effectiveSrc]);

  const hasReservedAspect = Boolean(containerStyle?.aspectRatio);

  return (
    <div
      style={containerStyle}
      className={`relative overflow-hidden ${
        preserveNaturalAspect ? 'bg-transparent' : 'bg-[#F2F2F7] dark:bg-[#1C1C1E]'
      } ${aspectClassName} ${containerClassName}`}
    >
      {/* Shimmer skeleton while loading */}
      {status === 'loading' && (
        <div
          aria-hidden="true"
          className={`ios-skeleton ${
            preserveNaturalAspect && !hasReservedAspect ? 'min-h-[320px] w-full' : 'absolute inset-0'
          }`}
        />
      )}

      {/* Error state fallback */}
      {status === 'error' ? (
        <div
          className={`${
            preserveNaturalAspect ? 'min-h-[240px] w-full py-10' : 'absolute inset-0'
          } flex flex-col items-center justify-center gap-2 p-3 text-center bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#636366] dark:text-[#98989D]`}
        >
          <AppIcon icon={ImageOff} size="xl" className="text-[#636366] dark:text-[#98989D]" />
          {fallbackText && (
            <span className="text-[12px] font-medium line-clamp-2 max-w-[160px]">{fallbackText}</span>
          )}
          {showRetryOnError && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRetryCount((c) => c + 1);
              }}
              className="mt-1 min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white dark:bg-[#2C2C2E] border border-black/[0.08] dark:border-white/[0.1] text-[13px] font-medium text-[#0A84FF] active:scale-95 transition-transform cursor-pointer"
            >
              <AppIcon icon={RefreshCw} size="xs" />
              <span>{t('retry', 'Retry')}</span>
            </button>
          )}
        </div>
      ) : (
        <img
          ref={imgRef}
          src={effectiveSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          loading={loading}
          decoding={decoding}
          onLoad={() => setStatus('loaded')}
          onError={() => setStatus('error')}
          className={`${
            preserveNaturalAspect ? 'w-full h-auto block' : 'w-full h-full object-cover'
          } transition-opacity duration-200 ease-out ${
            status === 'loaded' ? 'opacity-100' : 'opacity-0 absolute inset-0'
          } ${className}`}
          {...rest}
        />
      )}
    </div>
  );
});
