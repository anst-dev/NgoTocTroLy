import type { CSSProperties, ReactNode } from 'react';
import s from './Segmented.module.css';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export interface SegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  testId?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

/** Hàng nút phân đoạn M3 — role radiogroup, mỗi lựa chọn là radio. */
export function Segmented<T extends string>({ value, onChange, options, testId, style, ariaLabel }: SegmentedProps<T>): ReactNode {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className={s.group} data-testid={testId} style={style}>
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            type="button"
            key={opt.value}
            role="radio"
            aria-checked={selected}
            className={`t-label-large ${s.option}${selected ? ` ${s.optionSelected}` : ''}`}
            onClick={() => onChange(opt.value)}
          >
            {opt.icon && <span className={s.icon}>{opt.icon}</span>}
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
