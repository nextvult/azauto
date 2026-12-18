import { settingDefault, type OrderStatus } from '@azauto/shared';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, errorMessage, isApiError } from '@/api/errors';
import { usePublicSettingsQuery } from '@/app/bootQueries';
import { i18n } from '@/i18n';
import { formatDate } from '@/lib/format';
import { formatSum, formatUsd } from '../money';
import type { OrderListPayment } from '../types';

/** Sana kompaniya vaqt zonasida (`company.timezone`). */
export function useOrderDate() {
  const settings = usePublicSettingsQuery();
  const timeZone = settings.data?.['company.timezone'] ?? settingDefault('company.timezone');
  const { i18n: inst } = useTranslation();
  return useCallback(
    (iso: string | null | undefined, style: 'date' | 'datetime' = 'datetime') =>
      iso ? formatDate(iso, { locale: inst.language, timeZone, style }) : '',
    [timeZone, inst.language],
  );
}

/** Holat (4.2.3): `NEW`/`CONFIRMED` ekranda bitta — «Jarayonda». */
export type StatusView = 'inProgress' | 'delivered' | 'cancelled';
export const statusView = (s: OrderStatus): StatusView =>
  s === 'DELIVERED' ? 'delivered' : s === 'CANCELLED' ? 'cancelled' : 'inProgress';

export const STATUS_TONE: Record<StatusView, 'info' | 'success' | 'danger'> = {
  inProgress: 'info',
  delivered: 'success',
  cancelled: 'danger',
};

/** To'lov qatori nomi: firma bo'lsa firma nomi bilan (manba 2.3). */
export function paymentName(
  p: Pick<OrderListPayment, 'methodName' | 'firmCode'>,
  firms: readonly { code: string; name: string }[],
): string {
  if (!p.firmCode) return p.methodName;
  const firm = firms.find((f) => f.code === p.firmCode)?.name ?? p.firmCode;
  return `${p.methodName} (${firm})`;
}

/** To'lov qiymati: dollar — `$50`, qolgani so'm. */
export const paymentValue = (p: Pick<OrderListPayment, 'currency' | 'amount'>): string =>
  p.currency === 'USD' ? formatUsd(p.amount) : formatSum(p.amount);

/** Ochiq sozlamalardagi firmalar ro'yxati (`orders.paymentFirms`). */
export function useFirms() {
  const settings = usePublicSettingsQuery();
  return settings.data?.['orders.paymentFirms'] ?? settingDefault('orders.paymentFirms');
}

/** Kod bo'yicha matn (preview `errors[]`): umumiy `errors:*` (F.4.7), topilmasa `UNKNOWN`. */
export function codeMessage(code: string): string {
  const key = `errors:${code}`;
  if (i18n.exists(key)) return i18n.t(key, { debtUzs: '', minUzs: '' });
  return i18n.t('errors:UNKNOWN', { requestId: '' });
}

/**
 * Xato matni (F.4.7): umumiy `errorMessage`; faqat summa `details` (`debtUzs`, `minUzs`) so'm
 * ko'rinishida formatlanadi.
 */
export function orderErrorMessage(e: unknown): string {
  if (isApiError(e) && e.details && typeof e.details === 'object') {
    const d = { ...(e.details as Record<string, unknown>) };
    for (const k of ['debtUzs', 'minUzs']) {
      if (typeof d[k] === 'string') d[k] = formatSum(d[k]);
    }
    return errorMessage(
      new ApiError({
        status: e.status,
        code: e.code,
        message: e.message,
        details: d,
        requestId: e.requestId,
        retryAfter: e.retryAfter,
      }),
    );
  }
  return errorMessage(e);
}
