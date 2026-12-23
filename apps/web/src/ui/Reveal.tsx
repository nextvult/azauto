/**
 * Mazmun paydo bo'lishi va «yangilanmoqda» belgisi (silliqlik, faqat CSS: widgets.css «HARAKAT»).
 * - `<Reveal>` — skelet o'rniga kelgan mazmun yumshoq kiradi (opacity + 8 px ko'tarilish, 200 ms).
 *   Faqat MOUNT da animatsiya: qayta chizilishda (refetch, jonli yangilanish) takrorlanmaydi.
 * - `<Reveal stagger>` — bevosita bolalari ketma-ket (24 ms qadam, 10 tagacha; 11-dan boshlab
 *   animatsiyasiz). Virtual ro'yxatga QO'YMANG (aylantirganda qatorlar qayta kiradi).
 * - `<Refreshing busy>` — eski ma'lumot ko'rinib turadi, ustida ingichka chiziq va 160 ms dan keyin
 *   opacity 0.6. `busy` uchun `query.isPlaceholderData` (filtr/tab/sahifa almashdi) — oddiy fon
 *   yangilanishida (`isFetching`) emas: jonli yangilanishda sahifa xiralashmasin.
 */
import type { CSSProperties, ElementType, HTMLAttributes, ReactNode } from 'react';

export type RevealProps = Omit<HTMLAttributes<HTMLElement>, 'children'> & {
  children: ReactNode;
  /** Bolalarni ketma-ket chiqarish (ro'yxat: `as="ul"`). */
  stagger?: boolean;
  /** Teg (standart `div`): `ul`, `section`, `tbody`… */
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
};

/** Qolgan HTML atributlari (`data-*`, `aria-*`, `id`, `role`…) tegga o'tadi. */
export function Reveal({ children, stagger, as: Tag = 'div', className, ...rest }: RevealProps) {
  const base = stagger ? 'ui-stagger' : 'ui-reveal';
  return (
    <Tag {...rest} className={className ? `${base} ${className}` : base}>
      {children}
    </Tag>
  );
}

export type RefreshingProps = Omit<HTMLAttributes<HTMLDivElement>, 'children'> & {
  /** Yangi ma'lumot kutilmoqda (odatda `query.isPlaceholderData`). */
  busy: boolean;
  children: ReactNode;
};

/** Eski mazmun ustida yengil «yangilanmoqda» (to'liq spinner o'rniga). `position: relative` o'ram. */
export function Refreshing({ busy, children, className, ...rest }: RefreshingProps) {
  return (
    <div
      {...rest}
      className={className ? `ui-refresh ${className}` : 'ui-refresh'}
      aria-busy={busy}
    >
      {children}
      {/* Oxirgi bola: feature'dagi `> :first-child` qoidalariga ta'sir qilmasin (oqimdan tashqarida). */}
      {busy && <span className="ui-progress" aria-hidden="true" />}
    </div>
  );
}

/** Ingichka cheksiz progress chizig'i. `fixed` — ekran tepasida (sahifa o'tishi). */
export function ProgressBar({ fixed }: { fixed?: boolean }) {
  return <span className="ui-progress" data-fixed={fixed ? '' : undefined} aria-hidden="true" />;
}
