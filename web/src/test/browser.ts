/**
 * Mock các Web API còn thiếu trong môi trường test (jsdom) — test UI gọi installBrowserMocks()
 * một lần ở đầu file. Chỉ định nghĩa khi API CHƯA có.
 */
import { vi } from 'vitest';

const initialMatchMedia = typeof window !== 'undefined' ? window.matchMedia : undefined;

export function installBrowserMocks(): void {
  if (typeof window.matchMedia !== 'function' || window.matchMedia === initialMatchMedia) {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
  }
  if (typeof window.scrollTo !== 'function') {
    vi.stubGlobal('scrollTo', vi.fn());
  }
  if (typeof Element.prototype.scrollTo !== 'function') {
    Element.prototype.scrollTo = vi.fn();
  }
  if (typeof globalThis.ResizeObserver !== 'function') {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
      },
    );
  }
  if (typeof globalThis.IntersectionObserver !== 'function') {
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(_callback: unknown) {}
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
        takeRecords(): unknown[] {
          return [];
        }
      },
    );
  }
  if (typeof speechSynthesis === 'undefined') {
    class StubSpeechSynthesisUtterance {
      text: string;
      lang = '';
      rate = 1;
      pitch = 1;
      volume = 1;
      voice: unknown = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }
    vi.stubGlobal('SpeechSynthesisUtterance', StubSpeechSynthesisUtterance);
    vi.stubGlobal('speechSynthesis', {
      getVoices: () => [],
      speak: vi.fn(),
      cancel: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  }
}
