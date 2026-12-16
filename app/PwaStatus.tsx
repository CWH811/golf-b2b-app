'use client';

// PWA status banners: offline, update available, and (Step 5)
// install. The install banner is dismissible and snoozes for 30
// days after dismissal (lib/pwa-install), shows the native prompt
// on Chromium via beforeinstallprompt, and falls back to manual
// Share → Add to Home Screen instructions on iOS Safari, which
// never fires beforeinstallprompt.

import { useCallback, useEffect, useRef, useState } from 'react';
import { Share, X } from 'lucide-react';
import {
  INSTALL_DISMISSED_KEY,
  installPromptKind,
  isIosSafari,
  readDismissedAt,
} from '@/lib/pwa-install';
import {
  applyPwaUpdate,
  armReloadWatchdog,
  shouldApplyPwaUpdate,
  PWA_OFFLINE_UPDATE_MESSAGE,
  PWA_UPDATE_STALLED_MESSAGE,
} from '@/lib/pwa-update';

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
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const [updateStalled, setUpdateStalled] = useState(false);
  const watchdogCancelRef = useRef<(() => void) | null>(null);
  // Refs mirror the update flow for event handlers: the click
  // handler must not run twice, and a controllerchange arriving
  // after the tap must clear the banner and reload exactly once
  // even if it beats the applyPwaUpdate listener.
  const updatingRef = useRef(false);
  const reloadedRef = useRef(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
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

  // Single reload path for the update flow: clears the banner,
  // then reloads — at most once, however many signals arrive.
  const reloadOnce = useCallback(() => {
    if (reloadedRef.current) return;
    reloadedRef.current = true;
    setUpdateAvailable(false);
    // iOS watchdog: if reload() no-ops and this page is still
    // alive in ~5s, resurface the banner with a Retry instead
    // of stranding the user on "Updating…".
    watchdogCancelRef.current?.();
    watchdogCancelRef.current = armReloadWatchdog({
      onStalled: () => {
        reloadedRef.current = false;
        updatingRef.current = false;
        setIsUpdating(false);
        setUpdateStalled(true);
        setUpdateMessage(PWA_UPDATE_STALLED_MESSAGE);
        setUpdateAvailable(true);
      },
    });
    window.location.reload();
  }, []);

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
    // A new worker taking control after the user tapped Update
    // means the update is applied: clear the banner and reload
    // once onto the new version. Before any tap we deliberately
    // do nothing — sw.js skipWaiting()s on install, so this also
    // fires on its own, and yanking the page mid-task (or
    // silently dropping the banner while the open page still runs
    // old code) would be worse than leaving Update tappable.
    const handleControllerChange = () => {
      if (updatingRef.current) {
        reloadOnce();
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        handleControllerChange
      );
      navigator.serviceWorker.ready.then((registration) => {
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
      watchdogCancelRef.current?.();
      window.removeEventListener('online', updateOnlineStatus);
      window.removeEventListener('offline', updateOnlineStatus);
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt as EventListener);
      window.removeEventListener('appinstalled', handleAppInstalled);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener(
          'controllerchange',
          handleControllerChange
        );
      }
    };
  }, [reloadOnce]);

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

  const handleUpdate = () => {
    if (updatingRef.current) {
      return;
    }
    // Offline guard: reloading offline can strand the PWA on a
    // blank page. Keep the banner, explain, and let Update work
    // once connectivity returns.
    if (!shouldApplyPwaUpdate(window.navigator.onLine)) {
      setUpdateMessage(PWA_OFFLINE_UPDATE_MESSAGE);
      return;
    }
    setUpdateMessage(null);
    setUpdateStalled(false);
    updatingRef.current = true;
    setIsUpdating(true);
    // Always reloads (see lib/pwa-update): a fresh registration
    // lookup at tap time, SKIP_WAITING + controllerchange when a
    // worker really is waiting, plain reload when it already
    // activated — never the old silent no-op.
    void applyPwaUpdate({
      serviceWorker:
        'serviceWorker' in navigator ? navigator.serviceWorker : null,
      reload: reloadOnce,
    });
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
        <div role="status" className="flex items-center justify-between gap-3 rounded-2xl border border-[#39FF14]/30 bg-[#161719]/95 px-4 py-3 text-sm text-slate-200 shadow-[0_12px_35px_rgba(0,0,0,0.35)] backdrop-blur">
          <div>
            <div className="font-semibold text-white">GCore update available</div>
            <div className="text-xs text-slate-400">
              {updateMessage ?? 'Refresh to apply the latest version.'}
            </div>
          </div>
          <button
            type="button"
            onClick={handleUpdate}
            disabled={isUpdating}
            aria-live="polite"
            className="rounded-full bg-[#39FF14] px-3 py-2 text-sm font-semibold text-[#101210] transition hover:bg-[#2fda0d] disabled:cursor-wait disabled:opacity-70"
          >
            {isUpdating ? 'Updating…' : updateStalled ? 'Retry' : 'Update'}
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
