/**
 * Test tích hợp App: shell thật + controller thật (NoOp auth + cloud chưa cấu hình → tự fail-safe).
 * Kiểm chứng ghép hoàn chỉnh: TopBar, 3 tab, welcome message, hash routing #/chat | #/tree | #/clan.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import App from './App';
import { AppProvider } from './app/context';
import { createController } from './app/controller';
import { createCloudSync } from './data/cloudSync';
import { createNoOpAuth } from './data/firebaseAuth';
import { createLocalRepository } from './data/localRepository';
import { installBrowserMocks } from './test/browser';

/** Dựng ứng dụng đúng như main.tsx (không StrictMode, không Gemini cloud). */
function renderApp(): ReturnType<typeof render> {
  installBrowserMocks();
  const repo = createLocalRepository();
  const authRepo = createNoOpAuth(); // 3 tầng: Web → ABP → DB; không cấu hình backend → NoOp auth
  const cloud = createCloudSync(repo, { getUid: () => authRepo.auth.get().uid });
  const controller = createController({ repo, auth: authRepo, cloud });
  return render(
    <AppProvider controller={controller}>
      <App />
    </AppProvider>,
  );
}

describe('App (ghép hoàn chỉnh)', () => {
  it('Khởi động tab CHAT: TopBar "Ngô Tộc AI", 3 tab, welcome message trong ChatPaneContent', () => {
    renderApp();
    expect(screen.getByText('Ngô Tộc AI')).toBeInTheDocument();
    expect(screen.getByText('Xin chào, Ngô Đức Minh')).toBeInTheDocument();
    expect(screen.getByTestId('nav_tab_chat')).toBeInTheDocument();
    expect(screen.getByTestId('nav_tab_tree')).toBeInTheDocument();
    expect(screen.getByTestId('nav_tab_directory')).toBeInTheDocument();
    expect(screen.getByTestId('main_navigation_bar')).toBeInTheDocument();
    expect(screen.getByTestId('chat_message_list')).toHaveTextContent(/Kính chào bác và anh chị đến với Ngô Tộc AI/);
    expect(location.hash).toBe('#/chat');
  });

  it('Bấm tab "Sơ đồ cây" → hash đổi "#/tree" và TreeScreen hiện canvas', () => {
    renderApp();
    fireEvent.click(screen.getByTestId('nav_tab_tree'));
    expect(location.hash).toBe('#/tree');
    expect(screen.getByTestId('family_tree_canvas_viewport')).toBeInTheDocument();
    expect(screen.queryByTestId('chat_message_list')).toBeNull();
    expect(screen.getByText('Sơ đồ Gia phả Họ Ngô')).toBeInTheDocument();
  });

  it('Bấm tab "Chi họ" → hash "#/clan" và mục Ngày giỗ mở mặc định', () => {
    renderApp();
    fireEvent.click(screen.getByTestId('nav_tab_directory'));
    expect(location.hash).toBe('#/clan');
    expect(screen.getByTestId('directory_section_bar')).toBeInTheDocument();
    expect(screen.getByText('Lịch Giỗ Tổ Tiên (3)')).toBeInTheDocument();
    expect(screen.getByText('Tiện ích Chi họ Ngô')).toBeInTheDocument();
  });

  it('Mở ứng dụng với hash "#/clan" sẵn → vào đúng tab Chi họ', () => {
    window.location.hash = '#/clan';
    renderApp();
    expect(screen.getByTestId('directory_section_bar')).toBeInTheDocument();
    expect(screen.queryByTestId('chat_message_list')).toBeNull();
    expect(location.hash).toBe('#/clan');
  });
});
