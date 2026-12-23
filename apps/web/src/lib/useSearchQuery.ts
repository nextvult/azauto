import { useDebouncedValue } from './useDebouncedValue';

/** Qidiruv kamida shuncha belgidan boshlanadi (1.13.2). */
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_DEBOUNCE_MS = 250;

/**
 * F.5.3: qidiruv `q` trim qilinadi, kamida 2 belgi va 250 ms debounce bilan yuboriladi.
 * `enabled` xom qiymatga ham bog'liq: foydalanuvchi matnni qisqartirsa, debounce kutilmasdan
 * so'rov to'xtaydi (eskirgan `term` bilan so'rov ketmasin).
 */
export function useSearchTerm(raw: string): { term: string; enabled: boolean } {
  const trimmed = raw.trim();
  const term = useDebouncedValue(trimmed, SEARCH_DEBOUNCE_MS);
  const enabled = trimmed.length >= SEARCH_MIN_LENGTH && term.length >= SEARCH_MIN_LENGTH;
  return { term, enabled };
}
