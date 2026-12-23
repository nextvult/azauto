/**
 * Karta (dizayn tizimi §4.5): sirt, 1 px chegara, radius 8, soyasiz. Faqat mustaqil blok uchun (KPI,
 * sozlama bo'limi, mijoz kartasi paneli). Jadval va ro'yxat kartasiz — ular o'zi sirt. Karta ichida
 * karta qilinmaydi.
 */
import type { HTMLAttributes, ReactNode } from 'react';

export type CardProps = HTMLAttributes<HTMLElement> & {
  /** Ichki chet: `md` 16 px (standart), `sm` 12 px (zich), `none` — mazmun o'zi (jadval, ro'yxat). */
  padding?: 'md' | 'sm' | 'none';
  /** Semantik teg: `div` (standart), `section`, `article`, `aside`, `li`. */
  as?: 'div' | 'section' | 'article' | 'aside' | 'li';
  children?: ReactNode;
};

export function Card({ padding = 'md', as: Tag = 'div', className, children, ...rest }: CardProps) {
  return (
    <Tag
      {...rest}
      className={className ? `ui-card ${className}` : 'ui-card'}
      data-padding={padding === 'none' ? undefined : padding}
    >
      {children}
    </Tag>
  );
}
