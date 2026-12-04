import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('[DELTA] Uncaught error:', error, errorInfo);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  public render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="min-h-screen bg-onyx-950 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-onyx-900 rounded-lg border border-onyx-800 p-6 space-y-4">
            <div className="flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 text-red-500" />
              <h2 className="text-lg font-display font-bold text-storm-100">Application Error</h2>
            </div>
            <p className="text-sm text-storm-300">
              Something went wrong while loading the application.
            </p>
            <pre className="text-xs text-red-400 bg-onyx-950 p-3 rounded border border-onyx-800 overflow-x-auto">
              {this.state.error?.toString() || 'Unknown error'}
            </pre>
            <button
              onClick={this.handleRetry}
              className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-safety-orange hover:bg-orange-600 text-white font-mono text-sm font-bold rounded transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Retry
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}