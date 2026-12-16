import type { TFunction } from 'i18next';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { formatSum, formatUsdShort } from '../calc';
import type { OrderPayment, OrderStatus } from '../types';

/** `2026-12-15T14:20` → «15-dek, 14:20» (uzun shakl yil bilan). Mahalliy vaqt, zona aylantirilmaydi. */
export function useOrderDate() {
  const { t } = useTranslation('orders');
  return useCallback(
    (iso: string, style: 'short' | 'long' = 'short') => {
      const [date = '', time = ''] = iso.split('T');
      const [year, month, day] = date.split('-');
      const months = t('months', { returnObjects: true }) as unknown as string[];
      return t(`date.${style}`, {
        day: Number(day),
        month: months[Number(month) - 1] ?? month,
        year,
        time: time.slice(0, 5),
      });
    },
    [t],
  );
}

/** To'lov turi nomi; `withOnline` — online to'lovga «(online)» qo'shiladi (tafsilot oynasida). */
export function paymentLabel(t: TFunction<'orders'>, p: OrderPayment, withOnline = false): string {
  const base =
    p.kind === 'firm' ? t('payment.firm', { firm: p.firm ?? '' }) : t(`payment.${p.kind}`);
  return withOnline && p.online ? t('payment.online', { name: base }) : base;
}

/** Jadvaldagi to'lov qiymati: dollar — `$50`, qolgani so'm. */
export function paymentValue(p: OrderPayment, rate: number): string {
  return p.kind === 'usd' ? formatUsdShort(p.amount, rate) : formatSum(p.amount);
}

export const STATUS_TONE: Record<OrderStatus, 'info' | 'success' | 'danger'> = {
  inProgress: 'info',
  delivered: 'success',
  notSent: 'danger',
};
