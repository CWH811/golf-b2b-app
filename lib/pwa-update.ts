// PWA update application logic, kept injectable so it is
// unit-testable without a browser.
//
// Why this exists (2026-12-15 dead Update button): sw.js calls
// self.skipWaiting() during install, so a new worker activates
// immediately and registration.waiting is null by the time the
// user taps Update. The old handler read a registration captured
// at mount and returned silently when .waiting was null — the
// banner stayed up and the button did nothing. The rule now:
// tapping Update ALWAYS reloads. If a waiting worker really is
// there, ask it to skip waiting and reload when it takes control
// (controllerchange), with a timeout fallback so a worker that
// never activates still cannot strand the user.

export const PWA_UPDATE_TIMEOUT_MS = 1500;

export interface WaitingWorkerLike {
  postMessage: (message: { type: string }) => void;
}

export interface RegistrationLike {
  waiting: WaitingWorkerLike | null;
}

export interface ServiceWorkerContainerLike {
  getRegistration: () => Promise<RegistrationLike | undefined>;
  addEventListener: (type: 'controllerchange', listener: () => void) => void;
  removeEventListener: (type: 'controllerchange', listener: () => void) => void;
}

export interface PwaUpdateDeps {
  /** navigator.serviceWorker, or null/undefined where unsupported. */
  serviceWorker?: ServiceWorkerContainerLike | null;
  reload: () => void;
  /** Fallback reload delay while waiting for controllerchange. */
  timeoutMs?: number;
}

/**
 * Apply a pending PWA update, reloading exactly once per call
 * no matter what state the service worker is in:
 * - no service worker support / lookup fails or hangs → reload
 * - fresh registration has no waiting worker (already activated,
 *   the common case with skipWaiting-on-install) → reload
 * - waiting worker exists → SKIP_WAITING, reload on
 *   controllerchange, or after timeoutMs if that never fires
 */
export function applyPwaUpdate(deps: PwaUpdateDeps): Promise<void> {
  const timeoutMs = deps.timeoutMs ?? PWA_UPDATE_TIMEOUT_MS;
  const container = deps.serviceWorker ?? null;

  return new Promise<void>((resolve) => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const onControllerChange = () => finish();

    const finish = () => {
      if (finished) return;
      finished = true;
      try {
        if (timer !== null) clearTimeout(timer);
        container?.removeEventListener('controllerchange', onControllerChange);
      } catch {
        // Cleanup must never block the reload — that is the one
        // thing this function guarantees.
      } finally {
        try {
          deps.reload();
        } finally {
          resolve();
        }
      }
    };

    if (!container) {
      finish();
      return;
    }

    // Arm the timer before anything that could throw, then
    // listen before asking the worker to activate so a fast
    // controllerchange cannot slip past us. The timer also bounds
    // a getRegistration() that hangs (seen on iOS PWAs): either
    // way the user gets their reload.
    timer = setTimeout(finish, timeoutMs);
    try {
      container.addEventListener('controllerchange', onControllerChange);
    } catch {
      finish();
      return;
    }

    let registrationPromise: Promise<RegistrationLike | undefined>;
    try {
      registrationPromise = container.getRegistration();
    } catch {
      finish();
      return;
    }
    registrationPromise
      .then((registration) => {
        if (finished) return;
        const waiting = registration?.waiting;
        if (!waiting) {
          finish();
          return;
        }
        try {
          waiting.postMessage({ type: 'SKIP_WAITING' });
        } catch {
          finish();
        }
        // Reload now happens on controllerchange, or when the
        // timeout above fires — whichever comes first.
      })
      .catch(() => finish());
  });
}

/** How long to wait for a reload to actually unload the page. */
export const PWA_RELOAD_WATCHDOG_MS = 5000;

export const PWA_OFFLINE_UPDATE_MESSAGE =
  "You're offline — reconnect, then tap Update. Reloading now could strand you on a blank page.";

export const PWA_UPDATE_STALLED_MESSAGE =
  'The update did not finish reloading. Tap Retry, or close and reopen GCore.';

/**
 * Offline guard: never reload for an update while offline. The
 * service worker may serve the shell from cache, but a fresh
 * navigation can also strand an iOS PWA on a blank page with no
 * way back until connectivity returns. The banner stays up and
 * Update works once back online.
 */
export function shouldApplyPwaUpdate(isOnline: boolean): boolean {
  return isOnline;
}

export interface ReloadWatchdogDeps {
  /** Called if the page is still alive after delayMs. */
  onStalled: () => void;
  delayMs?: number;
  setTimeoutFn?: (callback: () => void, ms: number) => unknown;
  clearTimeoutFn?: (handle: unknown) => void;
}

/**
 * iOS reload watchdog: window.location.reload() occasionally
 * no-ops in a home-screen PWA, leaving the user staring at
 * "Updating…" forever. Arm this when the reload is issued; if
 * the page has not unloaded within delayMs, onStalled lets the
 * UI offer a retry instead. Returns a cancel function (call on
 * unmount). In a successful reload the timer simply dies with
 * the page.
 */
export function armReloadWatchdog(deps: ReloadWatchdogDeps): () => void {
  const setTimeoutFn =
    deps.setTimeoutFn ??
    ((callback: () => void, ms: number) => setTimeout(callback, ms));
  const clearTimeoutFn =
    deps.clearTimeoutFn ??
    ((handle: unknown) =>
      clearTimeout(handle as ReturnType<typeof setTimeout>));
  const handle = setTimeoutFn(
    deps.onStalled,
    deps.delayMs ?? PWA_RELOAD_WATCHDOG_MS
  );
  return () => clearTimeoutFn(handle);
}
