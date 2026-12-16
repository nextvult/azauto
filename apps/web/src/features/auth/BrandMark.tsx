import type { ReactNode } from 'react';
import { useBrand } from './useBrand';

export function BrandMark(): ReactNode {
  const { name, logoUrl } = useBrand();
  const initial = name ? Array.from(name)[0]?.toUpperCase() : '';
  return (
    <div className="brand-mark">
      <span className="brand-mark__tile" aria-hidden="true">
        {logoUrl ? (
          <img src={logoUrl} alt="" />
        ) : initial ? (
          <span className="brand-mark__initial">{initial}</span>
        ) : (
          <img src="/favicon.svg" alt="" />
        )}
      </span>
      {name && <span className="brand-mark__name">{name}</span>}
    </div>
  );
}
