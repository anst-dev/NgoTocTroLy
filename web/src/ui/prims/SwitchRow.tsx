import type { ReactNode } from 'react';
import s from './SwitchRow.module.css';

export interface SwitchRowProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  disabled?: boolean;
  testId?: string;
}

/** Hàng công tắc M3 — cả hàng là nút role="switch", công tắc vẽ đúng kích thước Material. */
export function SwitchRow({ checked, onChange, icon, title, subtitle, disabled, testId }: SwitchRowProps): ReactNode {
  return (
    <button type="button" role="switch" aria-checked={checked} className={s.row} onClick={() => onChange(!checked)} disabled={disabled} data-testid={testId}>
      {icon && <span className={s.icon}>{icon}</span>}
      <span className={s.texts}>
        <span className={`t-title-small ${s.title}`}>{title}</span>
        {subtitle && <span className={`t-body-small ${s.subtitle}`}>{subtitle}</span>}
      </span>
      <span className={`${s.track}${checked ? ` ${s.trackOn}` : ''}`} aria-hidden="true">
        <span className={s.knob} />
      </span>
    </button>
  );
}
