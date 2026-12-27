import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// Register zero-egress same-origin offline Service Worker (no-op if blocked in sandboxed preview)
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
      // Preview iframes or private browsing may restrict SW registration safely
    });
  });
}

createRoot(document.getElementById('root')!).render(<App />);
