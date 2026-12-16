import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { formatDate } from '@/lib/format';

/**
 * Maket ko'rinishidagi telefon: `+998901234567` → «+998 90 123 45 67». O'zbek raqami bo'lmasa
 * (yoki format boshqacha) — o'zgarishsiz.
 */
export function formatPhone(phone: string): string {
  const m = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(phone.replace(/[\s()-]/g, ''));
  return m ? `+998 ${m[1]} ${m[2]} ${m[3]} ${m[4]}` : phone;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export type ContactTimeLabels = {
  today: (time: string) => string;
  yesterday: (time: string) => string;
  dayMonth: (day: string, month: string, time: string) => string;
  /** 1…12 oy qisqa nomi. */
  month: (index: number) => string;
};

/**
 * Maketdagi «Oxirgi aloqa»: «bugun 10:42», «kecha 18:30», «14-dek 12:20»; boshqa yil — «14.12.2025».
 * Kunlar kompaniya vaqt zonasida solishtiriladi (F.12.1).
 */
export function formatContactTime(
  iso: string,
  opts: { locale: string; timeZone: string; now?: number; labels: ContactTimeLabels },
): string {
  const { locale, timeZone, labels } = opts;
  const now = opts.now ?? Date.now();
  const date = formatDate(iso, { locale, timeZone, style: 'date' });
  if (!date) return '';
  const time = formatDate(iso, { locale, timeZone, style: 'time' });
  const today = formatDate(new Date(now).toISOString(), { locale, timeZone, style: 'date' });
  if (date === today) return labels.today(time);
  const yesterday = formatDate(new Date(now - DAY_MS).toISOString(), {
    locale,
    timeZone,
    style: 'date',
  });
  if (date === yesterday) return labels.yesterday(time);
  const [day = '', month = '', year = ''] = date.split('.');
  if (year !== today.split('.')[2]) return date;
  return labels.dayMonth(day, labels.month(Number(month)), time);
}

/** «bugun / kecha / 14-dek» yorliqlari joriy tilda. */
export function useContactLabels(): ContactTimeLabels {
  const { t } = useTranslation('clients');
  return useMemo(
    () => ({
      today: (time) => t('time.today', { time }),
      yesterday: (time) => t('time.yesterday', { time }),
      dayMonth: (day, month, time) => t('time.dayMonth', { day, month, time }),
      month: (i) => t(`time.months.${i}` as 'time.months.1'),
    }),
    [t],
  );
}
