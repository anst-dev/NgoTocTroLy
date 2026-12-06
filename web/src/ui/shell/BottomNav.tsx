/**
 * NavigationBar (màn < 680px) & NavigationRail (≥ 680px) — port của phần điều hướng NgoTocAppShell.kt.
 * App.tsx chọn Rail hay Bottom qua useIsWide() (matchMedia 680px).
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { LayoutGrid, MessageCircle, Network } from 'lucide-react';
import type { AppTab } from '../../app/contracts';
import { useApp, useAppState } from '../../app/context';
import s from './bottomnav.module.css';

const TABS: readonly { tab: AppTab; label: string; Icon: typeof MessageCircle; testId: string }[] = [
  { tab: 'CHAT', label: 'Trợ lý AI', Icon: MessageCircle, testId: 'nav_tab_chat' },
  { tab: 'TREE', label: 'Sơ đồ cây', Icon: Network, testId: 'nav_tab_tree' },
  { tab: 'DIRECTORY', label: 'Chi họ', Icon: LayoutGrid, testId: 'nav_tab_directory' },
];

/** Đúng breakpoint 680dp của Android — true nghĩa là dùng NavigationRail. */
export function useIsWide(): boolean {
  const [isWide, setIsWide] = useState(
    () => typeof matchMedia === 'function' && matchMedia('(min-width: 680px)').matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mql = matchMedia('(min-width: 680px)');
    const onChange = (): void => setIsWide(mql.matches);
    mql.addEventListener?.('change', onChange);
    return () => mql.removeEventListener?.('change', onChange);
  }, []);
  return isWide;
}

export function AppNav({ rail }: { rail: boolean }): ReactNode {
  const controller = useApp();
  const { tab } = useAppState();
  return (
    <nav className={rail ? s.rail : s.bar} data-testid={rail ? 'main_navigation_rail' : 'main_navigation_bar'}>
      {TABS.map(({ tab: id, label, Icon, testId }) => {
        const selected = tab === id;
        return (
          <button
            key={id}
            type="button"
            className={`${rail ? s.railItem : s.item}${selected ? ` ${s.selected}` : ''}`}
            data-testid={testId}
            aria-current={selected ? 'page' : undefined}
            onClick={() => controller.selectTab(id)}
          >
            <span className={s.iconWrap}>
              <Icon size={24} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className={`t-label-medium ${s.label}`}>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
