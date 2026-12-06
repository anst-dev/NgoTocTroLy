/**
 * Test Shell (TopBar + NavigationBar + ProfileSheet): toggle TTS, chọn tab, mở sheet hồ sơ,
 * chữ lớn, chọn danh tính, quick tool, auth cục bộ, PWA hướng dẫn iOS.
 */
import { fireEvent, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// Giả lập thiết bị iOS chưa cài đặt (mock partial — các export khác giữ nguyên)
vi.mock('../../platform/pwa', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../platform/pwa')>()),
  useInstallPrompt: () => ({ canInstall: false, isInstalled: false, ios: true, install: vi.fn() }),
  isStandalone: () => false,
}));

import type { ReactNode } from 'react';
import App from '../../App';
import { AppNav } from './BottomNav';
import { ProfileSheet } from './ProfileSheet';
import { TopBar } from './TopBar';
import { renderShell } from './testUtils';

/** Cụm shell đúng như App.tsx ghép (màn hẹp → NavigationBar đáy). */
function Shell(): ReactNode {
  return (
    <>
      <TopBar />
      <AppNav rail={false} />
      <ProfileSheet />
    </>
  );
}

describe('Shell (TopBar + NavigationBar + ProfileSheet)', () => {
  it('TopBar: tiêu đề theo tab, subtitle xin chào, nút TTS pill toggle đổi prefs', () => {
    const { controller } = renderShell(<Shell />);
    expect(screen.getByText('Ngô Tộc AI')).toBeInTheDocument();
    expect(screen.getByText('Xin chào, Ngô Đức Minh')).toBeInTheDocument();
    const pill = screen.getByTestId('tts_toggle_button');
    expect(pill).toHaveTextContent('Tắt');
    fireEvent.click(pill);
    expect(controller.toggleTtsAutoRead).toHaveBeenCalledTimes(1);
    expect(controller.prefs.get().ttsAutoRead).toBe(true);
    expect(screen.getByTestId('tts_toggle_button')).toHaveTextContent('Đọc');
  });

  it('NavigationBar: đủ 3 tab; bấm "Sơ đồ cây" đổi state.tab sang TREE', () => {
    const { controller } = renderShell(<Shell />);
    expect(screen.getByTestId('main_navigation_bar')).toBeInTheDocument();
    expect(screen.getByTestId('nav_tab_chat')).toHaveTextContent('Trợ lý AI');
    expect(screen.getByTestId('nav_tab_tree')).toHaveTextContent('Sơ đồ cây');
    expect(screen.getByTestId('nav_tab_directory')).toHaveTextContent('Chi họ');
    fireEvent.click(screen.getByTestId('nav_tab_tree'));
    expect(controller.state.get().tab).toBe('TREE');
  });

  it('Mở Hồ sơ: Sheet có tiêu đề + 2 SwitchRow + đúng 5 hàng danh tính còn sống', () => {
    renderShell(<Shell />);
    fireEvent.click(screen.getByTestId('profile_admin_button'));
    expect(screen.getByText('Hồ sơ & Quản trị Chi họ')).toBeInTheDocument();
    expect(screen.getByTestId('toggle_large_text_row')).toHaveTextContent('Cỡ chữ lớn cho người lớn tuổi');
    expect(screen.getByTestId('toggle_admin_mode_row')).toHaveTextContent('Quyền Ban trị sự / Bô lão (Admin)');
    expect(screen.getByText('Danh tính thành viên đang tra cứu')).toBeInTheDocument();
    for (const id of ['m_bac_ca', 'm_chu_ba', 'm_co_ut', 'm_anh_minh', 'm_chi_huong']) {
      expect(screen.getByTestId(`select_member_${id}`)).toBeInTheDocument();
    }
    expect(screen.queryByTestId('select_member_m_chau_lan')).toBeNull();
  });

  it('Bấm hàng "Cỡ chữ lớn" → prefs.largeTextMode true', () => {
    const { controller } = renderShell(<Shell />);
    fireEvent.click(screen.getByTestId('profile_admin_button'));
    fireEvent.click(screen.getByTestId('toggle_large_text_row'));
    expect(controller.prefs.get().largeTextMode).toBe(true);
  });

  it('Chọn danh tính khác → selectActiveMember gọi với thành viên tương ứng', () => {
    const { controller } = renderShell(<Shell />);
    fireEvent.click(screen.getByTestId('profile_admin_button'));
    fireEvent.click(screen.getByTestId('select_member_m_bac_ca'));
    expect(controller.selectActiveMember).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'm_bac_ca', fullName: 'Ngô Văn Hùng' }),
    );
  });

  it('Quick tool "Xem Vòng tròn hỗ trợ chi họ": sheet đóng + askAiFromOtherTab đúng chuỗi', () => {
    const { controller } = renderShell(<Shell />);
    fireEvent.click(screen.getByTestId('profile_admin_button'));
    fireEvent.click(screen.getByTestId('sheet_view_support_btn'));
    expect(controller.askAiFromOtherTab).toHaveBeenCalledWith('Xem vòng tròn hỗ trợ');
    expect(controller.state.get().showProfileSheet).toBe(false);
    expect(screen.queryByTestId('profile_admin_sheet')).toBeNull();
  });

  it('Firebase chưa cấu hình → hiện nhãn "Chế độ cục bộ…" trong mục tài khoản', () => {
    renderShell(<Shell />, { showProfileSheet: true });
    expect(screen.getByTestId('auth_local_mode_text')).toHaveTextContent(
      'Chế độ cục bộ (chưa nạp cấu hình Firebase google-services.json). Dữ liệu vẫn hoạt động bình thường trên máy.',
    );
    expect(screen.queryByTestId('auth_google_btn')).toBeNull();
  });

  it('Mục PWA: iPhone chưa cài → hiện hướng dẫn "Thêm vào Màn hình chính"', () => {
    renderShell(<Shell />, { showProfileSheet: true });
    expect(screen.getByTestId('pwa_ios_hint')).toHaveTextContent(
      "Trên iPhone: nhấn Chia sẻ → 'Thêm vào Màn hình chính' để cài.",
    );
    expect(screen.queryByTestId('pwa_install_button')).toBeNull();
  });

  it('Expanded (matchMedia ≥1100px): rail mở rộng hiện nhãn 3 tab và không có NavigationBar đáy', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('1100px') || query.includes('600px'),
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    }));
    try {
      renderShell(<App />);
      expect(screen.queryByTestId('main_navigation_bar')).toBeNull();
      expect(screen.getByTestId('main_navigation_rail')).toBeInTheDocument();
      expect(screen.getByTestId('nav_tab_chat')).toHaveTextContent('Trợ lý AI');
      expect(screen.getByTestId('nav_tab_tree')).toHaveTextContent('Sơ đồ cây');
      expect(screen.getByTestId('nav_tab_directory')).toHaveTextContent('Chi họ');
    } finally {
      // Trả matchMedia gốc để các test khác (compact qua installBrowserMocks) không bị nhiễm
      vi.unstubAllGlobals();
    }
  });
});
