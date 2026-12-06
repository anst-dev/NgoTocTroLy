/**
 * Khung ứng dụng hoàn chỉnh — port của NgoTocAppShell.kt:
 * TopBar thương hiệu + NavigationBar/Rail (≥680px) + nội dung 3 tab + ProfileAdminSheet + Snackbar.
 * Web thêm: hash routing #/chat | #/tree | #/clan (deep-link + nút Back của trình duyệt).
 */
import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { AppTab } from './app/contracts';
import { useApp, useAppState } from './app/context';
import { useVisualViewport } from './platform/viewport';
import { Snackbar } from './ui/prims';
import { ChatPaneContent } from './ui/chat/ChatScreen';
import { TreeScreen } from './ui/tree/TreeScreen';
import { ClanScreen } from './ui/clan/ClanScreen';
import { ContributeScreen } from './ui/contribute/ContributeScreen';
import { AppNav, useWindowSizeClass } from './ui/shell/BottomNav';
import { ProfileSheet } from './ui/shell/ProfileSheet';
import { TopBar } from './ui/shell/TopBar';
import s from './app.module.css';

const HASH_BY_TAB: Record<AppTab, string> = { CHAT: '#/chat', TREE: '#/tree', DIRECTORY: '#/clan', CONTRIBUTE: '#/contribute' };
const TAB_BY_HASH: Record<string, AppTab> = { '#/chat': 'CHAT', '#/tree': 'TREE', '#/clan': 'DIRECTORY', '#/contribute': 'CONTRIBUTE' };

export default function App(): ReactNode {
  const controller = useApp();
  const { tab, notice } = useAppState();
  const sizeClass = useWindowSizeClass();
  useVisualViewport();

  // Hash → tab: khởi tạo đúng tab khi mở link sâu + lắng nghe nút Back của trình duyệt
  useEffect(() => {
    const apply = (): void => {
      const fromHash = TAB_BY_HASH[location.hash];
      if (fromHash !== undefined) controller.selectTab(fromHash);
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, [controller]);

  // Tab → hash: replaceState (không bắn hashchange), chỉ gán khi khác hiện tại
  useEffect(() => {
    const target = HASH_BY_TAB[tab];
    if (target !== undefined && location.hash !== target) history.replaceState(null, '', target);
  }, [tab]);

  return (
    <div className={s.app}>
      <TopBar />
      <div className={s.body}>
        {sizeClass !== 'compact' && <AppNav rail expanded={sizeClass === 'expanded'} />}
        <main className={sizeClass === 'expanded' ? `${s.main} ${s.mainExpanded}` : s.main}>
          {tab === 'CHAT' && <ChatPaneContent />}
          {tab === 'TREE' && <TreeScreen />}
          {tab === 'DIRECTORY' && <ClanScreen />}
          {tab === 'CONTRIBUTE' && <ContributeScreen />}
        </main>
      </div>
      {sizeClass === 'compact' && <AppNav rail={false} />}
      <div className={s.snackbarSlot}>
        <Snackbar message={notice} onDismiss={() => controller.clearNotice()} />
      </div>
      <ProfileSheet />
    </div>
  );
}
