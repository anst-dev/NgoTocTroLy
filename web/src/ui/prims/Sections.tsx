import type { ReactNode } from 'react';
import s from './Sections.module.css';

export interface SectionHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}

export interface EmptyStateProps {
  children: ReactNode;
  icon?: ReactNode;
}

export interface InfoRowProps {
  icon: ReactNode;
  children: ReactNode;
}

/** Tiêu đề mục — action căn phải cùng hàng. */
export function SectionHeader({ title, subtitle, action }: SectionHeaderProps): ReactNode {
  return (
    <div className={s.header}>
      <div className={s.headerTexts}>
        <h2 className={`t-headline-small ${s.title}`}>{title}</h2>
        {subtitle && <p className={`t-body-medium ${s.subtitle}`}>{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

/** Khối trạng thái rỗng nền variant nhạt. */
export function EmptyState({ children, icon }: EmptyStateProps): ReactNode {
  return (
    <div className={`t-body-large ${s.empty}`}>
      {icon && <span className={s.emptyIcon}>{icon}</span>}
      {children}
    </div>
  );
}

/** Hàng thông tin nhỏ — dòng đầu chữ thẳng hàng với icon. */
export function InfoRow({ icon, children }: InfoRowProps): ReactNode {
  return (
    <div className={s.info}>
      <span className={s.infoIcon}>{icon}</span>
      <span className={s.infoText}>{children}</span>
    </div>
  );
}
