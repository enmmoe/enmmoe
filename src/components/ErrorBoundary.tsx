import React, { Component, type ReactNode, type ErrorInfo } from 'react';
import { EnmmoeLogo } from './EnmmoeLogo';
import { Info } from 'lucide-react';
import { AppIcon } from './ui/Icon';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.warn('ErrorBoundary caught error:', error, errorInfo);
  }

  public render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="min-h-app-screen bg-white dark:bg-black text-black dark:text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="w-16 h-16 rounded-full bg-[#767680]/[0.10] dark:bg-[#767680]/[0.20] flex items-center justify-center text-[#0A84FF] mb-4">
            <AppIcon icon={Info} size="hero" />
          </div>
          <div className="mb-3">
            <EnmmoeLogo height={28} ariaLabel="enmmoe" />
          </div>
          <p className="text-[15px] text-[#636366] dark:text-[#98989D] max-w-sm mb-6">
            Something unexpected happened. Reload to restore your session.
          </p>
          <button
            onClick={() => {
              this.setState({ hasError: false });
              window.location.reload();
            }}
            className="min-h-[44px] px-6 py-2.5 bg-[#0A84FF] hover:bg-[#0070E0] text-white rounded-full font-semibold text-[15px] active:opacity-75 transition-opacity duration-150 cursor-pointer"
          >
            Refresh
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
