import type { CSSProperties, ReactNode } from 'react';
import s from './IconButton.module.css';

export interface IconButtonProps {
  icon: ReactNode;
  /** Bắt buộc — nhãn accessibility (contentDescription của Android). */
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  testId?: string;
  style?: CSSProperties;
}

/** Nút icon tròn 48×48 — aria-label là bắt buộc. */
export function IconButton({ icon, label, onClick, disabled, selected, testId, style }: IconButtonProps): ReactNode {
  return (
    <button
      type="button"
      aria-label={label}
      className={`${s.btn}${selected ? ` ${s.selected}` : ''}`}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      style={style}
    >
      {icon}
    </button>
  );
}
