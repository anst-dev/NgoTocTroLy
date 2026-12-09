import type { CSSProperties, ReactNode } from 'react';
import s from './Chips.module.css';

export interface ChipProps {
  children: ReactNode;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  testId?: string;
  style?: CSSProperties;
}

/** Chip hỗ trợ M3 — nền variant nhạt, viền outline pha. */
export function AssistChip({ children, icon, onClick, disabled, testId, style }: ChipProps): ReactNode {
  return (
    <button type="button" className={`t-label-large ${s.chip} ${s.assist}`} onClick={onClick} disabled={disabled} data-testid={testId} style={style}>
      {icon && <span className={s.icon}>{icon}</span>}
      {children}
    </button>
  );
}

/** Chip lọc M3 — chọn rồi đổi sang primary-container + viền primary. */
export function FilterChip({ children, icon, onClick, disabled, selected, testId, style }: ChipProps): ReactNode {
  return (
    <button
      type="button"
      className={`t-label-large ${s.chip} ${s.filter}${selected ? ` ${s.filterSelected}` : ''}`}
      aria-pressed={selected}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      style={style}
    >
      {icon && <span className={s.icon}>{icon}</span>}
      {children}
    </button>
  );
}
