/**
 * Port của ClanIntentHelper.kt — liên kết ngoài 1 chạm trên Rich Cards:
 * Maps / Gọi điện / Zalo / Chia sẻ / mở bài gốc ngotoc.vn.
 */
import { facebookProfileUrl } from '../lib/utils';
import { platformToast } from './notify';

/**
 * Mở tab mới bằng thẻ <a> click — hoạt động cả trong PWA standalone iPhone
 * (window.open có thể bị chặn). Thất bại → fallback window.open.
 */
export function openExternal(url: string): void {
  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch {
    try {
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      // Ignored
    }
  }
}

export function openGoogleMaps(lat: number, lng: number, _label: string): void {
  // Đúng URL fallback web của Android (geo: intent không có trên web)
  openExternal(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
}

export function dialPhone(phone: string): void {
  const cleanPhone = phone.replace(/[^0-9+]/g, '');
  if (!cleanPhone) {
    platformToast('Chưa có số điện thoại trong hồ sơ');
    return;
  }
  // tel: phải mở app gọi điện — KHÔNG target _blank
  try {
    const a = document.createElement('a');
    a.href = `tel:${cleanPhone}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  } catch {
    // Ignored
  }
}

export function openZalo(zaloLink: string, fallbackPhone: string): void {
  const digits = fallbackPhone.replace(/[^0-9]/g, '');
  const targetUrl = /^https?:\/\//.test(zaloLink) ? zaloLink : digits ? `https://zalo.me/${digits}` : '';
  if (!targetUrl) {
    platformToast('Chưa có liên kết Zalo trong hồ sơ');
    return;
  }
  openExternal(targetUrl);
}

/** Mở trang Facebook cá nhân; thiếu/không nhận ra → mở tìm kiếm Facebook theo tên (kể cả người đã khuất). */
export function openFacebook(profileUrl: string, fallbackName: string): void {
  const targetUrl =
    facebookProfileUrl(profileUrl) ?? `https://www.facebook.com/search/top?q=${encodeURIComponent(fallbackName)}`;
  openExternal(targetUrl);
}

async function copyToClipboard(text: string): Promise<void> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
  } catch {
    // Rơi xuống execCommand
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  } catch {
    // Ignored
  }
}

export async function shareToZaloOrChooser(content: string, chooserTitle = 'Chia sẻ sang Zalo'): Promise<void> {
  const nav = typeof navigator === 'undefined' ? undefined : navigator;
  if (nav?.share) {
    try {
      await nav.share({ text: content, title: chooserTitle });
      return;
    } catch (err) {
      const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
      if (name === 'AbortError') return; // Người dùng đóng hộp chia sẻ
      // Lỗi khác → rơi xuống fallback bên dưới
    }
  }
  await copyToClipboard(content);
  platformToast('Đã sao chép nội dung — mở Zalo và dán để chia sẻ.');
}

export function openUrl(url: string): void {
  if (!url) return;
  openExternal(url);
}
