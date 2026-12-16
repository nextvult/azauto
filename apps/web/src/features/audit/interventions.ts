import { zonedDayBoundary } from './zoned';

/**
 * «Aralashuvlar jurnali» (manba 01-4.8, 05-7.4; TZ 2.8.7): boshqa xodimning mijoziga kim, qachon,
 * qaysi sabab bilan yozgani yoki qo'ng'iroqni ko'targani. `GET /interventions` (`interventions.read`).
 * Javob shakli: apps/api/src/modules/conversations/interventions.service.ts `listInterventions`.
 */
export type InterventionKind = 'MESSAGE' | 'CALL';

export type InterventionEntry = {
  id: string;
  createdAt: string;
  /** Kompaniya zonasidagi kun (`YYYY-MM-DD`): sabab kuniga bir marta (2.8.2). */
  localDate: string;
  kind: InterventionKind;
  user: { id: string; name: string | null };
  owner: { id: string; name: string | null };
  /** Joriy segmentda topilmasa (boshqa bo'lim yoki o'chirilgan) `name` va `number` — `null`. */
  client: { id: string; name: string | null; number: number | null };
  /** Qo'ng'iroqda keyin to'ldirilishi mumkin (2.8.6) — hali berilmagan bo'lsa `null`. */
  reasonCode: string | null;
  comment: string | null;
  reasonGivenAt: string | null;
  firstMessageId: string | null;
  firstText: string | null;
  messageCount: number;
  callId: string | null;
  callDurationSec: number | null;
};

/** Backend `interventionsQuery` (packages/shared `messages.ts`). */
export type InterventionListFilters = {
  userId?: string;
  ownerId?: string;
  kind?: InterventionKind;
  from?: string;
  to?: string;
};

/** URL'dagi filtr holati (yangilashda saqlanadi). Sanalar `YYYY-MM-DD` (kompaniya zonasida). */
export type InterventionFilterState = {
  userId?: string;
  ownerId?: string;
  kind?: InterventionKind;
  from?: string;
  to?: string;
};

export const INTERVENTION_FILTER_PARAMS = [
  'userId',
  'ownerId',
  'kind',
  'from',
  'to',
] as const satisfies readonly (keyof InterventionFilterState)[];

export const INTERVENTION_KINDS = [
  'MESSAGE',
  'CALL',
] as const satisfies readonly InterventionKind[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function validDay(v: string): boolean {
  if (!DAY.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}

/** Noto'g'ri qiymatlar (uuid emas, sana emas, noma'lum tur) tashlanadi: backend 400 qaytarmasin. */
export function parseInterventionFilters(sp: URLSearchParams): InterventionFilterState {
  const out: InterventionFilterState = {};
  for (const k of ['userId', 'ownerId'] as const) {
    const v = sp.get(k);
    if (v && UUID.test(v)) out[k] = v;
  }
  const kind = sp.get('kind');
  if (kind && (INTERVENTION_KINDS as readonly string[]).includes(kind)) {
    out.kind = kind as InterventionKind;
  }
  for (const k of ['from', 'to'] as const) {
    const v = sp.get(k);
    if (v && validDay(v)) out[k] = v;
  }
  return out;
}

export function serializeInterventionFilters(f: InterventionFilterState): URLSearchParams {
  const sp = new URLSearchParams();
  for (const k of INTERVENTION_FILTER_PARAMS) {
    const v = f[k];
    if (v) sp.set(k, v);
  }
  return sp;
}

export function hasInterventionFilters(f: InterventionFilterState): boolean {
  return INTERVENTION_FILTER_PARAMS.some((k) => Boolean(f[k]));
}

/** So'rov parametrlari: sana kun chegarasi kompaniya vaqt zonasida UTC'ga aylantiriladi. */
export function toInterventionRequest(
  f: InterventionFilterState,
  timeZone: string,
): InterventionListFilters {
  const out: InterventionListFilters = {};
  if (f.userId) out.userId = f.userId;
  if (f.ownerId) out.ownerId = f.ownerId;
  if (f.kind) out.kind = f.kind;
  if (f.from) {
    const v = zonedDayBoundary(f.from, timeZone, 'start');
    if (v) out.from = v;
  }
  if (f.to) {
    const v = zonedDayBoundary(f.to, timeZone, 'end');
    if (v) out.to = v;
  }
  return out;
}
