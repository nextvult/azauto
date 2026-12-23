/**
 * Segmentli almashtirgich (dizayn tizimi §4.7): bir sahifa ichida ko'rinishni almashtirish, 2–5 variant,
 * marshrut o'zgarmaydi («Dona | Optom», «Bugun | 7 kun | Shu oy»). Tab emas (panel yo'q) — WAI-ARIA
 * radio guruhi: `role="radiogroup"` + `role="radio"`, ←/→ (↑/↓) tanlaydi, fokus faqat tanlanganda.
 */
import './blocks.css';
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useIndicator } from './useIndicator';

export type SegmentedOption<V extends string = string> = {
  value: V;
  label: ReactNode;
  /** Bezak ikonka (14 px). */
  icon?: ReactNode;
  /** Ixtiyoriy sanoq (`tabular-nums`). */
  count?: ReactNode;
  disabled?: boolean;
  /** Faqat ikonka bo'lsa — ekran o'quvchi nomi (tarjima qilingan). */
  ariaLabel?: string;
};

export type SegmentedProps<V extends string> = {
  options: readonly SegmentedOption<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Guruh nomi (tarjima qilingan). */
  label: string;
  /** `md` — 28 px (standart), `sm` — 24 px. */
  size?: 'sm' | 'md';
  className?: string;
};

export function Segmented<V extends string>({
  options,
  value,
  onChange,
  label,
  size = 'md',
  className,
}: SegmentedProps<V>) {
  const refs = useRef(new Map<V, HTMLButtonElement>());
  const enabled = options.filter((o) => !o.disabled);
  // Tanlangan «thumb» — bitta element, tanlov tomon suriladi (B6)
  const groupRef = useIndicator<HTMLDivElement>('[aria-checked="true"]', value);
  // Tanlangan variant yo'q/o'chiq bo'lsa ham guruhga Tab bilan kirish mumkin bo'lsin
  const focusable = enabled.some((o) => o.value === value) ? value : enabled[0]?.value;

  const onKeyDown = (e: KeyboardEvent) => {
    const idx = enabled.findIndex((o) => o.value === value);
    let next: number | null = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (idx + 1) % enabled.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp')
      next = (idx - 1 + enabled.length) % enabled.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = enabled.length - 1;
    if (next === null) return;
    e.preventDefault();
    const opt = enabled[next];
    if (!opt) return;
    onChange(opt.value);
    refs.current.get(opt.value)?.focus();
  };

  return (
    <div
      ref={groupRef}
      role="radiogroup"
      aria-label={label}
      className={className ? `ui-segmented ${className}` : 'ui-segmented'}
      data-size={size === 'sm' ? 'sm' : undefined}
      onKeyDown={onKeyDown}
    >
      {options.map((o) => {
        const checked = o.value === value;
        return (
          <button
            key={o.value}
            ref={(el) => {
              if (el) refs.current.set(o.value, el);
              else refs.current.delete(o.value);
            }}
            type="button"
            role="radio"
            className="ui-segmented__item"
            aria-checked={checked}
            aria-label={o.ariaLabel}
            tabIndex={o.value === focusable ? 0 : -1}
            disabled={o.disabled}
            onClick={() => {
              if (!checked) onChange(o.value);
            }}
          >
            {o.icon}
            {o.label}
            {o.count !== undefined && <span className="ui-segmented__count">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
