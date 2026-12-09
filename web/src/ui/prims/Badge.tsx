import type { CSSProperties, ReactNode } from 'react';
import s from './Badge.module.css';

export interface BadgeProps {
  children: ReactNode;
  tone?: 'primary' | 'secondary' | 'tertiary' | 'neutral' | 'error';
  style?: CSSProperties;
}

/** Nhãn dán nhỏ bo 8px theo tone màu container. */
export function Badge({ children, tone = 'secondary', style }: BadgeProps): ReactNode {
  return (
    <span className={`t-label-medium ${s.badge} ${s[tone]}`} style={style}>
      {children}
    </span>
  );
}
