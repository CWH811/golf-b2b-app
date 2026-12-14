'use client';

// PWA status banners: offline, update available, and (Step 5)
// install. The install banner is dismissible and snoozes for 30
// days after dismissal (lib/pwa-install), shows the native prompt
// on Chromium via beforeinstallprompt, and falls back to manual
// Share → Add to Home Screen instructions on iOS Safari, which
// never fires beforeinstallprompt.

import { useEffect, useState } from 'react';
import { Share, X } from 'lucide-react';
import {
  INSTALL_DISMISSED_KEY,
  installPromptKind,
  isIosSafari,
  readDismissedAt,
} from '@/lib/pwa-install';

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone ===
      true
  );
}

export function PwaStatus() {
  const [isOnline, setIsOnline] = useState(() => typeof window !== 'undefined' ? window.navigator.onLine : true);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [serviceWorkerRegistration, setServiceWorkerRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [isStandalone, setIsStandalone] = useState(detectStandalone);
  const [dismissedAt, setDismissedAt] = useState<number | null>(() =>
    typeof window !== 'undefined' ? readDismissedAt(window.localStorage) : null
  );
  const [iosSafari] = useState(() =>
    typeof window !== 'undefined'
      ? isIosSafari(window.navigator.userAgent, window.navigator.maxTouchPoints)
      : false
  );
  // Captured once per mount for the snooze check; dismissal
  // updates dismissedAt, which is what re-renders the banner away.
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const updateOnlineStatus = () => setIsOnline(window.navigator.onLine);
    const handleBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as BeforeInstallPromptEvent);
    };
    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setIsStandalone(true);
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready.then((registration) => {
        setServiceWorkerRegistration(registration);

        const checkForUpdate = () => {
          if (registration.waiting) {
            setUpdateAvailable(true);
          }
        };

        checkForUpdate();

        registration.addEventListener('updatefound', () => {
          const installing = registration.installing;
          if (!installing) {
            return;
          }

          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              setUpdateAvailable(true);
            }
          });
        });
      });
    }

    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt as EventListener);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt as EventListener);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const dismissInstall = () => {
    const now = Date.now();
    setDismissedAt(now);
    try {
      window.localStorage.setItem(INSTALL_DISMISSED_KEY, String(now));
    } catch {
      // Private-mode storage failures just mean the banner can
      // reappear next visit; never break the app over it.
    }
  };

  const handleInstall = async () => {
    if (!installPrompt) {
      return;
    }

    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    if (choice.outcome === 'dismissed') {
      // They saw the browser's own prompt and said no — snooze
      // ours too instead of asking again next visit.
      dismissInstall();
    }
  };

  const handleUpdate = async () => {
    if (!serviceWorkerRegistration?.waiting) {
      return;
    }

    serviceWorkerRegistration.waiting.postMessage({ type: 'SKIP_WAITING' });
    window.location.reload();
  };

  if (isStandalone && isOnline && !updateAvailable) {
    return null;
  }

  const promptKind = installPromptKind({
    isStandalone,
    hasNativePrompt: installPrompt !== null,
    isIosSafari: iosSafari,
    dismissedAt,
    now,
  });

  return (
    <div className="fixed bottom-24 left-1/2 z-[60] flex w-[calc(100%-1.5rem)] max-w-md -translate-x-1/2 flex-col gap-2">
      {!isOnline ? (
        <div className="rounded-2xl border border-amber-500/30 bg-[#161719]/95 px-4 py-3 text-sm text-amber-200 shadow-[0_12px_35px_rgba(0,0,0,0.35)] backdrop-blur">
          Offline mode active — the app shell and cached views remain available.
        </div>
      ) : null}
      {updateAvailable ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#39FF14]/30 bg-[#161719]/95 px-4 py-3 text-sm text-slate-200 shadow-[0_12px_35px_rgba(0,0,0,0.35)] backdrop-blur">
          <div>
            <div className="font-semibold text-white">GCore update available</div>
            <div className="text-xs text-slate-400">Refresh to apply the latest version.</div>
          </div>
          <button
            type="button"
            onClick={handleUpdate}
            className="rounded-full bg-[#39FF14] px-3 py-2 text-sm font-semibold text-[#101210] transition hover:bg-[#2fda0d]"
          >
            Update
          </button>
        </div>
      ) : null}
      {promptKind === 'native' ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#39FF14]/30 bg-[#161719]/95 px-4 py-3 text-sm text-slate-200 shadow-[0_12px_35px_rgba(0,0,0,0.35)] backdrop-blur">
          <div>
            <div className="font-semibold text-white">Install GCore</div>
            <div className="text-xs text-slate-400">Add it to your device for faster field access.</div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={handleInstall}
              className="rounded-full bg-[#39FF14] px-3 py-2 text-sm font-semibold text-[#101210] transition hover:bg-[#2fda0d]"
            >
              Install
            </button>
            <button
              type="button"
              onClick={dismissInstall}
              aria-label="Dismiss install prompt"
              className="rounded-full p-2 text-slate-400 transition hover:bg-white/10 hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}
      {promptKind === 'ios-instructions' ? (
        <div className="flex items-start justify-between gap-3 rounded-2xl border border-[#39FF14]/30 bg-[#161719]/95 px-4 py-3 text-sm text-slate-200 shadow-[0_12px_35px_rgba(0,0,0,0.35)] backdrop-blur">
          <div>
            <div className="font-semibold text-white">Install GCore</div>
            <div className="mt-1 flex items-center gap-1.5 text-xs leading-relaxed text-slate-400">
              <span>Tap</span>
              <Share className="inline h-3.5 w-3.5 text-slate-300" aria-label="Share" />
              <span>Share, then &ldquo;Add to Home Screen&rdquo; for faster field access.</span>
            </div>
          </div>
          <button
            type="button"
            onClick={dismissInstall}
            aria-label="Dismiss install prompt"
            className="rounded-full p-2 text-slate-400 transition hover:bg-white/10 hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
