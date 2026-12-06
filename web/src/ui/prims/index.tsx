import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import type { Member } from '../../domain/types';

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

export interface CardProps {
  children: ReactNode;
  tone?: 'default' | 'primary' | 'secondary' | 'tertiary';
  onClick?: () => void;
  testId?: string;
  style?: CSSProperties;
}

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

export interface ChipProps {
  children: ReactNode;
  icon?: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
  testId?: string;
  style?: CSSProperties;
}

export interface SwitchRowProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  disabled?: boolean;
  testId?: string;
}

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

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  title?: ReactNode;
  testId?: string;
}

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

export interface FabProps {
  onClick: () => void;
  icon: ReactNode;
  /** Có label → ExtendedFAB. */
  label?: string;
  testId?: string;
  style?: CSSProperties;
}

export interface AvatarProps {
  member: Pick<Member, 'fullName' | 'isDeceased' | 'avatarUrl'>;
  size?: number;
}

export interface BadgeProps {
  children: ReactNode;
  tone?: 'primary' | 'secondary' | 'tertiary' | 'neutral' | 'error';
  style?: CSSProperties;
}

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

const todo = (name: string) => new Error(`Chưa triển khai: ${name}`);

export function Button(_props: ButtonProps): ReactNode {
  throw todo('Button');
}

export function Card(_props: CardProps): ReactNode {
  throw todo('Card');
}

export function IconButton(_props: IconButtonProps): ReactNode {
  throw todo('IconButton');
}

export function AssistChip(_props: ChipProps): ReactNode {
  throw todo('AssistChip');
}

export function FilterChip(_props: ChipProps): ReactNode {
  throw todo('FilterChip');
}

export function SwitchRow(_props: SwitchRowProps): ReactNode {
  throw todo('SwitchRow');
}

export function TextField(_props: TextFieldProps): ReactNode {
  throw todo('TextField');
}

export function Sheet(_props: SheetProps): ReactNode {
  throw todo('Sheet');
}

export function Dialog(_props: DialogProps): ReactNode {
  throw todo('Dialog');
}

export function Segmented<T extends string>(_props: SegmentedProps<T>): ReactNode {
  throw todo('Segmented');
}

export function Fab(_props: FabProps): ReactNode {
  throw todo('Fab');
}

export function Snackbar(_props: { message: string | null; onDismiss: () => void }): ReactNode {
  throw todo('Snackbar');
}

export function MemberAvatar(_props: AvatarProps): ReactNode {
  throw todo('MemberAvatar');
}

export function Badge(_props: BadgeProps): ReactNode {
  throw todo('Badge');
}

export function SectionHeader(_props: SectionHeaderProps): ReactNode {
  throw todo('SectionHeader');
}

export function EmptyState(_props: EmptyStateProps): ReactNode {
  throw todo('EmptyState');
}

export function InfoRow(_props: InfoRowProps): ReactNode {
  throw todo('InfoRow');
}
