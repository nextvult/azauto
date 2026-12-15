import type { ButtonHTMLAttributes, MouseEvent, Ref } from 'react';
import { Spinner } from './Spinner';

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** F.10.1: so'rov ketayotganda tugma band — `disabled` + `aria-busy`, `onClick` e'tiborsiz. */
  loading?: boolean;
  variant?: ButtonVariant;
  ref?: Ref<HTMLButtonElement>;
};

export function Button({
  loading = false,
  variant = 'secondary',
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
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      onClick={handleClick}
    >
      {loading && <Spinner size="sm" decorative />}
      {children}
    </button>
  );
}
