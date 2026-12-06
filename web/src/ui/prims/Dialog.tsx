import { useRef } from 'react';
import type { ReactNode } from 'react';
import { Button } from './Button';
import { useModalA11y } from './useModalA11y';
import s from './Dialog.module.css';

export interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  confirmText?: string;
  onConfirm?: () => void;
  confirmDisabled?: boolean;
  dismissText?: string;
  testId?: string;
}

/** AlertDialog M3 — bấm lớp phủ hoặc Escape để đóng, xác nhận qua nút phải. */
export function Dialog({
  open,
  onClose,
  title,
  children,
  confirmText = 'Xác nhận',
  onConfirm,
  confirmDisabled,
  dismissText = 'Hủy',
  testId,
}: DialogProps): ReactNode {
  const cardRef = useRef<HTMLDivElement>(null);
  useModalA11y(open, onClose, cardRef);
  if (!open) return null;
  return (
    <div className={s.overlay} data-testid={testId}>
      <button type="button" className={s.scrim} aria-label="Đóng" tabIndex={-1} onClick={onClose} />
      <div className={s.card} role="dialog" aria-modal="true" aria-label={title} ref={cardRef} tabIndex={-1}>
        <h2 className={`t-headline-small ${s.title}`}>{title}</h2>
        <div className={s.content}>{children}</div>
        <div className={s.actions}>
          <Button variant="text" onClick={onClose}>
            {dismissText}
          </Button>
          <Button onClick={() => onConfirm?.()} disabled={confirmDisabled}>
            {confirmText}
          </Button>
        </div>
      </div>
    </div>
  );
}
