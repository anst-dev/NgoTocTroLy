import { useEffect, useId, useRef } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import s from './TextField.module.css';

export interface TextFieldProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  multiline?: boolean;
  rows?: number;
  maxRows?: number;
  inputMode?: 'text' | 'numeric' | 'tel' | 'email' | 'decimal';
  type?: 'text' | 'password' | 'email' | 'tel';
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  disabled?: boolean;
  autoFocus?: boolean;
  error?: string;
  testId?: string;
  style?: CSSProperties;
  maxLength?: number;
  name?: string;
  autoComplete?: string;
  onKeyDown?: (event: KeyboardEvent<HTMLElement>) => void;
}

/** OutlinedTextField M3 — label nổi đục lổ viền khi focus hoặc đã có giá trị. */
export function TextField({
  value,
  onChange,
  label,
  placeholder,
  multiline,
  rows = 3,
  maxRows = 8,
  inputMode,
  type = 'text',
  leadingIcon,
  trailingIcon,
  disabled,
  autoFocus,
  error,
  testId,
  style,
  maxLength,
  name,
  autoComplete,
  onKeyDown,
}: TextFieldProps): ReactNode {
  const id = useId();
  const errId = useId();
  const areaRef = useRef<HTMLTextAreaElement | null>(null);

  // Textarea tự cao theo nội dung, chặn ở maxRows.
  useEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const line = Number.parseFloat(getComputedStyle(el).lineHeight) || 22;
    el.style.height = `${Math.min(el.scrollHeight, line * maxRows)}px`;
  });

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    // Single-line: chặn submit mặc định của Enter (người gọi vẫn nhận onKeyDown).
    if (e.key === 'Enter' && !multiline) e.preventDefault();
    onKeyDown?.(e);
  };

  const ariaProps = {
    'aria-label': label ?? placeholder,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? errId : undefined,
    'data-testid': testId,
    id,
    placeholder,
    disabled,
    autoFocus,
    maxLength,
    name,
    autoComplete,
    className: `t-body-large ${s.input}`,
    onKeyDown: handleKeyDown,
  };

  const boxCls = `${s.box}${label ? ` ${s.hasLabel}` : ''}${leadingIcon ? ` ${s.hasLeading}` : ''}${trailingIcon ? ` ${s.hasTrailing}` : ''}${error ? ` ${s.boxError}` : ''}`;

  return (
    <div className={`${s.field}${disabled ? ` ${s.fieldDisabled}` : ''}`} style={style}>
      <div className={boxCls}>
        {leadingIcon && <span className={`${s.adornment} ${s.leading}`}>{leadingIcon}</span>}
        {multiline ? (
          <textarea {...ariaProps} ref={areaRef} rows={rows} value={value} onChange={(e) => onChange(e.currentTarget.value)} />
        ) : (
          <input {...ariaProps} type={type} inputMode={inputMode} value={value} onChange={(e) => onChange(e.currentTarget.value)} />
        )}
        {trailingIcon && <span className={`${s.adornment} ${s.trailing}`}>{trailingIcon}</span>}
        {label && (
          <label htmlFor={id} className={`t-body-medium ${s.label}${value ? ` ${s.labelFloated}` : ''}`}>
            {label}
          </label>
        )}
      </div>
      {error && (
        <p id={errId} className={`t-body-small ${s.errorText}`}>
          {error}
        </p>
      )}
    </div>
  );
}
