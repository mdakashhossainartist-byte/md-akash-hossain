import { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  // Already running as an installed standalone app
  if (isInstalled) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="w-full flex items-center justify-between px-3 py-2 text-xs border border-[var(--border-strong)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)] hover:bg-[var(--accent-primary-hover)] studio-transition cursor-pointer"
      >
        <span className="flex items-center gap-2 whitespace-nowrap">
          <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Install App
        </span>
        <span className="font-mono-tabular text-[10px] opacity-80">
          {isInstallable ? 'NOW' : isIOS ? 'iOS' : 'PHONE'}
        </span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Install mad studio on phone"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <div className="w-full max-w-md border border-[var(--border-strong)] bg-[var(--surface-panel)] text-[var(--ink-primary)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-display font-semibold">Install mad studio on your phone</h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install guide"
                className="p-1 text-[var(--ink-muted)] hover:text-[var(--ink-primary)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs text-[var(--ink-secondary)] leading-relaxed space-y-2 list-decimal list-inside">
                <li>Open this link in Safari on iPhone or iPad.</li>
                <li>Tap the Share icon in the Safari toolbar.</li>
                <li>Select Add to Home Screen, then tap Add.</li>
              </ol>
            ) : (
              <div className="space-y-3 text-xs text-[var(--ink-secondary)] leading-relaxed">
                <ol className="space-y-1.5 list-decimal list-inside">
                  <li>Open the Shared App URL in Chrome on your Android phone.</li>
                  <li>Tap the 3-dot menu (⋮) in Chrome&apos;s top right corner.</li>
                  <li>Tap Install app / Add to Home screen — runs fullscreen &amp; offline.</li>
                </ol>
                <p className="text-[11px] text-[var(--ink-muted)] pt-2 border-t border-[var(--border-hairline)]">
                  Need a standalone <span className="font-mono-tabular">.apk</span> file? Push the project to GitHub — the included <span className="font-mono-tabular">android-apk.yml</span> workflow compiles a downloadable APK automatically with Android SDK.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 text-xs font-medium border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
}
