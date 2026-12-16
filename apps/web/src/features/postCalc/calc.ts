import type { PostTariff } from './types';

/** «1,8» / «1.8» → 1.8; noto'g'ri bo'lsa NaN. */
export function parseWeight(raw: string): number {
  const v = raw.trim().replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(v)) return Number.NaN;
  return Number.parseFloat(v);
}

/** 1.8 → «1,8» (bir xona aniqlikda, o'nlik vergul — maketdagidek). */
export function formatWeight(n: number): string {
  return String(Math.round(n * 10) / 10).replace('.', ',');
}

/** Og'irlik oraliq chegarasiga teng bo'lsa pastki oraliq olinadi: from < v ≤ to. */
export function findTariff(tariffs: readonly PostTariff[], weight: number): PostTariff | null {
  if (!(weight > 0)) return null;
  return tariffs.find((t) => weight > t.from && weight <= t.to) ?? null;
}

/** ±qadam, eng kami 0,1 kg. */
export function stepWeight(current: number, step: number): number {
  const base = Number.isFinite(current) ? current : 0;
  return Math.max(0.1, Math.round((base + step) * 10) / 10);
}

/** 38000 → «38 000» (bo'shliq bilan, maketdagidek). */
export function formatSum(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
