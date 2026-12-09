/**
 * Đồng bộ chiều cao thật khả dụng (trừ bàn phím ảo trên mobile) vào CSS variables:
 * --app-h cho layout 100dvh thay thế, --app-top cho vùng bị viewport đùn xuống.
 */
import { useEffect } from 'react';

export function useVisualViewport(): void {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    const apply = (): void => {
      const height = vv?.height ?? window.innerHeight;
      const top = vv?.offsetTop ?? 0;
      document.documentElement.style.setProperty('--app-h', `${height}px`);
      document.documentElement.style.setProperty('--app-top', `${top}px`);
    };
    apply();
    vv?.addEventListener('resize', apply);
    vv?.addEventListener('scroll', apply);
    window.addEventListener('resize', apply);
    return () => {
      vv?.removeEventListener('resize', apply);
      vv?.removeEventListener('scroll', apply);
      window.removeEventListener('resize', apply);
    };
  }, []);
}
