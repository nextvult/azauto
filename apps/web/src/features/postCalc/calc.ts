import type { PostTariff } from './types';

/**
 * Og'irlik gramm aniqligida (3 xona) olinadi: KO'RSATILGAN, NUSXALANADIGAN va TARIF TOPILADIGAN
 * qiymat bitta — «1,04 kg» ko'rinib «1 kg» deb yozilmaydi (F-10).
 */
function toGrams(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** «1,8» / «1.8» → 1.8 (gramm aniqligida); noto'g'ri bo'lsa NaN. */
export function parseWeight(raw: string): number {
  const v = raw.trim().replace(',', '.');
  if (!/^\d*\.?\d+$|^\d+\.$/.test(v)) return Number.NaN;
  return toGrams(Number.parseFloat(v));
}

/** 1.8 → «1,8», 1.04 → «1,04» (3 xonagacha, ortiqcha nolsiz, o'nlik vergul — maketdagidek). */
export function formatWeight(n: number): string {
  return String(toGrams(n)).replace('.', ',');
}

/** Og'irlik oraliq chegarasiga teng bo'lsa pastki oraliq olinadi: from < v ≤ to. */
export function findTariff(tariffs: readonly PostTariff[], weight: number): PostTariff | null {
  if (!(weight > 0)) return null;
  return tariffs.find((t) => weight > t.from && weight <= t.to) ?? null;
}

/** ±qadam, eng kami 0,1 kg. */
export function stepWeight(current: number, step: number): number {
  const base = Number.isFinite(current) ? current : 0;
  return Math.max(0.1, toGrams(base + step));
}

/** 38000 → «38 000» (bo'shliq bilan, maketdagidek). */
export function formatSum(n: number): string {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
