import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { isChunkLoadError, triggerSafeChunkReload } from '../config/api';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface State {
  hasError: boolean;
  error?: Error;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('CartPilot ErrorBoundary caught an error:', error, errorInfo);
    if (isChunkLoadError(error)) {
      triggerSafeChunkReload();
    }
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: undefined });
    if (this.props.onReset) {
      this.props.onReset();
    }
  };

  public render() {
    if (this.state.hasError) {
      const isChunkError = isChunkLoadError(this.state.error);
      return (
        <div className="min-h-[260px] w-full flex items-center justify-center p-4">
          <div className="w-full max-w-lg p-6 rounded-2xl border border-brd bg-card/95 backdrop-blur-xl shadow-lg text-ink">
            <div className="flex items-start gap-3.5">
              <div
                className={`p-2.5 rounded-xl flex-shrink-0 ${
                  isChunkError
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                }`}
              >
                {isChunkError ? (
                  <RefreshCw className="w-5 h-5" />
                ) : (
                  <AlertTriangle className="w-5 h-5" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <h4 className="text-sm font-display font-bold text-ink">
                  {isChunkError
                    ? 'A newer version of CartPilot was deployed'
                    : this.props.fallbackTitle || 'Something went wrong rendering this component'}
                </h4>
                <p className="text-xs text-mut mt-1 leading-relaxed">
                  {isChunkError
                    ? 'Your browser tab held cached references from the previous release. Reload once to fetch the latest workspace assets.'
                    : 'An unexpected interface error occurred. Your session and data remain secure.'}
                </p>
                {!isChunkError && this.state.error?.message && (
                  <pre className="mt-2.5 p-2.5 rounded-lg bg-paper border border-brd font-mono text-[11px] text-rose-700 dark:text-rose-300 overflow-x-auto">
                    {this.state.error.message}
                  </pre>
                )}
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {isChunkError ? (
                    <button
                      onClick={() => window.location.reload()}
                      className="px-4 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition-all cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Load Latest Version</span>
                    </button>
                  ) : (
                    <>
                      <button
                        onClick={this.handleReset}
                        className="px-3.5 py-2 rounded-xl bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition-all cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Try Again</span>
                      </button>
                      <button
                        onClick={() => window.location.reload()}
                        className="px-3.5 py-2 rounded-xl border border-brd text-mut hover:text-ink text-xs font-semibold transition-all cursor-pointer"
                      >
                        Reload Page
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
