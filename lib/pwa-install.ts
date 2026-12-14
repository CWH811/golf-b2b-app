// Step 5: install-prompt decision logic, kept pure so it is
// unit-testable without a browser. The rules that keep it from
// nagging: never in standalone (already installed), never within
// the snooze window after a dismissal, and only when the browser
// actually offers an install path — a captured
// beforeinstallprompt event (Chromium) or iOS Safari's manual
// Share → Add to Home Screen flow.

export const INSTALL_DISMISSED_KEY = 'gcore-install-dismissed-at';
export const INSTALL_SNOOZE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export type InstallPromptKind = 'native' | 'ios-instructions' | null;

export interface InstallPromptState {
  /** Running as an installed app (display-mode: standalone / iOS navigator.standalone). */
  isStandalone: boolean;
  /** A beforeinstallprompt event has been captured and not yet used. */
  hasNativePrompt: boolean;
  /** iPhone/iPad Safari, where install is manual via the Share sheet. */
  isIosSafari: boolean;
  /** Epoch ms of the last dismissal, or null if never dismissed. */
  dismissedAt: number | null;
  now: number;
}

export function installPromptKind(state: InstallPromptState): InstallPromptKind {
  if (state.isStandalone) return null;
  if (
    state.dismissedAt !== null &&
    state.now - state.dismissedAt < INSTALL_SNOOZE_MS
  ) {
    return null;
  }
  if (state.hasNativePrompt) return 'native';
  if (state.isIosSafari) return 'ios-instructions';
  return null;
}

/**
 * iOS Safari detection for the manual install instructions. iPadOS
 * reports a Mac user agent, so touch points break the tie. Other
 * iOS browsers (CriOS/FxiOS/EdgiOS) cannot add to the home screen
 * the same way, so they are excluded.
 */
export function isIosSafari(userAgent: string, maxTouchPoints: number): boolean {
  const isIosDevice =
    /iPhone|iPad|iPod/.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  if (!isIosDevice) return false;
  if (/CriOS|FxiOS|EdgiOS|OPiOS/.test(userAgent)) return false;
  return /Safari/.test(userAgent);
}

export function readDismissedAt(storage: {
  getItem: (key: string) => string | null;
}): number | null {
  try {
    const raw = storage.getItem(INSTALL_DISMISSED_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}
