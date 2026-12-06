/**
 * Cài đặt PWA: bắt beforeinstallprompt (Chrome/Android), hướng dẫn thủ công cho iOS,
 * phát hiện chế độ standalone.
 */
import { useEffect } from 'react';
import { createStore, useStore } from '../lib/store';

type InstallOutcome = 'accepted' | 'dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: InstallOutcome }>;
}

const state = createStore({ canInstall: false, isInstalled: false });
let promptEvent: BeforeInstallPromptEvent | null = null;
let installed = false;
let bound = false;

function refresh(): void {
  state.set({ canInstall: promptEvent !== null, isInstalled: installed || isStandalone() });
}

function ensureListeners(): void {
  if (bound || typeof window === 'undefined') return;
  bound = true;
  window.addEventListener('beforeinstallprompt', (ev: Event) => {
    ev.preventDefault(); // Chặn mini-infobar, hiện nút cài riêng của ứng dụng
    promptEvent = ev as BeforeInstallPromptEvent;
    refresh();
  });
  window.addEventListener('appinstalled', () => {
    promptEvent = null;
    installed = true;
    refresh();
  });
}

/** iPhone/iPad — kể cả iPadOS báo MacIntel nhưng có nhiều điểm chạm. */
export function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  return /iP(hone|ad|od)/.test(ua) || (ua.includes('Macintosh') && (navigator.maxTouchPoints ?? 0) > 1);
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined' || typeof matchMedia !== 'function') return false;
  try {
    return (
      matchMedia('(display-mode: standalone)').matches ||
      matchMedia('(display-mode: window-controls-overlay)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true
    );
  } catch {
    return false;
  }
}

const install = (): Promise<'accepted' | 'dismissed' | 'unavailable'> => {
  const ev = promptEvent;
  if (!ev) return Promise.resolve('unavailable');
  return ev.prompt()
    .then(() => ev.userChoice)
    .then((choice) => choice.outcome)
    .catch(() => 'unavailable');
};

export function useInstallPrompt(): {
  canInstall: boolean;
  isInstalled: boolean;
  ios: boolean;
  install: () => Promise<'accepted' | 'dismissed' | 'unavailable'>;
} {
  useEffect(() => {
    ensureListeners();
    refresh();
  }, []);
  const snap = useStore(state, (s) => s);
  return { ...snap, ios: isIos(), install };
}
