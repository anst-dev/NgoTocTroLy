import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from './IconButton';
import s from './Snackbar.module.css';

export interface SnackbarProps {
  message: string | null;
  onDismiss: () => void;
}

/** Thông báo ngắn nổi đáy — tự ẩn sau 4s, bấm vào hoặc nút đóng để tắt ngay. */
export function Snackbar({ message, onDismiss }: SnackbarProps): ReactNode {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  useEffect(() => {
    if (!message) return;
    const t = window.setTimeout(() => dismissRef.current(), 4000);
    return () => window.clearTimeout(t);
  }, [message]);
  if (!message) return null;
  return (
    <div role="status" aria-live="polite" className={`t-body-medium ${s.snackbar}`} onClick={onDismiss}>
      <span className={s.msg}>{message}</span>
      <IconButton
        icon={<X size={18} strokeWidth={2} aria-hidden />}
        label="Đóng thông báo"
        onClick={onDismiss}
        style={{ color: 'var(--inverse-on-surface)' }}
      />
    </div>
  );
}
