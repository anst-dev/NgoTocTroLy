/**
 * TopBar dùng chung 3 tab — port của SharedNgoTocTopBar (NgoTocAppShell.kt)
 * nhưng dùng hàng thương hiệu đặc biệt: nền gradient sơn đỏ, chữ --header-text.
 */
import type { ReactNode } from 'react';
import { CircleUserRound, Volume2, VolumeX } from 'lucide-react';
import type { AppTab } from '../../app/contracts';
import { useApp, useAppState, usePrefs } from '../../app/context';
import { AncestralHallIcon, IconButton } from '../prims';
import { useWindowSizeClass } from './BottomNav';
import s from './topbar.module.css';

const TITLE_BY_TAB: Record<AppTab, string> = {
  CHAT: 'Ngô Tộc AI',
  TREE: 'Sơ đồ Gia phả Họ Ngô',
  DIRECTORY: 'Tiện ích Chi họ Ngô',
  CONTRIBUTE: 'Đóng góp cho dòng họ',
};

export function TopBar(): ReactNode {
  const controller = useApp();
  const { tab, activeMember } = useAppState();
  const { ttsAutoRead } = usePrefs();
  const sizeClass = useWindowSizeClass();
  return (
    <header className={s.bar}>
      <span className={s.logo} aria-hidden="true">
        <AncestralHallIcon size={24} />
      </span>
      <div className={s.titles}>
        <h1 className={`${sizeClass === 'expanded' ? 't-headline-small' : 't-title-large'} ${s.title}`}>{TITLE_BY_TAB[tab]}</h1>
        <p className={`t-body-small ${s.subtitle}`}>
          {activeMember !== null ? `Xin chào, ${activeMember.fullName}` : 'Trợ lý Gia phả & Lịch sử Họ Ngô'}
        </p>
      </div>
      <button
        type="button"
        className={`${s.tts}${ttsAutoRead ? ` ${s.ttsOn}` : ''}`}
        data-testid="tts_toggle_button"
        aria-pressed={ttsAutoRead}
        onClick={() => controller.toggleTtsAutoRead()}
      >
        {ttsAutoRead ? (
          <Volume2 size={20} strokeWidth={2} aria-hidden="true" />
        ) : (
          <VolumeX size={20} strokeWidth={2} aria-hidden="true" />
        )}
        <span className="t-label-large">{ttsAutoRead ? 'Đọc' : 'Tắt'}</span>
      </button>
      <IconButton
        icon={<CircleUserRound size={26} strokeWidth={2} aria-hidden="true" />}
        label="Mở Hồ sơ thành viên và Quản trị"
        testId="profile_admin_button"
        style={{ color: 'var(--header-text)' }}
        onClick={() => controller.setProfileSheetVisible(true)}
      />
    </header>
  );
}
