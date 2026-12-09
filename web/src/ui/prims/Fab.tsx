import type { CSSProperties, ReactNode } from 'react';
import s from './Fab.module.css';

export interface FabProps {
  onClick: () => void;
  icon: ReactNode;
  /** Có label → ExtendedFAB. */
  label?: string;
  /** Nhãn accessibility khi FAB chỉ có icon (không truyền thì dùng label). */
  ariaLabel?: string;
  testId?: string;
  style?: CSSProperties;
}

/** Nút nổi M3 — tự xếp trong layout, KHÔNG position fixed. */
export function Fab({ onClick, icon, label, ariaLabel, testId, style }: FabProps): ReactNode {
  return (
    <button
      type="button"
      aria-label={ariaLabel ?? label}
      className={`t-label-large ${s.fab}${label ? ` ${s.extended}` : ''}`}
      onClick={onClick}
      data-testid={testId}
      style={style}
    >
      <span className={s.icon}>{icon}</span>
      {label}
    </button>
  );
}
