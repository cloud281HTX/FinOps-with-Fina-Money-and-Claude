import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('FinOps Portal ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as {
          error?: string;
          operationType?: string;
          path?: string;
        };
        if (parsed.error) {
          friendlyMessage = `Database ${parsed.operationType || 'operation'} failed on ${
            parsed.path || 'workspace'
          }: ${parsed.error}`;
        }
      } catch {
        // Not a JSON-formatted FirestoreErrorInfo
      }

      return (
        <div className="min-h-screen bg-light-surface flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-light-surface-container-lowest border border-light-outline-variant rounded-lg p-6 shadow-sm">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded bg-light-error-container text-light-on-error-container flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  error
                </span>
              </div>
              <div className="min-w-0">
                <h1 className="font-headline text-headline-sm text-light-on-surface">
                  Workspace Error
                </h1>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1 break-words">
                  {friendlyMessage}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
              >
                Reload Workspace
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
