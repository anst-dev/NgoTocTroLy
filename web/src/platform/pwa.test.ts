import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { isIos, isStandalone, useInstallPrompt } from './pwa';

interface FakePromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('pwa', () => {
  it('chưa có beforeinstallprompt → canInstall false, install unavailable', () => {
    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current.canInstall).toBe(false);
    expect(result.current.isInstalled).toBe(false);
    return expect(result.current.install()).resolves.toBe('unavailable');
  });

  it('isStandalone: matchMedia standalone matches → true', () => {
    const mq = vi.fn(() => ({ matches: true }));
    vi.stubGlobal('matchMedia', mq);
    expect(isStandalone()).toBe(true);
    expect(mq).toHaveBeenCalledWith('(display-mode: standalone)');
  });

  it('isStandalone: không khớp và không có navigator.standalone → false', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: false })),
    );
    expect(isStandalone()).toBe(false);
  });

  it('isIos: iPadOS báo Macintosh nhưng nhiều điểm chạm → true', () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    });
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 2 });
    try {
      expect(isIos()).toBe(true);
    } finally {
      delete (navigator as unknown as { userAgent?: unknown }).userAgent;
      delete (navigator as unknown as { maxTouchPoints?: unknown }).maxTouchPoints;
    }
  });

  it('isIos: desktop Mac không chạm → false', () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    });
    Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 });
    try {
      expect(isIos()).toBe(false);
    } finally {
      delete (navigator as unknown as { userAgent?: unknown }).userAgent;
      delete (navigator as unknown as { maxTouchPoints?: unknown }).maxTouchPoints;
    }
  });

  it('nhận beforeinstallprompt → canInstall true, install trả outcome', async () => {
    const prompt = vi.fn(async () => {});
    const ev = Object.assign(new Event('beforeinstallprompt'), {
      prompt,
      userChoice: Promise.resolve({ outcome: 'accepted' as const }),
    }) as unknown as FakePromptEvent;
    window.dispatchEvent(ev);

    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current.canInstall).toBe(true);
    await expect(result.current.install()).resolves.toBe('accepted');
    expect(prompt).toHaveBeenCalledTimes(1);
  });

  it('appinstalled → prompt bị reset', async () => {
    const prompt = vi.fn(async () => {});
    window.dispatchEvent(
      Object.assign(new Event('beforeinstallprompt'), {
        prompt,
        userChoice: Promise.resolve({ outcome: 'dismissed' as const }),
      }),
    );
    window.dispatchEvent(new Event('appinstalled'));

    const { result } = renderHook(() => useInstallPrompt());
    expect(result.current.canInstall).toBe(false);
    await expect(result.current.install()).resolves.toBe('unavailable');
  });
});
