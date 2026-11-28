import React, { Component, ErrorInfo, ReactNode } from 'react';
import { ShieldAlert, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: ''
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Unexpected application error'
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#060a14] px-4 text-slate-100">
          <div className="w-full max-w-md rounded-2xl border border-[#ef4444]/40 bg-[#0c1324] p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#ef4444]/40 bg-[#ef4444]/15 text-[#ef4444]">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-lg font-bold text-white">
              সিস্টেমে একটি ত্রুটি ঘটেছে
            </h2>
            <p className="mt-2 break-words text-xs text-slate-400">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#00e5ff] px-5 py-2.5 text-xs font-bold text-slate-950 hover:bg-[#33ecff]"
            >
              <RotateCcw className="h-4 w-4" />
              <span>রিলোড করুন</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
