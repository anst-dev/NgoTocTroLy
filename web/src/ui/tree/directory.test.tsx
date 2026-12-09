/**
 * Test Danh bạ Gia tộc (nằm trong màn Sơ đồ cây): validateDraft Link Facebook, nhóm A–Z đúng chữ cái
 * tiếng Việt, sắp theo tên gọi, trạng thái nút Gọi/Zalo/FB, thanh Gọi nhanh, chia sẻ danh bạ.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../platform/intents', () => ({
  dialPhone: vi.fn(),
  openZalo: vi.fn(),
  openFacebook: vi.fn(),
  shareToZaloOrChooser: vi.fn(),
}));

import { dialPhone, openFacebook, shareToZaloOrChooser } from '../../platform/intents';
import { emptyDraft, validateDraft } from '../../domain/contribution';
import type { Member } from '../../domain/types';
import { DirectoryView } from './DirectoryView';

const makeMember = (over: Partial<Member>): Member => ({
  id: 'm_x',
  fullName: 'Ngô X',
  aliases: [],
  generation: 1,
  isDeceased: false,
  avatarUrl: '',
  phone: '',
  zaloLink: '',
  location: '',
  occupation: '',
  mentorTags: [],
  isMentorAvailable: false,
  memorialInfo: null,
  ...over,
});

const ROSTER: Member[] = [
  makeMember({
    id: 'm_an',
    fullName: 'Ngô Văn An',
    aliases: ['Chú An'],
    generation: 3,
    phone: '0912345601',
    zaloLink: 'https://zalo.me/0912345601',
    location: 'TP. Vinh',
    occupation: 'Kỹ sư xây dựng',
  }),
  makeMember({
    id: 'm_hung',
    fullName: 'Ngô Văn Hùng',
    aliases: ['Bác Hùng'],
    generation: 3,
    location: 'TP. Vinh',
    occupation: 'Giáo viên',
  }),
  makeMember({
    id: 'm_phuc',
    fullName: 'Ngô Văn Phúc',
    aliases: ['Ông Phúc'],
    generation: 2,
    isDeceased: true,
    location: 'TP. Vinh',
    memorialInfo: { lunarDay: 15, lunarMonth: 7, isLeapMonth: false, graveLat: null, graveLng: null, biography: '' },
  }),
];

const renderOpen = (members: Member[], query = ''): ReturnType<typeof render> =>
  render(<DirectoryView members={members} query={query} open onMemberClicked={vi.fn()} />);

const groupIds = (): string[] => screen.getAllByTestId(/^directory_group_/).map((g) => g.getAttribute('data-testid') ?? '');

describe('validateDraft — Link Facebook', () => {
  it('link ngoài facebook.com/fb.com chỉ cảnh báo (không chặn); link đúng không cảnh báo', () => {
    const members: Member[] = [];
    const sai = validateDraft(
      { ...emptyDraft(), fullName: 'Ngô Kiểm Thử', generation: 5, facebookLink: 'ngoducminh' },
      members,
      'NEW_MEMBER',
    );
    expect(sai.warnings.some((w) => w.includes('facebook.com'))).toBe(true);
    expect(sai.errors.facebookLink).toBeUndefined();

    const dung = validateDraft(
      { ...emptyDraft(), fullName: 'Ngô Kiểm Thử', generation: 5, facebookLink: 'https://facebook.com/ngoducminh' },
      members,
      'NEW_MEMBER',
    );
    expect(dung.warnings.some((w) => w.includes('facebook.com'))).toBe(false);
  });
});

describe('DirectoryView — danh sách A–Z', () => {
  it('Nhóm theo tên gọi (A trước H trước P); người đã khuất có Badge ngày giỗ, không có nút liên lạc', () => {
    renderOpen(ROSTER);
    expect(groupIds()).toEqual(['directory_group_A', 'directory_group_H', 'directory_group_P']);
    expect(screen.getByText('A (1)')).toBeInTheDocument();
    expect(screen.getByText('Giỗ 15/7 ÂL')).toBeInTheDocument();
    expect(screen.queryByTestId('directory_call_m_phuc')).not.toBeInTheDocument();
    expect(screen.queryByTestId('directory_fb_m_phuc')).not.toBeInTheDocument();
  });

  it('Không SĐT → nút Gọi/Zalo vô hiệu; có SĐT → bật; chưa có link Facebook → FB vô hiệu, có link → mở trang cá nhân', () => {
    renderOpen([
      ...ROSTER,
      makeMember({ id: 'm_fb', fullName: 'Ngô Gia Bảo', facebookLink: 'https://www.facebook.com/giabao' }),
    ]);
    expect(screen.getByTestId('directory_call_m_hung')).toBeDisabled();
    expect(screen.getByTestId('directory_zalo_m_hung')).toBeDisabled();
    expect(screen.getByTestId('directory_call_m_an')).toBeEnabled();
    expect(screen.getByTestId('directory_zalo_m_an')).toBeEnabled();
    // Chưa có link (hoặc link không phải Facebook) → tắt, không mở trang tìm kiếm "đoán"
    expect(screen.getByTestId('directory_fb_m_hung')).toBeDisabled();
    expect(screen.getByTestId('directory_fb_m_an')).toBeDisabled();
    fireEvent.click(screen.getByTestId('directory_fb_m_fb'));
    expect(openFacebook).toHaveBeenCalledWith('https://www.facebook.com/giabao', 'Ngô Gia Bảo');
  });

  it('Nhóm đúng chữ cái tiếng Việt (Ă, Â, Đ tách riêng) và xếp trong nhóm theo TÊN GỌI', () => {
    renderOpen([
      makeMember({ id: 'm_duong', fullName: 'Ngô Văn Dương' }),
      makeMember({ id: 'm_bao', fullName: 'Ngô Quang Bảo' }),
      makeMember({ id: 'm_an', fullName: 'Ngô Văn An' }),
      makeMember({ id: 'm_duc', fullName: 'Ngô Văn Đức' }),
      makeMember({ id: 'm_bach', fullName: 'Ngô Văn Bách' }),
      makeMember({ id: 'm_an_mu', fullName: 'Ngô Văn Ân' }),
      makeMember({ id: 'm_at', fullName: 'Ngô Thị Ắt' }),
      makeMember({ id: 'm_zed', fullName: 'Ngô Văn Zed' }),
    ]);
    expect(groupIds()).toEqual([
      'directory_group_A',
      'directory_group_Ă',
      'directory_group_Â',
      'directory_group_B',
      'directory_group_D',
      'directory_group_Đ',
      'directory_group_#',
    ]);
    // Họ tên thì "Ngô Quang Bảo" đứng trước "Ngô Văn Bách", nhưng tên gọi thì Bách < Bảo
    const groupB = screen.getByTestId('directory_group_B');
    expect(within(groupB).getAllByTestId(/^directory_contact_/).map((c) => c.getAttribute('data-testid'))).toEqual([
      'directory_contact_m_bach',
      'directory_contact_m_bao',
    ]);
  });

  it('Dòng số liệu đếm người có SĐT / Facebook; truy vấn lọc theo nghề (không dấu); chạm tên mở hồ sơ; chia sẻ danh bạ', () => {
    const onMemberClicked = vi.fn();
    const { rerender } = render(
      <DirectoryView members={ROSTER} query="giao vien" open onMemberClicked={onMemberClicked} />,
    );
    expect(screen.getByTestId('directory_contact_m_hung')).toBeInTheDocument();
    expect(screen.queryByTestId('directory_contact_m_an')).not.toBeInTheDocument();

    rerender(<DirectoryView members={ROSTER} query="" open onMemberClicked={onMemberClicked} />);
    expect(screen.getByText('3 người • 1 SĐT • 0 Facebook')).toBeInTheDocument();

    fireEvent.click(screen.getByTestId('directory_contact_m_an'));
    expect(onMemberClicked).toHaveBeenCalledWith(expect.objectContaining({ id: 'm_an' }));

    fireEvent.click(screen.getByTestId('directory_share_btn'));
    expect(shareToZaloOrChooser).toHaveBeenCalledWith(
      expect.stringContaining('• Chú An (Ngô Văn An) (Đời 3) — 0912345601'),
      'Chia sẻ danh bạ họ Ngô',
    );
  });

  it('Trống hẳn → "Chưa có ai"; có người nhưng không ai khớp từ khóa → báo không khớp', () => {
    const { rerender } = renderOpen([]);
    expect(screen.getByText('Chưa có ai trong danh bạ.')).toBeInTheDocument();
    rerender(<DirectoryView members={ROSTER} query="xyz" open onMemberClicked={vi.fn()} />);
    expect(screen.getByText('Không có ai khớp với từ khóa tìm kiếm.')).toBeInTheDocument();
  });
});

describe('DirectoryView — thanh Gọi nhanh (điện thoại, thu gọn)', () => {
  it('Chỉ người còn sống, xếp theo tên gọi; nút điện thoại gọi thẳng; bấm ảnh mở hồ sơ; không có nút thu gọn khi không truyền', () => {
    const onMemberClicked = vi.fn();
    render(<DirectoryView members={ROSTER} query="" open={false} onMemberClicked={onMemberClicked} />);
    const chips = screen.getAllByTestId(/^directory_rail_m_/).map((c) => c.getAttribute('data-testid'));
    expect(chips).toEqual(['directory_rail_m_an', 'directory_rail_m_hung']);
    expect(screen.queryByTestId(/^directory_contact_/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('directory_toggle_btn')).not.toBeInTheDocument();

    expect(screen.queryByTestId('directory_rail_call_m_hung')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('directory_rail_call_m_an'));
    expect(dialPhone).toHaveBeenCalledWith('0912345601');

    fireEvent.click(screen.getByTestId('directory_rail_m_hung'));
    expect(onMemberClicked).toHaveBeenCalledWith(expect.objectContaining({ id: 'm_hung' }));
  });
});
