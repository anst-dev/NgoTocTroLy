/**
 * NavigationBar (màn < 600px) & NavigationRail (≥ 600px, mở rộng ≥ 1100px) — port của phần điều hướng NgoTocAppShell.kt.
 * App.tsx chọn nav theo useWindowSizeClass() (3 cấp cửa sổ Material 3).
 */
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { LayoutGrid, MessageCircle, Network, UserPlus } from 'lucide-react';
import type { AppTab } from '../../app/contracts';
import { useApp, useAppState } from '../../app/context';
import s from './bottomnav.module.css';

const TABS: readonly { tab: AppTab; label: string; Icon: typeof MessageCircle; testId: string }[] = [
  { tab: 'CHAT', label: 'Trợ lý AI', Icon: MessageCircle, testId: 'nav_tab_chat' },
  { tab: 'TREE', label: 'Sơ đồ cây', Icon: Network, testId: 'nav_tab_tree' },
  { tab: 'DIRECTORY', label: 'Chi họ', Icon: LayoutGrid, testId: 'nav_tab_directory' },
  { tab: 'CONTRIBUTE', label: 'Đóng góp', Icon: UserPlus, testId: 'nav_tab_contribute' },
];

const EXPANDED_QUERY = '(min-width: 1100px)';
const MEDIUM_QUERY = '(min-width: 600px)';

export type WindowSizeClass = 'compact' | 'medium' | 'expanded';

/** 3 cấp cửa sổ Material 3: compact <600 · medium 600–1099 · expanded ≥1100 (SSR/jsdom an toàn → compact). */
export function useWindowSizeClass(): WindowSizeClass {
  const compute = (): WindowSizeClass => {
    if (typeof matchMedia !== 'function') return 'compact';
    if (matchMedia(EXPANDED_QUERY).matches) return 'expanded';
    return matchMedia(MEDIUM_QUERY).matches ? 'medium' : 'compact';
  };
  const [sizeClass, setSizeClass] = useState<WindowSizeClass>(compute);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const queries = [matchMedia(EXPANDED_QUERY), matchMedia(MEDIUM_QUERY)];
    const onChange = (): void => setSizeClass(compute());
    for (const mql of queries) mql.addEventListener?.('change', onChange);
    return () => {
      for (const mql of queries) mql.removeEventListener?.('change', onChange);
    };
  }, []);
  return sizeClass;
}

export function AppNav({ rail, expanded = false }: { rail: boolean; expanded?: boolean }): ReactNode {
  const controller = useApp();
  const { tab } = useAppState();
  const navClass = rail ? (expanded ? `${s.rail} ${s.railExpanded}` : s.rail) : s.bar;
  return (
    <nav className={navClass} data-testid={rail ? 'main_navigation_rail' : 'main_navigation_bar'}>
      {TABS.map(({ tab: id, label, Icon, testId }) => {
        const selected = tab === id;
        const isExpandedItem = rail && expanded;
        return (
          <button
            key={id}
            type="button"
            className={`${rail ? s.railItem : s.item}${isExpandedItem ? ` ${s.railItemExpanded}` : ''}${selected ? ` ${s.selected}` : ''}`}
            data-testid={testId}
            aria-current={selected ? 'page' : undefined}
            onClick={() => controller.selectTab(id)}
          >
            <span className={`${s.iconWrap}${isExpandedItem ? ` ${s.iconWrapExpanded}` : ''}`}>
              <Icon size={isExpandedItem ? 26 : 24} strokeWidth={2} aria-hidden="true" />
            </span>
            <span className={`t-label-medium ${s.label}`}>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
