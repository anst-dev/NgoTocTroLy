import type { CSSProperties, ReactNode } from 'react';
import s from './Card.module.css';

export interface CardProps {
  children: ReactNode;
  tone?: 'default' | 'primary' | 'secondary' | 'tertiary';
  onClick?: () => void;
  testId?: string;
  style?: CSSProperties;
}

/** Thẻ nền giấy — có onClick thì cả thẻ là nút bấm được. */
export function Card({ children, tone = 'default', onClick, testId, style }: CardProps): ReactNode {
  const cls = `${s.card}${tone !== 'default' ? ` ${s[tone]}` : ''}${onClick ? ` ${s.clickable}` : ''}`;
  if (onClick) {
    return (
      <button type="button" className={cls} onClick={onClick} data-testid={testId} style={style}>
        {children}
      </button>
    );
  }
  return (
    <div className={cls} data-testid={testId} style={style}>
      {children}
    </div>
  );
}
