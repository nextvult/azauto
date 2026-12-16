import type { Segment, StageRole } from '@azauto/shared';
import type { Tx } from '../../../lib/prisma.js';
import { isWithin, nextLocalTime, nextOpenAt, type TimeWindow } from '../../../lib/time.js';
import {
  notifyUserExternal,
  notifyUsersExternal,
  type ExternalMessage,
} from '../../notifications/external.js';
import { getStageByRole } from '../../pipeline/pipeline.service.js';
import { getSetting } from '../../settings/settings.service.js';
import '../automation.events.js';

/** Qoidalar uchun umumiy yordamchilar: ish vaqti (6.4.8), til, Telegram. */

export async function workHours(): Promise<TimeWindow> {
  return getSetting('company.workHours');
}

export async function isWorkTime(now: Date, tz: string): Promise<boolean> {
  return isWithin(await workHours(), now, tz);
}

export async function nextWorkOpen(now: Date, tz: string): Promise<Date> {
  return nextOpenAt(await workHours(), now, tz);
}

/** «Kechasi → ertasi 10:00» (`automation.nextDayDueTime`). */
export async function nextDayDue(now: Date, tz: string): Promise<Date> {
  return nextLocalTime(await getSetting('automation.nextDayDueTime'), now, tz);
}

/** Mijoz tilidagi matn: `ru` → ruscha (bo'sh bo'lsa o'zbekcha), aks holda o'zbekcha. */
export function pickLocale(locale: string, uz: string, ru: string): string {
  if (locale === 'ru') return ru.trim() ? ru : uz;
  return uz.trim() ? uz : ru;
}

export function fillTemplate(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k]! : m));
}

/** Telegram (3-modul navbati, 9-modul adapter): `tx` bilan commit'dan keyin. */
export async function tg(
  userIds: string[],
  msg: ExternalMessage,
  o: { dedupeKey?: string; tx?: Tx } = {},
): Promise<void> {
  if (!userIds.length) return;
  if (userIds.length === 1) await notifyUserExternal(userIds[0]!, msg, o);
  else await notifyUsersExternal(userIds, msg, o);
}

/** Segmentda shu rolli bosqich (1-modul `getStageByRole`, 6.16-1: nom bo'yicha emas). */
export async function stageByRole(segment: Segment, role: StageRole) {
  return getStageByRole(segment, role);
}
