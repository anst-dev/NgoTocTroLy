/**
 * Theme sáng/tối + chữ lớn. dataset.theme đi qua CSS variables trong tokens.css;
 * thanh ứng dụng luôn sơn đỏ (#8C1D18) ở cả 2 theme qua meta theme-color.
 */
import type { ThemeMode } from '../app/contracts';

interface MqlLike {
  matches: boolean;
  addEventListener?: (type: string, fn: () => void) => void;
  removeEventListener?: (type: string, fn: () => void) => void;
  addListener?: (fn: () => void) => void; // Safari cũ
  removeListener?: (fn: () => void) => void;
}

const BRAND_COLOR = '#8C1D18';

function ensureThemeColorMeta(): HTMLMetaElement | null {
  if (typeof document === 'undefined') return null;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  return meta;
}

/** Áp theme; trả về cleanup (gỡ listener 'change' khi ở chế độ system). */
export function applyTheme(mode: ThemeMode): () => void {
  if (typeof document === 'undefined') return () => {};
  const root = document.documentElement;
  const meta = ensureThemeColorMeta();
  const paint = (dark: boolean): void => {
    root.dataset.theme = dark ? 'dark' : 'light';
    meta?.setAttribute('content', BRAND_COLOR);
  };
  if (mode !== 'system') {
    paint(mode === 'dark');
    return () => {};
  }
  const mql: MqlLike | null =
    typeof matchMedia === 'function' ? (matchMedia('(prefers-color-scheme: dark)') as unknown as MqlLike) : null;
  paint(mql?.matches ?? false);
  if (!mql) return () => {};
  const onChange = (): void => {
    paint(mql.matches);
  };
  if (mql.addEventListener) mql.addEventListener('change', onChange);
  else mql.addListener?.(onChange);
  return () => {
    if (mql.removeEventListener) mql.removeEventListener('change', onChange);
    else mql.removeListener?.(onChange);
  };
}

/** Chữ lớn +18% (LargeTextMode của Android) qua biến --ts. */
export function applyTextScale(largeTextMode: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.style.setProperty('--ts', largeTextMode ? '1.18' : '1');
}
