import { Component, type ErrorInfo, type ReactNode } from 'react';
import { normalizeUnknownError, type StudioError } from '../core/errors';

interface ErrorBoundaryProps {
  paneName: string;
  children: ReactNode;
  onResetVault?: () => void;
}

interface ErrorBoundaryState {
  error: StudioError | null;
}

/**
 * Pane-level fault isolation boundary so a crash inside any parser or view
 * never takes down the entire mad studio shell.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { error: null };

  public static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: normalizeUnknownError(error) };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    // Intentionally redacted: only structured error name and boundary label recorded.
    console.error(`[mad studio] Fault isolated in ${this.props.paneName}:`, error.name, info.componentStack?.slice(0, 200));
  }

  private handleRetry = (): void => {
    this.setState({ error: null });
  };

  public render(): ReactNode {
    if (this.state.error) {
      const { error } = this.state;
      return (
        <div
          role="alert"
          className="p-8 border border-[var(--border-hairline)] bg-[var(--surface-panel)] text-[var(--ink-primary)]"
        >
          <p className="text-xs font-mono-tabular text-[var(--signal-blocked)] mb-2">
            Fault isolated · {error.code}
          </p>
          <h2 className="text-lg font-display font-semibold mb-2">
            {this.props.paneName} encountered a recoverable error
          </h2>
          <p className="text-sm text-[var(--ink-secondary)] max-w-xl leading-relaxed mb-6">
            {error.message} Other studio panes and verified snapshots remain intact.
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={this.handleRetry}
              className="px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
            >
              Retry pane
            </button>
            {this.props.onResetVault && (
              <button
                type="button"
                onClick={() => {
                  this.props.onResetVault?.();
                  this.handleRetry();
                }}
                className="px-4 py-2 text-xs font-medium border border-[var(--border-strong)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                Restore last snapshot
              </button>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
