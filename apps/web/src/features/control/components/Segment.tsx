import type { ReactNode } from 'react';

type SegmentProps<V extends string> = {
  label: string;
  items: readonly { value: V; label: ReactNode }[];
  value: V | null;
  onChange: (value: V) => void;
  small?: boolean;
};

/** Maket `.segment` (`.segment-sm`): tanlangani `aria-pressed`. */
export function Segment<V extends string>({
  label,
  items,
  value,
  onChange,
  small,
}: SegmentProps<V>) {
  return (
    <div
      className={small ? 'ct-segment ct-segment--sm' : 'ct-segment'}
      role="group"
      aria-label={label}
    >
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
