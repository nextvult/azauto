import { type ReactNode, useState } from 'react';
import { useBrand } from './useBrand';

/**
 * Maketdagi logotip plitkasi (`.kr-logo-plita`): oq plitka ichida logotip. Logotip sozlamada yo'q
 * (kirishdan oldin ommaviy manzil yo'q) bo'lsa — plitkada nom (so'z-belgi), nom ham yo'q bo'lsa
 * `favicon.svg`. Nom/logotip kodga yozilmaydi.
 */
export function BrandMark(): ReactNode {
  const { name, logoUrl } = useBrand();
  // Rasm yuklanmasa — nom plitkasi (manzil o'zgarsa qayta urinadi).
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return (
    <div className="brand-mark">
      {logoUrl && logoUrl !== failedUrl ? (
        <img src={logoUrl} alt={name} onError={() => setFailedUrl(logoUrl)} />
      ) : name ? (
        <span className="brand-mark__name">{name}</span>
      ) : (
        <img src="/favicon.svg" alt="" />
      )}
    </div>
  );
}
