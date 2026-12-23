import type { AttendanceDay, AttendanceRow } from './types';

/** Kechikish imtiyozi: shu daqiqagacha kechikish hisoblanmaydi (05-hujjat, 4.9). */
export const LATE_GRACE_MIN = 10;
/** Tushlik: kunlik me'yor = (tugash − boshlanish) − 60 daqiqa (05-hujjat, 4.x jadval). */
export const LUNCH_MIN = 60;
/**
 * Qo'lda belgilashda faqat keldi/ketdi bor (oraliqlar yo'q): shundan uzun smenada tushlik
 * ayiriladi, qisqasida — yo'q (namuna qarori; haqiqiy hisob serverda nuqtalardan).
 */
export const LUNCH_AFTER_MIN = 240;

export const toMin = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3));

/** Kunlik me'yor, daqiqa: 09:00–19:00 → 540. */
export function dailyNorm(workStart: string, workEnd: string): number {
  return Math.max(0, toMin(workEnd) - toMin(workStart) - LUNCH_MIN);
}

/** Keldi–ketdi oralig'idan ishlagan vaqt (hech qachon manfiy emas). */
export function workedFromSpan(tin: string, tout: string): number {
  const span = Math.max(0, toMin(tout) - toMin(tin));
  return span > LUNCH_AFTER_MIN ? span - LUNCH_MIN : span;
}

/** Kelish vaqtidan kechikish: imtiyozdan oshsa — to'liq daqiqalar, aks holda 0. */
export function lateness(tin: string, workStart: string): number {
  const late = toMin(tin) - toMin(workStart);
  return late > LATE_GRACE_MIN ? late : 0;
}

type Contribution = {
  workedDays: number;
  workedMin: number;
  lateDays: number;
  lateMin: number;
  underMin: number;
  absent: number;
};

/** Bitta kunning qator jamlariga hissasi. */
export function dayContribution(d: AttendanceDay | undefined): Contribution {
  const came = (d?.mark === 'ok' || d?.mark === 'kech') && !d.now;
  return {
    workedDays: came ? 1 : 0,
    workedMin: came ? (d.worked ?? 0) : 0,
    lateDays: d?.late ? 1 : 0,
    lateMin: d?.late ?? 0,
    underMin: d?.under ?? 0,
    absent: d?.mark === 'yoq' && !d.notYet ? 1 : 0,
  };
}

/**
 * Kunni almashtiradi va qator jamlarini (kunlar, soat, kechikish, kam ishlangan, kelmagan)
 * eski va yangi kun hissasi farqi bilan yangilaydi — jamlar katakchalar bilan mos qoladi.
 */
export function replaceDay(row: AttendanceRow, index: number, next: AttendanceDay): void {
  const before = dayContribution(row.days[index]);
  const after = dayContribution(next);
  row.days[index] = next;
  for (const k of Object.keys(before) as (keyof Contribution)[]) {
    row[k] = Math.max(0, row[k] + after[k] - before[k]);
  }
}
