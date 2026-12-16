import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  applyPwaUpdate,
  PWA_UPDATE_TIMEOUT_MS,
  type ServiceWorkerContainerLike,
} from '@/lib/pwa-update';

// Regression: 2026-12-15 Colin's iPhone PWA showed "GCore update
// available" but Update did nothing. sw.js skipWaiting()s on
// install, so registration.waiting was null at tap time and the
// old handler returned silently. applyPwaUpdate must reload
// exactly once in every service-worker state.
function fakeContainer(
  registration: { waiting: { postMessage: (message: { type: string }) => void } | null } | undefined
) {
  const listeners = new Set<() => void>();
  const container: ServiceWorkerContainerLike = {
    getRegistration: vi.fn(async () => registration),
    addEventListener: vi.fn((_type, listener) => {
      listeners.add(listener);
    }),
    removeEventListener: vi.fn((_type, listener) => {
      listeners.delete(listener);
    }),
  };
  return {
    container,
    fireControllerChange: () => listeners.forEach((listener) => listener()),
    listenerCount: () => listeners.size,
  };
}

describe('applyPwaUpdate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('reloads when no waiting worker exists (the dead-button case)', async () => {
    const reload = vi.fn();
    const { container, listenerCount } = fakeContainer({ waiting: null });

    await applyPwaUpdate({ serviceWorker: container, reload });

    expect(container.getRegistration).toHaveBeenCalledTimes(1);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(listenerCount()).toBe(0);
  });

  it('reloads when there is no registration at all', async () => {
    const reload = vi.fn();
    const { container } = fakeContainer(undefined);

    await applyPwaUpdate({ serviceWorker: container, reload });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads without service worker support', async () => {
    const reload = vi.fn();

    await applyPwaUpdate({ serviceWorker: null, reload });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('posts SKIP_WAITING to a waiting worker and reloads on controllerchange', async () => {
    const reload = vi.fn();
    const waiting = { postMessage: vi.fn<(message: { type: string }) => void>() };
    const { container, fireControllerChange, listenerCount } = fakeContainer({
      waiting,
    });

    const done = applyPwaUpdate({ serviceWorker: container, reload });
    await vi.advanceTimersByTimeAsync(0);

    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();

    fireControllerChange();
    await done;

    expect(reload).toHaveBeenCalledTimes(1);
    expect(listenerCount()).toBe(0);

    // The fallback timer must not reload a second time.
    await vi.advanceTimersByTimeAsync(PWA_UPDATE_TIMEOUT_MS * 2);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('falls back to reload after the timeout if controllerchange never fires', async () => {
    const reload = vi.fn();
    const waiting = { postMessage: vi.fn<(message: { type: string }) => void>() };
    const { container, listenerCount } = fakeContainer({ waiting });

    const done = applyPwaUpdate({ serviceWorker: container, reload });
    await vi.advanceTimersByTimeAsync(0);
    expect(reload).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(PWA_UPDATE_TIMEOUT_MS);
    await done;

    expect(reload).toHaveBeenCalledTimes(1);
    expect(listenerCount()).toBe(0);
  });

  it('reloads if getRegistration rejects', async () => {
    const reload = vi.fn();
    const { container } = fakeContainer({ waiting: null });
    container.getRegistration = vi.fn(async () => {
      throw new Error('iOS said no');
    });

    await applyPwaUpdate({ serviceWorker: container, reload });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads if getRegistration hangs past the timeout', async () => {
    const reload = vi.fn();
    const { container } = fakeContainer({ waiting: null });
    container.getRegistration = vi.fn(
      () => new Promise<never>(() => {})
    );

    const done = applyPwaUpdate({ serviceWorker: container, reload });
    await vi.advanceTimersByTimeAsync(PWA_UPDATE_TIMEOUT_MS);
    await done;

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads if postMessage throws', async () => {
    const reload = vi.fn();
    const waiting = {
      postMessage: vi.fn<(message: { type: string }) => void>(() => {
        throw new Error('worker gone');
      }),
    };
    const { container } = fakeContainer({ waiting });

    await applyPwaUpdate({ serviceWorker: container, reload });

    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads once on controllerchange during lookup and never posts SKIP_WAITING after', async () => {
    const reload = vi.fn();
    const waiting = { postMessage: vi.fn<(message: { type: string }) => void>() };
    const { container, fireControllerChange } = fakeContainer({ waiting });
    let resolveRegistration: (value: { waiting: typeof waiting }) => void =
      () => {};
    container.getRegistration = vi.fn(
      () =>
        new Promise<{ waiting: typeof waiting }>((resolve) => {
          resolveRegistration = resolve;
        })
    );

    const done = applyPwaUpdate({ serviceWorker: container, reload });
    fireControllerChange();
    await done;
    expect(reload).toHaveBeenCalledTimes(1);

    // Late lookup resolution must not message the worker or
    // reload again.
    resolveRegistration({ waiting });
    await vi.advanceTimersByTimeAsync(PWA_UPDATE_TIMEOUT_MS * 2);
    expect(waiting.postMessage).not.toHaveBeenCalled();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('reloads even if addEventListener or getRegistration throws synchronously', async () => {
    const reload = vi.fn();
    const { container } = fakeContainer({ waiting: null });
    container.addEventListener = vi.fn(() => {
      throw new Error('nope');
    });
    await applyPwaUpdate({ serviceWorker: container, reload });
    expect(reload).toHaveBeenCalledTimes(1);

    const reload2 = vi.fn();
    const { container: container2 } = fakeContainer({ waiting: null });
    container2.getRegistration = vi.fn(() => {
      throw new Error('nope');
    });
    await applyPwaUpdate({ serviceWorker: container2, reload: reload2 });
    expect(reload2).toHaveBeenCalledTimes(1);
  });
});

import {
  armReloadWatchdog,
  shouldApplyPwaUpdate,
  PWA_RELOAD_WATCHDOG_MS,
} from '@/lib/pwa-update';

describe('offline guard + reload watchdog', () => {
  it('never applies an update while offline', () => {
    expect(shouldApplyPwaUpdate(false)).toBe(false);
    expect(shouldApplyPwaUpdate(true)).toBe(true);
  });

  it('fires onStalled after ~5s if the page never unloaded', () => {
    vi.useFakeTimers();
    const onStalled = vi.fn();
    armReloadWatchdog({ onStalled });
    vi.advanceTimersByTime(PWA_RELOAD_WATCHDOG_MS - 1);
    expect(onStalled).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onStalled).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('cancel prevents the stalled callback', () => {
    vi.useFakeTimers();
    const onStalled = vi.fn();
    const cancel = armReloadWatchdog({ onStalled, delayMs: 1000 });
    cancel();
    vi.advanceTimersByTime(5000);
    expect(onStalled).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
