import type { TaskColumn } from '@azauto/shared';
import { intlLocale } from '@/lib/format';
import { addDays, localDay, zonedToUtc } from './zoned';

/** Ko'rsatish yozuvi: «bugun 14:00», «ertaga 10:00», «dd.mm hh:mm» (3.6.2). */
export type DueLabel =
  | { kind: 'today'; time: string }
  | { kind: 'tomorrow'; time: string }
  | { kind: 'date'; date: string; time: string };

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
  return { kind: 'date', date: dateOf(iso, ctx), time };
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
  const soon = o.now.getTime() + 3_600_000;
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
