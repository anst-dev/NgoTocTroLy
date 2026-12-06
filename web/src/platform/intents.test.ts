import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dialPhone, openGoogleMaps, openUrl, openZalo, shareToZaloOrChooser } from './intents';
import { setPlatformNotifier } from './notify';

describe('intents (ClanIntentHelper port)', () => {
  let appended: HTMLAnchorElement[];
  let toast: (message: string) => void;

  beforeEach(() => {
    appended = [];
    toast = vi.fn<(message: string) => void>();
    setPlatformNotifier(toast);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      appended.push(node as HTMLAnchorElement);
      return node;
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {}); // Chặn điều hướng jsdom
  });

  afterEach(() => {
    setPlatformNotifier(() => {});
  });

  it('openGoogleMaps mở đúng URL fallback web của Android', () => {
    openGoogleMaps(21.028511, 105.834161, 'Đình Bảng');
    expect(appended).toHaveLength(1);
    expect(appended[0].href).toBe('https://www.google.com/maps/search/?api=1&query=21.028511,105.834161');
    expect(appended[0].target).toBe('_blank');
    expect(appended[0].rel).toContain('noopener');
  });

  it('dialPhone làm sạch số và mở tel:', () => {
    dialPhone('0912.345.601');
    expect(appended[0].href).toBe('tel:0912345601');
    expect(appended[0].target).toBe(''); // tel: không được mở tab mới
    expect(toast).not.toHaveBeenCalled();
  });

  it('dialPhone rỗng → toast đúng chuỗi Android', () => {
    dialPhone('');
    expect(appended).toHaveLength(0);
    expect(toast).toHaveBeenCalledWith('Chưa có số điện thoại trong hồ sơ');
  });

  it('openZalo không có liên kết/số → toast đúng chuỗi', () => {
    openZalo('', '');
    expect(appended).toHaveLength(0);
    expect(toast).toHaveBeenCalledWith('Chưa có liên kết Zalo trong hồ sơ');
  });

  it('openZalo ưu tiên zaloLink http(s)', () => {
    openZalo('https://zalo.me/0912345603', '');
    expect(appended[0].href).toBe('https://zalo.me/0912345603');
    expect(appended[0].target).toBe('_blank');
  });

  it('openZalo fallback theo số điện thoại đã làm sạch', () => {
    openZalo('', '0912 345.603');
    expect(appended[0].href).toBe('https://zalo.me/0912345603');
  });

  it('openUrl bỏ qua chuỗi rỗng và mở URL thật', () => {
    openUrl('');
    expect(appended).toHaveLength(0);
    openUrl('https://ngotoc.vn/bai-goc');
    expect(appended[0].href).toBe('https://ngotoc.vn/bai-goc');
  });

  it('shareToZaloOrChooser không có navigator.share → chép clipboard + toast', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      await shareToZaloOrChooser('Chúc Tết ấm no cả nhà');
      expect(writeText).toHaveBeenCalledWith('Chúc Tết ấm no cả nhà');
      expect(toast).toHaveBeenCalledWith('Đã sao chép nội dung — mở Zalo và dán để chia sẻ.');
    } finally {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    }
  });

  it('người dùng đóng hộp chia sẻ (AbortError) → im lặng', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn().mockRejectedValue(Object.assign(new Error('hủy'), { name: 'AbortError' })),
    });
    try {
      await shareToZaloOrChooser('Nội dung');
      expect(writeText).not.toHaveBeenCalled();
      expect(toast).not.toHaveBeenCalled();
    } finally {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
      delete (navigator as unknown as { share?: unknown }).share;
    }
  });

  it('share lỗi khác → fallback clipboard + toast', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: vi.fn().mockRejectedValue(new Error('lỗi mạng')),
    });
    try {
      await shareToZaloOrChooser('Nội dung', 'Chia sẻ lịch chúc Tết');
      expect(writeText).toHaveBeenCalledWith('Nội dung');
      expect(toast).toHaveBeenCalledWith('Đã sao chép nội dung — mở Zalo và dán để chia sẻ.');
    } finally {
      delete (navigator as unknown as { clipboard?: unknown }).clipboard;
      delete (navigator as unknown as { share?: unknown }).share;
    }
  });
});
