/**
 * Test màn "Chi họ" (ClanDirectoryScreen): 5 chips, lịch giỗ mặc định, dialog tạo tuyến Tết,
 * lọc Mentor theo lĩnh vực, Vòng tròn hỗ trợ theo quyền, lọc kho tri thức theo chuyên mục.
 */
import { act, fireEvent, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { UpcomingMemorial } from '../../domain/types';
import { initialMembers } from '../../domain/seed';
import { ClanScreen } from './ClanScreen';
import { renderShell } from '../shell/testUtils';

/** 3 ngày giỗ mẫu của 3 thành viên đã khuất trong seed (đúng dữ liệu useAppState đưa xuống). */
const UPCOMING: UpcomingMemorial[] = initialMembers()
  .filter((m) => m.isDeceased && m.memorialInfo !== null)
  .map((member, i) => ({
    member,
    relationLabel: 'Người thân trong họ',
    lunarDateText: `${10 + i}/3 Âm lịch`,
    solarDateText: `0${6 + i}/04/2026`,
    daysRemaining: 5 + i * 10,
  }));

describe('Chi họ (ClanScreen)', () => {
  it('Đủ 5 chips; mặc định mở mục Ngày giỗ với "Lịch Giỗ Tổ Tiên"', () => {
    renderShell(<ClanScreen />, { isAdminOrElder: true, upcomingMemorials: UPCOMING });
    expect(screen.getByTestId('directory_section_bar')).toBeInTheDocument();
    expect(screen.getByTestId('directory_tab_memorials')).toHaveTextContent('Ngày giỗ');
    expect(screen.getByTestId('directory_tab_tet')).toHaveTextContent('Chúc Tết');
    expect(screen.getByTestId('directory_tab_mentors')).toHaveTextContent('Mentor');
    expect(screen.getByTestId('directory_tab_support')).toHaveTextContent('Hỗ trợ');
    expect(screen.getByTestId('directory_tab_history')).toHaveTextContent('Lịch sử');
    expect(screen.getByText('Lịch Giỗ Tổ Tiên (3)')).toBeInTheDocument();
    expect(screen.getByText('Tự động quy đổi ngày Âm lịch sang Dương lịch gần nhất kèm chỉ đường Google Maps.')).toBeInTheDocument();
    const list = screen.getByTestId('memorial_card_list');
    expect(within(list).getByText('Ngô Văn Phúc')).toBeInTheDocument();
    expect(within(list).getByText('Nguyễn Thị Hoa')).toBeInTheDocument();
  });

  it('Chúc Tết: nút "Lập tuyến chúc Tết" mở dialog; lưu → createTetScheduleDirectly đúng tham số', () => {
    const { controller } = renderShell(<ClanScreen />, { isAdminOrElder: true });
    fireEvent.click(screen.getByTestId('directory_tab_tet'));
    expect(screen.getByText('Tuyến Chúc Tết (2)')).toBeInTheDocument();
    expect(screen.getByTestId('tet_rsvp_card_tet_mung1')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('hub_add_tet_button'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Lập tuyến lịch chúc Tết mới');
    const save = screen.getByRole('button', { name: 'Lưu tuyến Tết' });
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByTestId('tet_dialog_title'), { target: { value: 'Tuyến chúc Tết chiều Mùng 3' } });
    expect(save).toBeEnabled();
    fireEvent.click(save);
    expect(controller.createTetScheduleDirectly).toHaveBeenCalledWith(
      'Tuyến chúc Tết chiều Mùng 3',
      '08:30 • Sáng Mùng 2 Tết (07/02/2027)',
      'Từ đường Chi họ Ngô, Nhà Bác Cả, Nhà Chú Ba',
      'Ngô Đức Minh',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Mentor: chip "Y tế" lọc chỉ còn Ngô Thị Mai', () => {
    renderShell(<ClanScreen />);
    fireEvent.click(screen.getByTestId('directory_tab_mentors'));
    expect(screen.getByText('Mạng lưới Mentor Chi họ')).toBeInTheDocument();
    const card = screen.getByTestId('mentor_list_card');
    expect(within(card).getByText('Ngô Văn Hùng (Đời 3)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Y tế' }));
    const filtered = screen.getByTestId('mentor_list_card');
    expect(within(filtered).getByText('Ngô Thị Mai (Đời 3)')).toBeInTheDocument();
    expect(within(filtered).queryByText('Ngô Văn Hùng (Đời 3)')).toBeNull();
    expect(within(filtered).getAllByTestId('mentor_call_m_co_ut')).toHaveLength(1);
  });

  it('Hỗ trợ: admin thấy cả mục CORE_ELDERS_ONLY; thành viên thường chỉ thấy ALL_CLAN; dialog đăng yêu cầu', () => {
    const { controller } = renderShell(<ClanScreen />, { isAdminOrElder: true });
    fireEvent.click(screen.getByTestId('directory_tab_support'));
    expect(screen.getByText('Vòng tròn Hỗ trợ (2)')).toBeInTheDocument();
    expect(screen.getByText('Đang hiển thị đầy đủ cả Toàn chi họ và mục riêng Chỉ Bô lão / Ban trị sự.')).toBeInTheDocument();
    const list = screen.getByTestId('support_card_list');
    expect(within(list).getByText('Dự trù kinh phí tu sửa mái ngói Từ đường chi họ')).toBeInTheDocument();
    expect(screen.getByTestId('support_toggle_status_sup_2')).toBeInTheDocument();

    // Tắt quyền Admin → chỉ còn yêu cầu phạm vi Toàn chi họ
    act(() => controller.state.set({ isAdminOrElder: false }));
    expect(screen.getByText('Vòng tròn Hỗ trợ (1)')).toBeInTheDocument();
    expect(screen.queryByTestId('support_toggle_status_sup_2')).toBeNull();
    act(() => controller.state.set({ isAdminOrElder: true }));

    fireEvent.click(screen.getByTestId('hub_add_support_button'));
    expect(screen.getByRole('dialog')).toHaveTextContent('Tạo yêu cầu Vòng tròn hỗ trợ');
    expect(screen.getByTestId('support_visibility_CORE_ELDERS_ONLY')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('support_dialog_title'), { target: { value: 'Cần mentor ôn phỏng vấn thực tập' } });
    fireEvent.click(screen.getByTestId('support_visibility_CORE_ELDERS_ONLY'));
    fireEvent.click(screen.getByRole('button', { name: 'Đăng yêu cầu' }));
    expect(controller.createSupportRequestDirectly).toHaveBeenCalledWith(
      'Cần mentor ôn phỏng vấn thực tập',
      '',
      'CORE_ELDERS_ONLY',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Lịch sử: 5 bài Tầng 1; chip "Danh nhân" lọc còn đúng 1 bài kèm ghi nguồn bắt buộc', () => {
    const { controller } = renderShell(<ClanScreen />);
    fireEvent.click(screen.getByTestId('directory_tab_history'));
    expect(screen.getByText('Kho Tri thức Họ Ngô (ngotoc.vn)')).toBeInTheDocument();
    expect(screen.getByTestId('history_story_card_k_lich_su_ngo_quyen')).toBeInTheDocument();
    expect(screen.getByTestId('history_story_card_k_thong_bao_le_gio')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Danh nhân' }));
    expect(screen.getByTestId('history_story_card_k_danh_nhan_ngo_si_lien')).toBeInTheDocument();
    expect(screen.queryByTestId('history_story_card_k_lich_su_ngo_quyen')).toBeNull();
    const attributions = screen.getAllByTestId('ngotoc_attribution_text');
    expect(attributions).toHaveLength(1);
    expect(attributions[0]).toHaveTextContent('Nguồn: Hội đồng Họ Ngô Việt Nam (ngotoc.vn)');

    // Nghe kể chuyện → toggleSpeakMessage với khóa hub_history_<id>
    fireEvent.click(screen.getByTestId('history_play_audio_hub_history_k_danh_nhan_ngo_si_lien'));
    expect(controller.toggleSpeakMessage).toHaveBeenCalledWith(
      'hub_history_k_danh_nhan_ngo_si_lien',
      expect.stringContaining('Danh nhân sử học Ngô Sĩ Liên'),
    );
  });

  it('Expanded (matchMedia ≥1100px): khu Ngày giỗ render dạng lưới (className chứa "grid")', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('min-width'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
    try {
      renderShell(<ClanScreen />, { isAdminOrElder: true, upcomingMemorials: UPCOMING });
      const list = screen.getByTestId('memorial_card_list');
      expect(list.className).toContain('grid');
      expect(within(list).getByText('Ngô Văn Phúc')).toBeInTheDocument();
    } finally {
      // Trả matchMedia gốc để không nhiễm sang test khác
      vi.unstubAllGlobals();
    }
  });
});
