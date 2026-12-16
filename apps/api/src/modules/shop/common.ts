import { addDays, localDate, zonedTimeToUtc } from '../../lib/time.js';
import { getCompanyTimezone } from '../settings/settings.service.js';

/** Do'kon yordamchilari: kompaniya zonasidagi kun va kursor. */

/** `[kun 00:00, keyingi kun 00:00)` kompaniya zonasida. */
export async function dayRange(date?: string): Promise<{ date: string; from: Date; to: Date }> {
  const tz = await getCompanyTimezone();
  const d = date ?? localDate(new Date(), tz);
  return {
    date: d,
    from: zonedTimeToUtc(d, '00:00', tz),
    to: zonedTimeToUtc(addDays(d, 1), '00:00', tz),
  };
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
