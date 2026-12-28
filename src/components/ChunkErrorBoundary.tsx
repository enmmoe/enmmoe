import React, { Component, type ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { AppIcon } from './ui/Icon';
import { safeStorage } from '../utils/storage';
import { UI_TRANSLATIONS, type LanguageCode } from '../utils/i18n';

function translateBoundary(key: string, fallback: string): string {
  try {
    const lang = (safeStorage.getItem('enmmoe_language') ||
      safeStorage.getItem('flirthubx_language') ||
      'en') as LanguageCode;
    return UI_TRANSLATIONS[lang]?.[key] || UI_TRANSLATIONS.en?.[key] || fallback;
  } catch {
    return fallback;
  }
}

interface ChunkErrorBoundaryProps {
  children: ReactNode;
  fallbackTitle?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
  maxRetries?: number;
  resetKey?: string | number;
  isActive?: boolean;
  className?: string;
}

interface ChunkErrorBoundaryState {
  hasError: boolean;
  retryCount: number;
  attemptKey: number;
}

export class ChunkErrorBoundary extends Component<
  ChunkErrorBoundaryProps,
  ChunkErrorBoundaryState
> {
  constructor(props: ChunkErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      retryCount: 0,
      attemptKey: 0,
    };
  }

  public static getDerivedStateFromError(): Partial<ChunkErrorBoundaryState> {
    return { hasError: true };
  }

  public componentDidUpdate(prevProps: ChunkErrorBoundaryProps): void {
    const isNowActive = this.props.isActive !== false;
    const wasInactive = prevProps.isActive === false;

    if (this.state.hasError && wasInactive && isNowActive) {
      this.props.onRetry?.();
      this.setState((prev) => ({
        hasError: false,
        retryCount: 0,
        attemptKey: prev.attemptKey + 1,
      }));
      return;
    }

    if (prevProps.resetKey !== this.props.resetKey && this.state.hasError && isNowActive) {
      this.props.onRetry?.();
      this.setState((prev) => ({
        hasError: false,
        retryCount: 0,
        attemptKey: prev.attemptKey + 1,
      }));
    }
  }

  public componentWillUnmount(): void {
    if (this.state.hasError) {
      this.props.onRetry?.();
    }
  }

  private handleRetry = (): void => {
    const maxRetries = this.props.maxRetries ?? 2;
    if (this.state.retryCount >= maxRetries) return;
    this.props.onRetry?.();
    this.setState((prev) => ({
      hasError: false,
      retryCount: prev.retryCount + 1,
      attemptKey: prev.attemptKey + 1,
    }));
  };

  public render(): ReactNode {
    if (this.state.hasError) {
      const maxRetries = this.props.maxRetries ?? 2;
      const exhausted = this.state.retryCount >= maxRetries;
      return (
        <div
          role="alert"
          className={`flex flex-col items-center justify-center p-6 text-center bg-white dark:bg-black text-black dark:text-white ${
            this.props.className || 'min-h-[240px] w-full'
          }`}
        >
          <div className="w-16 h-16 rounded-full bg-[#767680]/[0.10] dark:bg-[#767680]/[0.20] flex items-center justify-center text-[#0A84FF] mb-3">
            <AppIcon icon={AlertCircle} size="hero" />
          </div>
          <p className="text-[16px] font-semibold tracking-tight mb-1">
            {this.props.fallbackTitle || translateBoundary('chunk_error_title', 'Unable to load this section')}
          </p>
          <p className="text-[13px] text-[#636366] dark:text-[#98989D] max-w-xs mb-4">
            {exhausted
              ? translateBoundary('chunk_error_exhausted_desc', 'Check your connection or reload the app to try again.')
              : translateBoundary('chunk_error_retry_desc', 'A connection hiccup interrupted loading. Try again without losing your place.')}
          </p>
          <div className="flex items-center gap-2.5">
            {this.props.onDismiss && (
              <button
                type="button"
                onClick={this.props.onDismiss}
                className="min-h-[44px] px-5 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[14px] font-medium text-black dark:text-white ios-press cursor-pointer"
              >
                {translateBoundary('back', 'Back')}
              </button>
            )}
            {!exhausted ? (
              <button
                type="button"
                onClick={this.handleRetry}
                className="min-h-[44px] px-5 rounded-full bg-[#0A84FF] text-white text-[14px] font-semibold inline-flex items-center gap-1.5 ios-press cursor-pointer"
              >
                <AppIcon icon={RefreshCw} size="sm" />
                <span>{translateBoundary('try_again', 'Try Again')}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] px-5 rounded-full bg-[#0A84FF] text-white text-[14px] font-semibold inline-flex items-center gap-1.5 active:opacity-75 transition-opacity duration-150 cursor-pointer"
              >
                <AppIcon icon={RefreshCw} size="sm" />
                <span>{translateBoundary('chunk_error_reload', 'Reload')}</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    return (
      <React.Fragment key={this.state.attemptKey}>
        {this.props.children}
      </React.Fragment>
    );
  }
}

export type RetryableLazyComponent<T extends React.ComponentType<any>> = React.FC<
  React.ComponentProps<T>
> & {
  reset: () => void;
};

const RETRYABLE_CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;

function loadWithRetry<T>(
  loader: () => Promise<T>,
  retriesLeft = 2,
  delayMs = 250
): Promise<T> {
  return loader().catch((err: unknown) => {
    const message = err instanceof Error ? err.message : String(err ?? '');
    if (retriesLeft <= 0 || !RETRYABLE_CHUNK_ERROR.test(message)) {
      throw err;
    }
    return new Promise<T>((resolve) => {
      window.setTimeout(() => {
        resolve(loadWithRetry(loader, retriesLeft - 1, delayMs * 2));
      }, delayMs);
    });
  });
}

export function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): RetryableLazyComponent<T> {
  const retryLoader = () => loadWithRetry(loader);
  let LazyImpl = React.lazy(retryLoader);
  const Wrapper = ((props: React.ComponentProps<T>) => (
    <LazyImpl {...(props as any)} />
  )) as RetryableLazyComponent<T>;
  Wrapper.reset = () => {
    LazyImpl = React.lazy(retryLoader);
  };
  return Wrapper;
}

