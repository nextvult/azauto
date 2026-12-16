import { randomInt } from 'node:crypto';
import { DELIVERY_CODE_ALPHABET } from '@azauto/shared';
import { addDays, localDate, zonedTimeToUtc } from '../../lib/time.js';
import { getCompanyTimezone } from '../settings/settings.service.js';

/** 8-modul umumiy yordamchilari: kompaniya zonasidagi kun va oy (8.2.2), yetkazish kodi. */

export interface Range {
  from: Date;
  to: Date;
}

/** Bugungi mahalliy sana (`YYYY-MM-DD`). */
export async function today(at = new Date()): Promise<string> {
  return localDate(at, await getCompanyTimezone());
}

/** `[kun 00:00, keyingi kun 00:00)` kompaniya zonasida. */
export async function dayRange(date?: string): Promise<Range & { date: string }> {
  const tz = await getCompanyTimezone();
  const d = date ?? localDate(new Date(), tz);
  return {
    date: d,
    from: zonedTimeToUtc(d, '00:00', tz),
    to: zonedTimeToUtc(addDays(d, 1), '00:00', tz),
  };
}

/** `[oy boshi 00:00, keyingi oy boshi 00:00)` kompaniya zonasida. */
export async function monthRange(month: string): Promise<Range> {
  const tz = await getCompanyTimezone();
  const [y, m] = month.split('-').map(Number) as [number, number];
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  return {
    from: zonedTimeToUtc(`${month}-01`, '00:00', tz),
    to: zonedTimeToUtc(`${next}-01`, '00:00', tz),
  };
}

/** Lahzaning kompaniya zonasidagi oyi (`YYYY-MM`). */
export async function monthOf(at: Date): Promise<string> {
  return localDate(at, await getCompanyTimezone()).slice(0, 7);
}

/** `[d-6 kun, ertaga)` va joriy oy boshidan (8.4.9 `period`). */
export async function periodRange(
  period: 'TODAY' | '7D' | 'MONTH' | 'CUSTOM',
  from?: string,
  to?: string,
): Promise<Range> {
  const tz = await getCompanyTimezone();
  const d = localDate(new Date(), tz);
  const end = zonedTimeToUtc(addDays(d, 1), '00:00', tz);
  if (period === 'TODAY') return { from: zonedTimeToUtc(d, '00:00', tz), to: end };
  if (period === '7D') return { from: zonedTimeToUtc(addDays(d, -6), '00:00', tz), to: end };
  if (period === 'MONTH')
    return { from: zonedTimeToUtc(`${d.slice(0, 7)}-01`, '00:00', tz), to: end };
  return {
    from: zonedTimeToUtc(from!, '00:00', tz),
    to: zonedTimeToUtc(addDays(to!, 1), '00:00', tz),
  };
}

/** 5 belgili kod (8.4.1): tasodifiy, `0/O/1/I/L` yo'q. */
export function newDeliveryCode(): string {
  let s = '';
  for (let i = 0; i < 5; i++) s += DELIVERY_CODE_ALPHABET[randomInt(DELIVERY_CODE_ALPHABET.length)];
  return s;
}

/** `delivery.mapUrlTemplate` (8.4.9): lat/lng bo'lmasa `null`. */
const coord = (x: unknown): string =>
  typeof x === 'number' || typeof x === 'string'
    ? String(x)
    : (x as { toString(): string }).toString();

export function mapUrlOf(template: string, lat: unknown, lng: unknown): string | null {
  if (lat === null || lat === undefined || lng === null || lng === undefined) return null;
  return template.replace('{lat}', coord(lat)).replace('{lng}', coord(lng));
}

/** Bir xil formatdagi kursor: `[sortKey ISO, id]` base64url. */
export function encodeCursor(at: Date, id: string): string {
  return Buffer.from(JSON.stringify([at.toISOString(), id])).toString('base64url');
}

export function decodeCursor(s: string | undefined): { at: Date; id: string } | null {
  if (!s) return null;
  try {
    const [at, id] = JSON.parse(Buffer.from(s, 'base64url').toString()) as [string, string];
    const d = new Date(at);
    if (Number.isNaN(d.getTime()) || typeof id !== 'string') return null;
    return { at: d, id };
  } catch {
    return null;
  }
}
