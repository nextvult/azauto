import type { Product, ProductGroup } from './types';

export type ProductFilters = {
  q: string;
  brand: string;
  group: ProductGroup | '';
  inStock: boolean;
};

export const EMPTY_FILTERS: ProductFilters = { q: '', brand: '', group: '', inStock: false };

/** Kod, nom, brend, mos mashina yoki katalog raqami bo'yicha; brend, guruh, «Qoldiqda bor». */
export function filterProducts(list: readonly Product[], f: ProductFilters): Product[] {
  const q = f.q.trim().toLowerCase();
  return list.filter(
    (p) =>
      (!q ||
        [p.code, p.name, p.brand, p.fits, p.catalogNo ?? ''].join(' ').toLowerCase().includes(q)) &&
      (!f.brand || p.brand === f.brand) &&
      (!f.group || p.group === f.group) &&
      (!f.inStock || p.stock > 0),
  );
}

/** Kam qoldiq chegarasi (maket: 1–3 sariq, 0 qizil). */
export function stockLevel(stock: number): 'out' | 'low' | 'ok' {
  return stock <= 0 ? 'out' : stock <= 3 ? 'low' : 'ok';
}

export function money(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

export function usd(n: number): string {
  return `$${n.toFixed(1)}`;
}

/**
 * CSV katagi. Formula in'eksiyasidan himoya (OWASP «CSV Injection»): `=`, `+`, `-`, `@`, tab yoki CR
 * bilan boshlanadigan MATN oldiga `'` qo'yiladi — Excel/LibreOffice uni formula deb bajarmaydi
 * (raqamlar — o'zimiz hisoblagan son — tegilmaydi: manfiy son formula emas). Ajratuvchi (`;`),
 * vergul, qo'shtirnoq yoki yangi qator bo'lsa katak qo'shtirnoqqa olinadi, ichidagi `"` ikkilanadi.
 */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[;,"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** CSV (eksport): `;` ajratuvchi, Excel uchun BOM. */
export function toCsv(rows: readonly Product[], header: readonly string[]): string {
  const esc = csvCell;
  const lines = rows.map((p) =>
    [
      p.code,
      p.name,
      p.brand,
      p.fits,
      p.stock,
      p.price,
      p.wholesaleUsd,
      p.catalogNo ?? '',
      p.updated,
    ]
      .map(esc)
      .join(';'),
  );
  return `\uFEFF${[header.map(esc).join(';'), ...lines].join('\n')}`;
}
