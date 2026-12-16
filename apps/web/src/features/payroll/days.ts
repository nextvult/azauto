import type { TFunction } from 'i18next';
import { duration } from './format';
import type { AttendanceDay } from './types';

/** Kun ma'lumoti: `1-dek, ses` (hafta kuni namuna oyining sanasidan). */
export function dayLabel(t: TFunction, ym: string, day: number) {
  const date = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)) - 1, day);
  return t('att.dayLabel', {
    day,
    mon: t(`monthsShort.${date.getMonth()}`),
    wd: t(`weekdays3.${date.getDay()}`),
  });
}

/** Katak izohi (maket `data-tip`). */
export function dayTip(t: TFunction, ym: string, day: number, d: AttendanceDay): string {
  const parts = [dayLabel(t, ym, day)];
  if (d.mark === 'dam') parts.push(t('att.tip.off'));
  else if (d.mark === 'yoq')
    parts.push(
      d.notYet ? t('att.tip.notYet') : t('att.tip.absent', { time: duration(t, d.under ?? 0) }),
    );
  else {
    parts.push(
      d.out ? t('att.tip.inOut', { in: d.in, out: d.out }) : t('att.tip.in', { in: d.in }),
    );
    if (d.worked) parts.push(duration(t, d.worked));
    if (d.via) parts.push(t(`att.via.${d.via}`));
    if (d.late) parts.push(t('att.tip.late', { m: d.late }));
    if (d.under) parts.push(t('att.tip.under', { m: d.under }));
    if (d.now) parts.push(t('att.tip.now'));
  }
  if (d.note) parts.push(d.note);
  return parts.join(' · ');
}
