import type { StudioView } from '../core/schemas';

interface TopBarProps {
  activeView: StudioView;
  onSelectView: (view: StudioView) => void;
  onOpenImport: () => void;
}

const NAV_ITEMS: ReadonlyArray<{ id: StudioView; label: string }> = [
  { id: 'studio', label: 'Studio' },
  { id: 'media', label: 'Media' },
  { id: 'formats', label: 'Formats' },
  { id: 'techpack', label: 'Tech-Pack' },
  { id: 'security', label: 'Security' },
];

/**
 * Strict 3-zone top bar contract:
 * [Single-line brand wordmark] — [4 concise single-line links] — [1 primary CTA]
 */
export function TopBar({ activeView, onSelectView, onOpenImport }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 h-14 px-5 md:px-6 flex items-center justify-between gap-8 border-b border-[var(--border-hairline)] bg-[var(--surface-shell)] studio-transition">
      <button
        type="button"
        onClick={() => onSelectView('studio')}
        className="font-display text-base font-semibold tracking-tight text-[var(--ink-primary)] whitespace-nowrap shrink-0 cursor-pointer"
      >
        mad studio
      </button>

      <nav aria-label="Studio views" className="hidden sm:flex items-center gap-6">
        {NAV_ITEMS.map((item) => {
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`relative py-1 text-sm whitespace-nowrap shrink-0 studio-transition cursor-pointer ${
                active
                  ? 'text-[var(--ink-primary)] font-medium'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink-primary)]'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute left-0 right-0 -bottom-[17px] h-px bg-[var(--ink-primary)]"
                />
              )}
            </button>
          );
        })}
      </nav>

      <button
        type="button"
        onClick={onOpenImport}
        className="px-4 py-2 text-xs font-medium bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] studio-transition whitespace-nowrap shrink-0 cursor-pointer"
      >
        Import File
      </button>
    </header>
  );
}
