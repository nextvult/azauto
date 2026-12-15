/** Oddiy forma elementlari (F.1.2): stil tokenlar orqali, `ref` React 19 prop'i bilan (RHF `register` ishlaydi). */
import type { InputHTMLAttributes, Ref, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> };
export function Input({ className, ...rest }: InputProps) {
  return <input {...rest} className={className ? `ui-input ${className}` : 'ui-input'} />;
}

export type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & {
  ref?: Ref<HTMLTextAreaElement>;
};
export function Textarea({ className, ...rest }: TextareaProps) {
  return <textarea {...rest} className={className ? `ui-input ${className}` : 'ui-input'} />;
}

export type SelectOption = { value: string; label: string; disabled?: boolean };
export type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  ref?: Ref<HTMLSelectElement>;
  /** Berilsa `<option>` lar shundan; aks holda `children`. */
  options?: readonly SelectOption[];
  /** Bo'sh tanlov matni (tarjima qilingan). */
  placeholder?: string;
};
export function Select({ className, options, placeholder, children, ...rest }: SelectProps) {
  return (
    <select {...rest} className={className ? `ui-input ${className}` : 'ui-input'}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {options
        ? options.map((o) => (
            <option key={o.value} value={o.value} disabled={o.disabled}>
              {o.label}
            </option>
          ))
        : children}
    </select>
  );
}

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  ref?: Ref<HTMLInputElement>;
  /** Berilsa — label bilan o'ralgan (`getByLabelText` ishlaydi). */
  label?: string;
};
export function Checkbox({ label, ...rest }: CheckboxProps) {
  const box = <input {...rest} type="checkbox" className="ui-checkbox" />;
  if (label === undefined) return box;
  return (
    <label className="ui-checkbox-label">
      {box}
      <span>{label}</span>
    </label>
  );
}
