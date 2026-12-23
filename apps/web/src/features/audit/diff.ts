/**
 * Audit tafsiloti (E-04): butun JSON o'rniga o'qiladigan «nima o'zgardi» ro'yxati.
 * Backend ro'yxatli sozlamalarni (voronka bosqichlari, mijoz maydonlari, ro'yxatlar) BUTUN massiv
 * sifatida yozadi — bu yerda ikki massiv solishtirilib, qo'shilgan / o'chirilgan / o'zgargan
 * elementlar ajratiladi. Tushunilmagan shakl uchun `null` — chaqiruvchi xom JSON ni ko'rsatadi.
 */
import { isSameValue } from '@/lib/conflict';

export type ChangeLine =
  | { kind: 'added'; label: string }
  | { kind: 'removed'; label: string }
  | { kind: 'changed'; label: string; field: string; before: unknown; after: unknown }
  /** Umumiy elementlar tartibi o'zgardi; `label` — yangi tartib. */
  | { kind: 'reordered'; label: string };

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isPrimitive = (v: unknown) => v === null || (typeof v !== 'object' && v !== undefined);

/** Element kaliti: `id`, keyin `code`, keyin `key`. Hech biri bo'lmasa — solishtirib bo'lmaydi. */
function identity(item: Obj): string | null {
  for (const k of ['id', 'code', 'key'] as const) {
    const v = item[k];
    if (typeof v === 'string' || typeof v === 'number') return `${k}:${String(v)}`;
  }
  return null;
}

/** Element nomi (o'qiladigan): `nameUz` / `name` / `label` / `title` / `code` / `value`. */
export function itemLabel(item: Obj, lang: string): string {
  const ru =
    lang.startsWith('ru') && typeof item.nameRu === 'string' && item.nameRu ? item.nameRu : null;
  for (const v of [ru, item.nameUz, item.name, item.label, item.title, item.code, item.value]) {
    if (typeof v === 'string' && v.trim() !== '') return v;
  }
  return typeof item.id === 'string' ? item.id : '?';
}

/**
 * Tartib maydoni har element qatorida ko'rsatilmaydi (bitta qo'shilsa hammasining raqami siljiydi):
 * o'rniga umumiy elementlarning nisbiy tartibi o'zgargan bo'lsa — bitta «tartib» qatori.
 */
const ORDER_KEYS = new Set(['position', 'order', 'sortOrder']);
/** Element ichida ko'rsatilmaydigan texnik maydonlar. */
const HIDDEN_KEYS = new Set(['id', 'segment', 'updatedAt', 'createdAt', 'version']);

function diffArrays(before: unknown[], after: unknown[], lang: string): ChangeLine[] | null {
  // Oddiy qiymatlar ro'yxati (viloyatlar, telefonlar): qo'shilgan va o'chirilganlar.
  if (before.every(isPrimitive) && after.every(isPrimitive)) {
    const b = before.map(String);
    const a = after.map(String);
    return [
      ...b.filter((x) => !a.includes(x)).map((label) => ({ kind: 'removed' as const, label })),
      ...a.filter((x) => !b.includes(x)).map((label) => ({ kind: 'added' as const, label })),
    ];
  }
  if (!before.every(isObj) || !after.every(isObj)) return null;
  const ids = [...before, ...after].map(identity);
  if (ids.some((id) => id === null)) return null;

  const beforeMap = new Map(before.map((x) => [identity(x), x]));
  const afterMap = new Map(after.map((x) => [identity(x), x]));
  const out: ChangeLine[] = [];
  for (const [id, item] of beforeMap) {
    if (!afterMap.has(id)) out.push({ kind: 'removed', label: itemLabel(item, lang) });
  }
  for (const [id, item] of afterMap) {
    const prev = beforeMap.get(id);
    const label = itemLabel(item, lang);
    if (!prev) {
      out.push({ kind: 'added', label });
      continue;
    }
    const keys = new Set([...Object.keys(prev), ...Object.keys(item)]);
    for (const k of keys) {
      if (HIDDEN_KEYS.has(k) || ORDER_KEYS.has(k)) continue;
      if (!isSameValue(prev[k], item[k])) {
        out.push({ kind: 'changed', label, field: k, before: prev[k], after: item[k] });
      }
    }
  }
  const common = (list: Obj[], other: Map<string | null, Obj>) =>
    list.filter((x) => other.has(identity(x))).map(identity);
  const orderBefore = common(before, afterMap);
  const orderAfter = common(after, beforeMap);
  if (!isSameValue(orderBefore, orderAfter)) {
    out.push({
      kind: 'reordered',
      label: after.map((x) => itemLabel(x, lang)).join(' → '),
    });
  }
  return out;
}

/**
 * Bitta maydonning eski → yangi qiymati murakkab (massiv/obyekt) bo'lsa — o'zgarishlar ro'yxati.
 * Oddiy qiymat yoki tushunilmagan shakl — `null` (oddiy «eski | yangi» ko'rinishi qoladi).
 */
export function describeChange(before: unknown, after: unknown, lang: string): ChangeLine[] | null {
  if (Array.isArray(before) && Array.isArray(after)) return diffArrays(before, after, lang);
  if (isObj(before) && isObj(after)) {
    const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
    const out: ChangeLine[] = [];
    for (const k of keys) {
      if (isSameValue(before[k], after[k])) continue;
      const nested = describeChange(before[k], after[k], lang);
      if (nested) out.push(...nested.map((l) => ({ ...l, label: `${k} · ${l.label}` })));
      else out.push({ kind: 'changed', label: k, field: '', before: before[k], after: after[k] });
    }
    return out;
  }
  return null;
}

/** Qisqa matn ko'rinishi: oddiy qiymat o'zi, oddiy qiymatlar massivi vergul bilan, qolgani ixcham JSON. */
export function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value) && value.every(isPrimitive)) {
    return value.length === 0 ? '—' : value.map(String).join(', ');
  }
  return JSON.stringify(value);
}
