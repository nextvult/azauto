import type { AuditListFilters } from '@/api/keys';
import { zonedDayBoundary } from './zoned';

/** URL query'dagi filtr holati (yangilashda saqlanadi). Sanalar `YYYY-MM-DD` (kompaniya zonasida). */
export type AuditFilterState = {
  actorId?: string;
  action?: string;
  entityType?: string;
  entityId?: string;
  from?: string;
  to?: string;
};

export const FILTER_PARAMS = [
  'actorId',
  'action',
  'entityType',
  'entityId',
  'from',
  'to',
] as const satisfies readonly (keyof AuditFilterState)[];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MAX_TEXT = 100;

function validDay(v: string): boolean {
  if (!DAY.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}

/** Noto'g'ri qiymatlar (uuid emas, sana emas) tashlab yuboriladi: backend 400 qaytarmasin. */
export function parseFilters(sp: URLSearchParams): AuditFilterState {
  const out: AuditFilterState = {};
  const actorId = sp.get('actorId');
  if (actorId && UUID.test(actorId)) out.actorId = actorId;
  for (const k of ['action', 'entityType', 'entityId'] as const) {
    const v = sp.get(k)?.trim();
    if (v) out[k] = v.slice(0, MAX_TEXT);
  }
  for (const k of ['from', 'to'] as const) {
    const v = sp.get(k);
    if (v && validDay(v)) out[k] = v;
  }
  return out;
}

export function serializeFilters(f: AuditFilterState): URLSearchParams {
  const sp = new URLSearchParams();
  for (const k of FILTER_PARAMS) {
    const v = f[k];
    if (v) sp.set(k, v);
  }
  return sp;
}

export function hasActiveFilters(f: AuditFilterState): boolean {
  return FILTER_PARAMS.some((k) => Boolean(f[k]));
}

/** Backend `GET /audit` parametrlari: sana kun chegarasi kompaniya vaqt zonasida UTC'ga aylantiriladi. */
export function toRequestFilters(f: AuditFilterState, timeZone: string): AuditListFilters {
  const out: AuditListFilters = {};
  if (f.actorId) out.actorId = f.actorId;
  if (f.action) out.action = f.action;
  if (f.entityType) out.entityType = f.entityType;
  if (f.entityId) out.entityId = f.entityId;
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
