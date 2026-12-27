import { useEffect } from 'react';

export interface ApprovalModalState {
  title: string;
  actionLabel: string;
  description: string;
  impact: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
}

interface ApprovalModalProps {
  request: ApprovalModalState | null;
  onClose: () => void;
}

/**
 * Human-in-the-loop confirmation gate required before destructive, rollback,
 * or export actions. Replaces native window.confirm() popups.
 */
export function ApprovalModal({ request, onClose }: ApprovalModalProps) {
  useEffect(() => {
    if (!request) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [request, onClose]);

  if (!request) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="approval-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55"
    >
      <div className="w-full max-w-md border border-[var(--border-strong)] bg-[var(--surface-panel)] text-[var(--ink-primary)] p-6 space-y-4">
        <div>
          <p className="text-[11px] font-mono-tabular text-[var(--ink-muted)] mb-1">
            Control-Plane Confirmation Required
          </p>
          <h2 id="approval-modal-title" className="text-lg font-display font-semibold">
            {request.title}
          </h2>
        </div>

        <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">
          {request.description}
        </p>
        <p className="text-xs font-mono-tabular text-[var(--ink-muted)] border-t border-b border-[var(--border-hairline)] py-2.5">
          Scope: {request.impact}
        </p>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium border border-[var(--border-hairline)] text-[var(--ink-primary)] hover:bg-[var(--surface-hover)] studio-transition cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={async () => {
              await request.onConfirm();
              onClose();
            }}
            className={`px-4 py-2 text-xs font-medium studio-transition cursor-pointer ${
              request.destructive
                ? 'bg-[var(--signal-blocked)] text-white hover:opacity-90'
                : 'bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)]'
            }`}
          >
            {request.actionLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
