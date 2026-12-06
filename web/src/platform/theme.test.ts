import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, applyTextScale } from './theme';

const root = document.documentElement;

afterEach(() => {
  vi.unstubAllGlobals();
  delete root.dataset.theme;
  root.style.removeProperty('--ts');
  document.querySelector('meta[name="theme-color"]')?.remove();
});

describe('applyTheme', () => {
  it('dark → dataset.theme dark + meta theme-color #8C1D18', () => {
    const cleanup = applyTheme('dark');
    expect(root.dataset.theme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#8C1D18');
    cleanup();
  });

  it('light → dataset.theme light, meta theme-color vẫn #8C1D18 (thanh luôn sơn đỏ)', () => {
    applyTheme('light');
    expect(root.dataset.theme).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]')?.getAttribute('content')).toBe('#8C1D18');
  });

  it('system → theo matchMedia, cleanup gỡ listener change', () => {
    const addEventListener = vi.fn();
    const removeEventListener = vi.fn();
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener, removeEventListener })),
    );
    const cleanup = applyTheme('system');
    expect(root.dataset.theme).toBe('dark'); // matchMedia stub báo dark
    expect(addEventListener).toHaveBeenCalledTimes(1);
    cleanup();
    expect(removeEventListener).toHaveBeenCalledTimes(1);
    expect(root.dataset.theme).toBe('dark'); // cleanup không đổi giá trị hiện tại
  });

  it('system không có matchMedia → light, không lỗi', () => {
    vi.stubGlobal('matchMedia', undefined);
    const cleanup = applyTheme('system');
    expect(root.dataset.theme).toBe('light');
    cleanup();
  });
});

describe('applyTextScale', () => {
  it('chữ lớn → --ts 1.18, thường → 1', () => {
    applyTextScale(true);
    expect(root.style.getPropertyValue('--ts')).toBe('1.18');
    applyTextScale(false);
    expect(root.style.getPropertyValue('--ts')).toBe('1');
  });
});
