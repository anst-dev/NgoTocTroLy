/**
 * Unit test resolveApiBaseUrl — đảm bảo an toàn khi chạy trên Google AI Studio, VPS proxy, hoặc local.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_API_BASE_URL, resolveApiBaseUrl } from './backendConfig';

describe('resolveApiBaseUrl', () => {
  it('mặc định bỏ dấu "/" cuối khi trỏ backend VPS từ AI Studio', () => {
    expect(
      resolveApiBaseUrl('https://abp.tuananh.io.vn///', 'https://demo-123.scf.usercontent.goog'),
    ).toBe('https://abp.tuananh.io.vn');
  });

  it('tắt cloud khi truyền chuỗi rỗng hoặc off/none', () => {
    expect(resolveApiBaseUrl('', 'https://demo-123.scf.usercontent.goog')).toBe('');
    expect(resolveApiBaseUrl('off', 'https://demo-123.scf.usercontent.goog')).toBe('');
    expect(resolveApiBaseUrl('NONE', 'https://demo-123.scf.usercontent.goog')).toBe('');
  });

  it('"/" hoặc "same-origin" → trả về rỗng (URL tương đối)', () => {
    expect(resolveApiBaseUrl('/', 'https://ngotoc.tuananh.io.vn')).toBe('');
    expect(resolveApiBaseUrl('same-origin', 'https://ngotoc.tuananh.io.vn')).toBe('');
  });

  it('trùng origin hiện tại → trả về rỗng (same-origin)', () => {
    expect(resolveApiBaseUrl('https://abp.tuananh.io.vn', 'https://abp.tuananh.io.vn')).toBe('');
  });

  it('chặn trang HTTPS công khai gọi ngược http://127.0.0.1 / http://localhost', () => {
    expect(resolveApiBaseUrl('http://127.0.0.1:5000', 'https://ngotoc.tuananh.io.vn')).toBe('');
    expect(resolveApiBaseUrl('http://localhost:5000', 'https://demo.scf.usercontent.goog')).toBe('');
  });

  it('cho phép trang HTTP localhost dev gọi http://127.0.0.1:5000', () => {
    expect(resolveApiBaseUrl('http://127.0.0.1:5000', 'http://localhost:5173')).toBe('http://127.0.0.1:5000');
  });

  it('DEFAULT_API_BASE_URL là HTTPS VPS công khai', () => {
    expect(DEFAULT_API_BASE_URL).toBe('https://abp.tuananh.io.vn');
  });
});
