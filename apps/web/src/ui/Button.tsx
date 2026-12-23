import type { ButtonHTMLAttributes, MouseEvent, Ref } from 'react';
import { Spinner } from './Spinner';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'danger'
  | 'ghost'
  /** Menyu/qatordagi «O'chirish»: shaffof, qizil matn (dizayn tizimi §4.1). */
  | 'danger-ghost'
  /** ESKI: `secondary` ko'rinishida chiziladi (B3 da `secondary` ga almashtiriladi). */
  | 'soft'
  /** ESKI: `danger-ghost` ko'rinishida chiziladi (B3 da `danger-ghost` ga almashtiriladi). */
  | 'danger-soft';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** F.10.1: so'rov ketayotganda tugma band — `disabled` + `aria-busy`, `onClick` e'tiborsiz. */
  loading?: boolean;
  variant?: ButtonVariant;
  /** O'lcham: `sm` 28 px (maket .btn-sm), `lg` 40 px (.btn-lg); telefonda ≥ 44 px (F.14.4). */
  size?: 'sm' | 'lg';
  ref?: Ref<HTMLButtonElement>;
};

export function Button({
  loading = false,
  variant = 'secondary',
  size,
  type = 'button',
  disabled,
  onClick,
  children,
  className,
  ...rest
}: ButtonProps) {
  const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      e.preventDefault();
      return;
    }
    onClick?.(e);
  };
  return (
    <button
      {...rest}
      type={type}
      className={className ? `ui-button ${className}` : 'ui-button'}
      data-variant={variant}
      data-size={size}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={handleClick}
    >
      {loading && <Spinner size="sm" decorative />}
      {children}
    </button>
  );
}
