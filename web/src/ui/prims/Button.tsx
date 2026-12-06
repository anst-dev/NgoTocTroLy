import type { CSSProperties, ReactNode } from 'react';
import s from './Button.module.css';

export interface ButtonProps {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: 'filled' | 'outlined' | 'text';
  tone?: 'primary' | 'secondary' | 'tertiary' | 'error';
  icon?: ReactNode;
  block?: boolean;
  type?: 'button' | 'submit';
  testId?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

const cap = (tone: string) => tone[0].toUpperCase() + tone.slice(1);

/** Nút M3 — variant filled/outlined/text nhân với 4 tông màu thương hiệu. */
export function Button({
  children,
  onClick,
  disabled,
  variant = 'filled',
  tone = 'primary',
  icon,
  block,
  type = 'button',
  testId,
  style,
  ariaLabel,
}: ButtonProps): ReactNode {
  return (
    <button
      type={type}
      className={`t-label-large ${s.btn} ${s[`${variant}${cap(tone)}`]}${block ? ` ${s.block}` : ''}`}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      style={style}
      aria-label={ariaLabel}
    >
      {icon}
      {children}
    </button>
  );
}
