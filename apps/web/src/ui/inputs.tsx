/** Oddiy forma elementlari (F.1.2): stil tokenlar orqali, `ref` React 19 prop'i bilan (RHF `register` ishlaydi). */
import {
  type InputHTMLAttributes,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { formatDateInputValue } from './dateInputFormat';

export type InputProps = InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement> };
export function Input({ className, ...rest }: InputProps) {
  const cls = className ? `ui-input ${className}` : 'ui-input';
  if (rest.type && rest.type in DATE_TYPES) return <DateTimeInput {...rest} className={cls} />;
  return <input {...rest} className={cls} />;
}

/** Sana/vaqt turlari → ko'rinadigan format (ilova tili uz/ru: kun.oy.yil, 24 soat). */
const DATE_TYPES: Record<string, true> = {
  date: true,
  time: true,
  'datetime-local': true,
  month: true,
};

/**
 * Brauzerning sana/vaqt maydoni o'z locale'ida chiziladi (`12/23/2026`, `09:00 AM`) — `lang` ni
 * e'tiborsiz qoldiradi. Shuning uchun native maydon (tanlagich, klaviatura, RHF `register`, qiymat
 * ISO) joyida qoladi, lekin matni shaffof; ustida ilova formatidagi matn chiziladi.
 */
function DateTimeInput({ ref, ...rest }: InputProps) {
  const { t } = useTranslation('common');
  const own = useRef<HTMLInputElement | null>(null);
  const [value, setValue] = useState('');
  const type = rest.type ?? 'date';
  const sync = useCallback(() => setValue(own.current?.value ?? ''), []);
  // Tashqaridan (RHF reset, controlled `value`) o'zgarganini ham ko'rsatish: har chizishda o'qiladi.
  useLayoutEffect(() => {
    if ((own.current?.value ?? '') !== value) sync();
  });
  const setRef = useCallback(
    (el: HTMLInputElement | null) => {
      own.current = el;
      if (typeof ref === 'function') ref(el);
      else if (ref) ref.current = el;
    },
    [ref],
  );
  const shown = formatDateInputValue(type, value);
  const placeholder = t(`dateInput.${type === 'datetime-local' ? 'datetime' : type}`);
  return (
    <span className="ui-dt" data-empty={shown ? undefined : ''}>
      <input
        {...rest}
        ref={setRef}
        onInput={(e) => {
          sync();
          rest.onInput?.(e);
        }}
        onChange={(e) => {
          sync();
          rest.onChange?.(e);
        }}
      />
      <span className="ui-dt__text" aria-hidden="true">
        {shown || placeholder}
      </span>
    </span>
  );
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
  /**
   * `switch` — maketdagi almashtirgich ko'rinishi (yoqish/o'chirish sozlamalari). Ichida baribir
   * `<input type="checkbox">` (rol `checkbox`, klaviatura va testlar o'zgarmaydi), u faqat vizual yashirin.
   */
  appearance?: 'checkbox' | 'switch';
};
export function Checkbox({ label, appearance = 'checkbox', ...rest }: CheckboxProps) {
  if (appearance === 'switch') {
    return (
      <label className="ui-checkbox-label" data-appearance="switch">
        {label !== undefined && <span>{label}</span>}
        <input {...rest} type="checkbox" className="ui-switch-input" />
        <span className="ui-switch-track" aria-hidden="true" />
      </label>
    );
  }
  const box = <input {...rest} type="checkbox" className="ui-checkbox" />;
  if (label === undefined) return box;
  return (
    <label className="ui-checkbox-label">
      {box}
      <span>{label}</span>
    </label>
  );
}
