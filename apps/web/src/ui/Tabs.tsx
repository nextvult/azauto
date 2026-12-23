/** Tablar (WAI-ARIA tabs): ←/→ bilan o'tish, tanlangan tab `aria-selected`. */
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

export type TabItem<V extends string = string> = {
  value: V;
  label: ReactNode;
  /** Masalan son (F.8.7 tablar sanog'i). */
  badge?: ReactNode;
  /** Sanoq tusi: `attention` — maket `.tab-son.accent` (muddati o'tgan va h.k.). */
  badgeTone?: 'attention';
  disabled?: boolean;
};

export type TabsProps<V extends string> = {
  items: readonly TabItem<V>[];
  value: V;
  onChange: (value: V) => void;
  /** Tablar ro'yxati nomi (tarjima qilingan). */
  label: string;
  /** Tanlangan tab paneli. Berilmasa faqat tablar chiziladi (panel tashqarida). */
  children?: ReactNode;
  /**
   * Ko'rinish: `line` — pastki chiziqli (yagona uslub). ESKI: `pills` endi `line` bo'lib chiziladi;
   * Ichki almashtirgich — `Segmented`. `pills` olib tashlanadi.
   */
  variant?: 'line' | 'pills';
  /** ESKI: e'tiborsiz qoldiriladi (yagona uslub, kartasiz). Olib tashlanadi. */
  framed?: boolean;
};

export function Tabs<V extends string>({ items, value, onChange, label, children }: TabsProps<V>) {
  const base = useId();
  const refs = useRef(new Map<V, HTMLButtonElement>());
  const enabled = items.filter((i) => !i.disabled);

  const onKeyDown = (e: KeyboardEvent) => {
    const idx = enabled.findIndex((i) => i.value === value);
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % enabled.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + enabled.length) % enabled.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = enabled.length - 1;
    if (nextIdx === null) return;
    e.preventDefault();
    const next = enabled[nextIdx];
    if (!next) return;
    onChange(next.value);
    refs.current.get(next.value)?.focus();
  };

  return (
    <div className="ui-tabs">
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown}>
        {items.map((item) => {
          const selected = item.value === value;
          return (
            <button
              key={item.value}
              ref={(el) => {
                if (el) refs.current.set(item.value, el);
                else refs.current.delete(item.value);
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${item.value}`}
              aria-selected={selected}
              aria-controls={children ? `${base}-panel` : undefined}
              tabIndex={selected ? 0 : -1}
              disabled={item.disabled}
              onClick={() => onChange(item.value)}
            >
              {item.label}
              {item.badge !== undefined && (
                <span className="ui-tab-badge" data-tone={item.badgeTone}>
                  {' '}
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {children && (
        <div role="tabpanel" id={`${base}-panel`} aria-labelledby={`${base}-tab-${value}`}>
          {children}
        </div>
      )}
    </div>
  );
}
