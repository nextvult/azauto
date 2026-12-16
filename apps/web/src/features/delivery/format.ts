/** Pul: «480 000» (maketdagidek bo'shliq bilan, kasrsiz). */
export function money(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** «480 000», «480000» → 480000; bo'sh yoki raqam bo'lmasa `null`. */
export function parseAmount(raw: string): number | null {
  const s = raw.replace(/\s/g, '');
  if (!/^\d+$/.test(s)) return null;
  return Number(s);
}

/** ISO sanani (2026-12-15) kun raqamiga. */
export function dayOf(iso: string): number {
  return Number(iso.slice(8, 10));
}

/** ISO sana oy indeksi (0..11). */
export function monthOf(iso: string): number {
  return Number(iso.slice(5, 7)) - 1;
}

/** Ikki ISO sana orasidagi kunlar (a − b). */
export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}
