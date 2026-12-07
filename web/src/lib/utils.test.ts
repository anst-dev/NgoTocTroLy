/**
 * Test facebookProfileUrl — bộ nhận diện link trang cá nhân Facebook dùng cho Danh bạ, form đóng góp và Cloud.
 */
import { describe, expect, it } from 'vitest';
import { facebookProfileUrl } from './utils';

describe('facebookProfileUrl', () => {
  it('Link đủ, thiếu https://, hoặc qua tên miền phụ của Facebook → URL chuẩn https', () => {
    expect(facebookProfileUrl('https://www.facebook.com/ngoducminh.it')).toBe('https://www.facebook.com/ngoducminh.it');
    expect(facebookProfileUrl('facebook.com/lan.ngo')).toBe('https://facebook.com/lan.ngo');
    expect(facebookProfileUrl('  www.facebook.com/profile.php?id=100001  ')).toBe(
      'https://www.facebook.com/profile.php?id=100001',
    );
    expect(facebookProfileUrl('m.facebook.com/bsmai')).toBe('https://m.facebook.com/bsmai');
    expect(facebookProfileUrl('fb.me/lan.ngo')).toBe('https://fb.me/lan.ngo');
    expect(facebookProfileUrl('FB.COM/lan.ngo')).toBe('https://FB.COM/lan.ngo');
  });

  it('Không phải trang cá nhân Facebook → null (Danh bạ tắt nút Facebook, không mở trang "đoán")', () => {
    const invalid: Array<string | undefined> = [
      undefined,
      '',
      '   ',
      'ngoducminh', // chỉ là tên tài khoản
      'facebook.com', // chỉ có tên miền
      'facebook.com/',
      'https://facebook.com/',
      'https://zalo.me/0912345678',
      'facebook.com.evil.com/lan.ngo', // giả mạo qua tên miền phụ
      'https://example.com/facebook.com/lan.ngo',
    ];
    for (const value of invalid) {
      expect(facebookProfileUrl(value)).toBeNull();
    }
  });
});
