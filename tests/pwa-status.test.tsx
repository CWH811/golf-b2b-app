/**
 * @vitest-environment jsdom
 */
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { PwaStatus } from '@/app/PwaStatus';

// Component-level regression for the 2026-12-15 dead Update
// button: banner up, waiting worker already activated (null at
// tap time) — the tap must still give feedback and reload.
describe('PwaStatus update banner', () => {
  const reload = vi.fn();
  const originalLocation = window.location;
  let controllerChangeListeners: Set<() => void>;
  let getRegistration: () => Promise<{
    waiting: { postMessage: (message: { type: string }) => void } | null;
  }>;

  const fireControllerChange = () => {
    act(() => {
      controllerChangeListeners.forEach((listener) => listener());
    });
  };

  beforeEach(() => {
    reload.mockClear();
    controllerChangeListeners = new Set();
    // Default tap-time state: worker already activated, so the
    // fresh registration has no waiting worker — the exact state
    // that made the old handler silently return.
    getRegistration = vi.fn(async () => ({ waiting: null }));

    Object.defineProperty(window, 'location', {
      value: { ...originalLocation, reload },
      writable: true,
      configurable: true,
    });
    window.matchMedia = vi.fn().mockReturnValue({
      matches: true, // standalone PWA, like Colin's home-screen app
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia;

    const registration = {
      waiting: { postMessage: vi.fn() }, // waiting at mount: banner shows
      installing: null,
      addEventListener: vi.fn(),
    };
    Object.defineProperty(window.navigator, 'serviceWorker', {
      value: {
        ready: Promise.resolve(registration),
        controller: {},
        getRegistration: () => getRegistration(),
        addEventListener: vi.fn((_type: string, listener: () => void) => {
          controllerChangeListeners.add(listener);
        }),
        removeEventListener: vi.fn((_type: string, listener: () => void) => {
          controllerChangeListeners.delete(listener);
        }),
      },
      configurable: true,
    });
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
      configurable: true,
    });
    vi.restoreAllMocks();
  });

  it('tapping Update shows Updating… and reloads even with no waiting worker', async () => {
    render(<PwaStatus />);

    const button = await screen.findByRole('button', { name: 'Update' });
    fireEvent.click(button);

    const updating = await screen.findByRole('button', { name: 'Updating…' });
    expect((updating as HTMLButtonElement).disabled).toBe(true);

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(getRegistration).toHaveBeenCalledTimes(1);
  });

  it('synchronous double-tap runs the update flow only once', async () => {
    let resolveRegistration: (value: { waiting: null }) => void = () => {};
    getRegistration = vi.fn(
      () =>
        new Promise<{ waiting: null }>((resolve) => {
          resolveRegistration = resolve;
        })
    );
    render(<PwaStatus />);

    const button = await screen.findByRole('button', { name: 'Update' });
    fireEvent.click(button);
    fireEvent.click(button);

    expect(getRegistration).toHaveBeenCalledTimes(1);
    resolveRegistration({ waiting: null });
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  });

  it('controllerchange before any tap does not reload or drop the banner', async () => {
    render(<PwaStatus />);
    await screen.findByRole('button', { name: 'Update' });

    // sw.js skipWaiting()s on install, so this fires on its own;
    // it must not yank the page or hide the still-valid prompt.
    fireControllerChange();

    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Update' })).toBeTruthy();
  });

  it('controllerchange after tap clears the banner and reloads exactly once', async () => {
    const waiting = { postMessage: vi.fn() };
    getRegistration = vi.fn(async () => ({ waiting }));
    render(<PwaStatus />);

    const button = await screen.findByRole('button', { name: 'Update' });
    fireEvent.click(button);

    await waitFor(() =>
      expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    );
    expect(reload).not.toHaveBeenCalled();

    fireControllerChange();
    fireControllerChange();

    expect(reload).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('GCore update available')).toBeNull();
  });

  it('offline tap does not reload and explains why', async () => {
    Object.defineProperty(window.navigator, 'onLine', {
      value: false,
      configurable: true,
    });
    try {
      render(<PwaStatus />);
      const button = await screen.findByRole('button', { name: 'Update' });
      fireEvent.click(button);

      expect(reload).not.toHaveBeenCalled();
      expect(getRegistration).not.toHaveBeenCalled();
      expect(screen.getByText(/You're offline/)).toBeTruthy();
      // Banner stays tappable for when connectivity returns.
      expect(
        (screen.getByRole('button', { name: 'Update' }) as HTMLButtonElement)
          .disabled
      ).toBe(false);
    } finally {
      Object.defineProperty(window.navigator, 'onLine', {
        value: true,
        configurable: true,
      });
    }
  });
});
