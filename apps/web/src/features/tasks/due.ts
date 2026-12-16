import type { TaskColumn } from '@azauto/shared';
import { intlLocale } from '@/lib/format';
import { addDays, localDay, zonedToUtc } from './zoned';

/**
 * Ko'rsatish yozuvi (3.6.2, maket `.vz-mudd`): «bugun 14:00», «ertaga 10:00», «kecha 18:00»,
 * boshqa kunlar — «13-dek 10:00» (`day` + `month` 1–12; `date` — «dd.mm» zaxira ko'rinish).
 */
export type DueLabel =
  | { kind: 'today'; time: string }
  | { kind: 'tomorrow'; time: string }
  | { kind: 'yesterday'; time: string }
  | { kind: 'date'; date: string; day: number; month: number; time: string };

/**
 * Muddatgacha / muddatdan beri qolgan vaqt (maket ikkinchi qatori): «4 soat 40 daq o'tdi»,
 * «10 daqiqadan keyin», «1 soat 40 daq qoldi», «2 kundan keyin». Ertangi vazifa uchun yo'q.
 */
export type DueRelative =
  | { kind: 'agoMin'; m: number }
  | { kind: 'agoHourMin'; h: number; m: number }
  | { kind: 'agoHour'; h: number }
  | { kind: 'agoDays'; d: number }
  | { kind: 'inMin'; m: number }
  | { kind: 'leftHourMin'; h: number; m: number }
  | { kind: 'leftHour'; h: number }
  | { kind: 'inDays'; d: number };

export type DueContext = { now: Date; timeZone: string; locale: string };

function timeOf(iso: string, { timeZone, locale }: DueContext): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));
}

/**
 * «dd.mm» (3.6.2) — tartib qismlardan yig'iladi: Chrome'ning ICU to'plamida `uz` sana qoidasi
 * yo'q va `Intl` «12-18» (oy-kun) qaytaradi.
 */
function dateOf(iso: string, { timeZone }: DueContext): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
  }).formatToParts(new Date(iso));
  const part = (type: 'day' | 'month') => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('day')}.${part('month')}`;
}

export function dueLabel(iso: string, ctx: DueContext): DueLabel {
  const today = localDay(ctx.now, ctx.timeZone);
  const day = localDay(iso, ctx.timeZone);
  const time = timeOf(iso, ctx);
  if (day === today) return { kind: 'today', time };
  if (day === addDays(today, 1)) return { kind: 'tomorrow', time };
  if (day === addDays(today, -1)) return { kind: 'yesterday', time };
  const date = dateOf(iso, ctx);
  const [dd = '1', mm = '1'] = date.split('.');
  return { kind: 'date', date, day: Number(dd), month: Number(mm), time };
}

/** Kunlar farqi kompaniya zonasidagi kalendar bo'yicha (`YYYY-MM-DD` satrlari). */
function dayDiff(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function dueRelative(iso: string, ctx: DueContext): DueRelative | null {
  const diffMin = Math.round((new Date(iso).getTime() - ctx.now.getTime()) / 60_000);
  const today = localDay(ctx.now, ctx.timeZone);
  const day = localDay(iso, ctx.timeZone);
  if (diffMin < 0) {
    const all = -diffMin;
    if (all < 60) return { kind: 'agoMin', m: all };
    const h = Math.floor(all / 60);
    if (h >= 24) return { kind: 'agoDays', d: Math.max(1, dayDiff(day, today)) };
    if (h >= 10) return { kind: 'agoHour', h };
    const m = all % 60;
    return m ? { kind: 'agoHourMin', h, m } : { kind: 'agoHour', h };
  }
  if (day === today) {
    if (diffMin < 60) return { kind: 'inMin', m: diffMin };
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return m ? { kind: 'leftHourMin', h, m } : { kind: 'leftHour', h };
  }
  const d = dayDiff(today, day);
  return d >= 2 ? { kind: 'inDays', d } : null;
}

/** Muddati bo'yicha qaysi ustun (3.6.2): server bergan `now` va `tomorrowStartsAt` bo'yicha. */
export function columnOf(
  dueAt: string,
  bounds: { now: string; tomorrowStartsAt: string },
): TaskColumn {
  const due = new Date(dueAt).getTime();
  if (due < new Date(bounds.now).getTime()) return 'overdue';
  if (due < new Date(bounds.tomorrowStartsAt).getTime()) return 'today';
  return 'upcoming';
}

/** «Ko'chirish» tezkor tanlovlari (menyu va ustunga tashlash). */
export const DUE_PRESETS = ['today', 'tomorrow', 'in3days', 'nextWeek'] as const;
export type DuePreset = (typeof DUE_PRESETS)[number];

const PRESET_DAYS: Record<Exclude<DuePreset, 'today'>, number> = {
  tomorrow: 1,
  in3days: 3,
  nextWeek: 7,
};

/**
 * Tezkor muddat: kun + standart vaqt (`tasks.defaultDueTime`) kompaniya zonasida. «Bugun»da vaqt
 * o'tib ketgan bo'lsa — hozirdan 1 soat keyin, lekin bugundan chiqib ketmaydi.
 */
export function presetDueAt(
  preset: DuePreset,
  o: { now: Date; timeZone: string; defaultTime: string },
): string {
  const today = localDay(o.now, o.timeZone);
  if (preset !== 'today') {
    const at = zonedToUtc(addDays(today, PRESET_DAYS[preset]), o.defaultTime, o.timeZone);
    return (at ?? o.now).toISOString();
  }
  const at = zonedToUtc(today, o.defaultTime, o.timeZone);
  if (at && at.getTime() > o.now.getTime()) return at.toISOString();
  const nextDay = zonedToUtc(addDays(today, 1), '00:00', o.timeZone);
  // Daqiqaga yaxlitlanadi: forma daqiqa aniqligida, soniyali muddat keyin «o'zgargan» bo'lib qolardi (D-09).
  const soon = Math.floor(o.now.getTime() / 60_000) * 60_000 + 3_600_000;
  const cap = nextDay ? nextDay.getTime() - 60_000 : soon;
  return new Date(Math.min(soon, cap)).toISOString();
}

/** Yangi vazifa standart muddati: bugun `defaultTime`, o'tib ketgan bo'lsa — ertaga. */
export function defaultDueAt(o: { now: Date; timeZone: string; defaultTime: string }): string {
  const today = localDay(o.now, o.timeZone);
  const at = zonedToUtc(today, o.defaultTime, o.timeZone);
  if (at && at.getTime() > o.now.getTime()) return at.toISOString();
  return (zonedToUtc(addDays(today, 1), o.defaultTime, o.timeZone) ?? o.now).toISOString();
}
