import { AppError } from '../../lib/errors.js';
import { getSetting } from '../settings/settings.service.js';
import { D, money } from './money.js';

/** Pochta hisoblash (4.15). */
export function calculatePostal(
  tariffs: {
    brackets: Array<{ upToGrams: number; priceUzs: string }>;
    extraPerKgUzs: string | null;
  },
  weightGrams: number,
) {
  if (!tariffs.brackets.length) throw new AppError('POSTAL_TARIFFS_EMPTY');
  const sorted = [...tariffs.brackets].sort((a, b) => a.upToGrams - b.upToGrams);
  const b = sorted.find((x) => x.upToGrams >= weightGrams);
  if (b) return { priceUzs: money(b.priceUzs), bracket: { upToGrams: b.upToGrams }, extraKg: 0 };
  if (tariffs.extraPerKgUzs === null) throw new AppError('POSTAL_WEIGHT_TOO_HIGH');
  const last = sorted.at(-1)!;
  const extraKg = Math.ceil((weightGrams - last.upToGrams) / 1000);
  return {
    priceUzs: money(D(last.priceUzs).plus(D(tariffs.extraPerKgUzs).times(extraKg))),
    bracket: null,
    extraKg,
  };
}

export async function postalCalculate(weightGrams: number) {
  return calculatePostal(await getSetting('postal.tariffs'), weightGrams);
}
