import React, { Component, type ReactNode, type ErrorInfo } from 'react';
import { EnmmoeLogo } from './EnmmoeLogo';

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
        <div className="min-h-screen bg-white dark:bg-black text-black dark:text-white flex flex-col items-center justify-center p-6 text-center">
          <div className="w-12 h-12 rounded-full bg-[#F2F2F7] dark:bg-[#1C1C1E] text-[#0A84FF] flex items-center justify-center mb-4">
            <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <div className="mb-3">
            <EnmmoeLogo height={28} ariaLabel="enmmoe" />
          </div>
          <p className="text-[15px] text-[#8E8E93] max-w-sm mb-6">
            Something unexpected happened. Reload to restore your session.
          </p>
          <button
            onClick={() => {
              this.setState({ hasError: false });
              window.location.reload();
            }}
            className="px-6 py-2.5 bg-[#0A84FF] hover:bg-[#0070E0] text-white rounded-2xl font-semibold text-[15px] ios-press cursor-pointer"
          >
            Refresh
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
