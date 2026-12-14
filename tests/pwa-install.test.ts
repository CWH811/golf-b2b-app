import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import {
  INSTALL_SNOOZE_MS,
  installPromptKind,
  isIosSafari,
  readDismissedAt,
} from '@/lib/pwa-install';
import { makeIcon } from '@/lib/icon-image';

// Step 5: install prompt must not nag, and the manifest must
// point at real square icons. Icons are generated at runtime by
// route handlers (app/icons/*.png/route.tsx) because binary PNGs
// cannot be pushed through the text-only deploy tooling.
describe('installPromptKind', () => {
  const base = {
    isStandalone: false,
    hasNativePrompt: true,
    isIosSafari: false,
    dismissedAt: null,
    now: 1_000_000_000_000,
  };

  it('shows the native prompt when the browser offers one', () => {
    expect(installPromptKind(base)).toBe('native');
  });

  it('falls back to iOS instructions on iOS Safari', () => {
    expect(
      installPromptKind({ ...base, hasNativePrompt: false, isIosSafari: true })
    ).toBe('ios-instructions');
  });

  it('shows nothing without an install path', () => {
    expect(installPromptKind({ ...base, hasNativePrompt: false })).toBeNull();
  });

  it('never prompts when already installed (standalone)', () => {
    expect(installPromptKind({ ...base, isStandalone: true })).toBeNull();
    expect(
      installPromptKind({
        ...base,
        isStandalone: true,
        hasNativePrompt: false,
        isIosSafari: true,
      })
    ).toBeNull();
  });

  it('snoozes for 30 days after dismissal, then may ask again', () => {
    const dismissedAt = base.now - INSTALL_SNOOZE_MS + 1;
    expect(installPromptKind({ ...base, dismissedAt })).toBeNull();
    const longAgo = base.now - INSTALL_SNOOZE_MS - 1;
    expect(installPromptKind({ ...base, dismissedAt: longAgo })).toBe('native');
  });
});

describe('isIosSafari', () => {
  const iphoneSafari =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
  const iphoneChrome =
    'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1';
  const ipadDesktopUa =
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
  const androidChrome =
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';

  it('detects iPhone Safari and iPadOS desktop-UA Safari', () => {
    expect(isIosSafari(iphoneSafari, 5)).toBe(true);
    expect(isIosSafari(ipadDesktopUa, 5)).toBe(true);
  });

  it('excludes other iOS browsers, desktop Mac, and Android', () => {
    expect(isIosSafari(iphoneChrome, 5)).toBe(false);
    expect(isIosSafari(ipadDesktopUa, 0)).toBe(false);
    expect(isIosSafari(androidChrome, 5)).toBe(false);
  });
});

describe('readDismissedAt', () => {
  it('parses stored timestamps and ignores garbage', () => {
    expect(readDismissedAt({ getItem: () => '123456' })).toBe(123456);
    expect(readDismissedAt({ getItem: () => null })).toBeNull();
    expect(readDismissedAt({ getItem: () => 'not-a-number' })).toBeNull();
    expect(
      readDismissedAt({
        getItem: () => {
          throw new Error('denied');
        },
      })
    ).toBeNull();
  });
});

describe('manifest + icons (Step 5)', () => {
  const root = path.resolve(__dirname, '..');
  const manifest = JSON.parse(
    readFileSync(path.join(root, 'public/manifest.webmanifest'), 'utf8')
  ) as {
    name: string;
    short_name: string;
    start_url: string;
    display: string;
    icons: { src: string; sizes: string; type: string; purpose: string }[];
  };

  it('is valid JSON with installable fields', () => {
    expect(manifest.name).toContain('GCore');
    expect(manifest.short_name).toBe('GCore');
    expect(manifest.start_url).toBe('/');
    expect(manifest.display).toBe('standalone');
  });

  it('declares 192, 512, and maskable icons served at real sizes', async () => {
    const byPurpose = (purpose: string, sizes: string) =>
      manifest.icons.find(
        (icon) => icon.purpose === purpose && icon.sizes === sizes
      );
    expect(byPurpose('any', '192x192')).toBeTruthy();
    expect(byPurpose('any', '512x512')).toBeTruthy();
    expect(byPurpose('maskable', '512x512')).toBeTruthy();

    for (const icon of manifest.icons) {
      // A route handler must exist at the manifest path…
      const route = path.join(root, 'app', icon.src, 'route.tsx');
      expect(existsSync(route), icon.src).toBe(true);
      // …and the generated PNG's IHDR width/height (bytes 16-24)
      // must match the declared sizes — the old manifest claimed
      // 192/512 for a 1408x768 image, which broke installability.
      const size = Number(icon.sizes.split('x')[0]);
      const res = makeIcon(size, icon.purpose === 'maskable');
      const bytes = Buffer.from(await res.arrayBuffer());
      expect(bytes.subarray(1, 4).toString('ascii')).toBe('PNG');
      const width = bytes.readUInt32BE(16);
      const height = bytes.readUInt32BE(20);
      expect(`${width}x${height}`).toBe(icon.sizes);
      expect(icon.type).toBe('image/png');
    }
  });

  it('apple-touch-icon is served at 180x180', async () => {
    const route = path.join(root, 'app/apple-touch-icon.png/route.tsx');
    expect(existsSync(route)).toBe(true);
    const bytes = Buffer.from(await makeIcon(180).arrayBuffer());
    expect(bytes.readUInt32BE(16)).toBe(180);
    expect(bytes.readUInt32BE(20)).toBe(180);
  });
});
