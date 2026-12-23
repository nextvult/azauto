import { errorMessage, isApiError } from '@/api/errors';
import { i18n } from '@/i18n';

/**
 * Xato matni: 5-modul kodlari (tz/07 5.23) `staff:errors.<KOD>` dan (masofa kabi `details` bilan),
 * qolganlari umumiy `errorMessage` (F.4.7).
 */
export function staffErrorMessage(e: unknown): string {
  if (isApiError(e)) {
    const key = `staff:errors.${e.code}`;
    if (i18n.exists(key)) {
      const details = (e.details ?? {}) as Record<string, unknown>;
      return i18n.t(key, { distance: details.distanceM ?? '' });
    }
  }
  return errorMessage(e);
}
