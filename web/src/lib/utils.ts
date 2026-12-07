/** Tương đương Result<T> của Kotlin. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const fail = (error: unknown): Result<never> => ({
  ok: false,
  error: error instanceof Error ? error.message : String(error ?? 'Không xác định'),
});

/** UUID ngắn gọn, an toàn cả trên môi trường thiếu crypto.randomUUID (http không bảo mật). */
export function uid(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/**
 * Địa chỉ trang cá nhân Facebook → URL chuẩn (thiếu https:// thì bổ sung).
 * Không nhận ra trang Facebook (rỗng, chỉ là tên tài khoản, link Zalo, chỉ có tên miền…) → null.
 */
export function facebookProfileUrl(raw: string | undefined): string | null {
  const value = (raw ?? '').trim();
  if (!/^(?:https?:\/\/)?(?:www\.|m\.|web\.)?(?:facebook\.com|fb\.com|fb\.me)\/\S+$/i.test(value)) return null;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}
