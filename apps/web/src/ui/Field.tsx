/**
 * Forma maydoni: label + boshqaruv elementi + xato/izoh. Bola elementga `id`, `aria-invalid`,
 * `aria-describedby` avtomatik beriladi (render-funksiya orqali), shuning uchun testlar
 * `getByLabelText` bilan ishlaydi (F.15.0.1).
 */
import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react';
import { Icon } from './icons';

export type FieldControlProps = {
  id: string;
  'aria-invalid': boolean | undefined;
  'aria-describedby': string | undefined;
  'aria-required'?: boolean;
};

export type FieldProps = {
  label: ReactNode;
  /** Tarjima qilingan xato matni. */
  error?: string | undefined;
  hint?: ReactNode;
  required?: boolean;
  /** Bitta boshqaruv elementi (`<Input/>`) yoki render-funksiya `(control) => …`. */
  children: ReactNode | ((control: FieldControlProps) => ReactNode);
};

export function Field({ label, error, hint, required, children }: FieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');
  const control: FieldControlProps = {
    id,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy || undefined,
    ...(required ? { 'aria-required': true } : {}),
  };
  return (
    <div className="ui-field">
      <label htmlFor={id}>{label}</label>
      {typeof children === 'function'
        ? children(control)
        : isValidElement(children)
          ? cloneElement(children as ReactElement<FieldControlProps>, control)
          : children}
      {hint && (
        <div id={hintId} className="ui-field-hint">
          {hint}
        </div>
      )}
      {error && (
        <div id={errorId} className="ui-field-error" role="alert">
          <Icon name="warning" className="ui-field-error-icon" />
          {error}
        </div>
      )}
    </div>
  );
}
