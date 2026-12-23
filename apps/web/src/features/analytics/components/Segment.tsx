import type { ReactNode } from 'react';

type SegmentProps<V extends string> = {
  label: string;
  items: readonly { value: V; label: ReactNode }[];
  /** `null` — hech biri tanlanmagan (masalan sana qo'lda kiritilganda). */
  value: V | null;
  onChange: (value: V) => void;
};

/** Maket `.segment`: kulrang quti ichida tugmalar; tanlangani `aria-pressed`. */
export function Segment<V extends string>({ label, items, value, onChange }: SegmentProps<V>) {
  return (
    <div className="an-segment" role="group" aria-label={label}>
      {items.map((item) => (
        <button
          key={item.value}
          type="button"
          aria-pressed={item.value === value}
          onClick={() => onChange(item.value)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
