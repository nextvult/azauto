import type { ImportField, Product } from './types';

/**
 * Tovar importi brauzerda (namuna rejimi: serverga yuborilmaydi, natija sahifadagi ro'yxatga
 * qo'shiladi). Faqat CSV o'qiladi; Excel (`.xlsx/.xls`) backend moduli bilan keladi.
 */

export type ImportKind = 'csv' | 'excel' | 'other';

export function fileKind(name: string): ImportKind {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  if (ext === 'csv') return 'csv';
  if (ext === 'xlsx' || ext === 'xls') return 'excel';
  return 'other';
}

/** Ajratuvchi birinchi qatordan: `;` (o'zbek/rus Excel) yoki `,`. */
function delimiter(firstLine: string): string {
  const semi = firstLine.split(';').length;
  const comma = firstLine.split(',').length;
  return semi >= comma ? ';' : ',';
}

/** RFC 4180 CSV: qo'shtirnoq ichida ajratuvchi va yangi qator bo'lishi mumkin, `""` — qo'shtirnoq. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const sep = delimiter(src.split(/\r?\n/, 1)[0] ?? '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const GUESS: readonly [ImportField, RegExp][] = [
  ['wholesaleUsd', /опт|optom|wholesale|\$/i],
  ['catalogNo', /kat|катал|fmsi|catalog/i],
  ['code', /artikul|артикул|^kod|^код|code|sku/i],
  ['name', /nom|наимен|назван|name/i],
  ['brand', /brend|бренд|brand/i],
  ['price', /narx|цена|price/i],
  ['stock', /qoldiq|остат|stock|soni|кол/i],
];

/** Sarlavhaga qarab maydonni taxmin qiladi; topilmasa yoki band bo'lsa — «O'tkazib yuborish». */
export function guessFields(headers: readonly string[]): ImportField[] {
  const used = new Set<ImportField>();
  return headers.map((h) => {
    const hit = GUESS.find(([f, re]) => !used.has(f) && re.test(h.trim()));
    if (!hit) return 'skip';
    used.add(hit[0]);
    return hit[0];
  });
}

export type ImportPlan = {
  created: number;
  updated: number;
  skipped: number;
  errors: number;
  /** Fayldagi qator raqami (sarlavha — 1-qator). */
  errorRows: number[];
  /** Import qilingandan keyingi to'liq ro'yxat. */
  products: Product[];
};

function toNumber(v: string): number | null {
  const s = v.replace(/[\s\u00a0$]/g, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Quruq hisob: kod bo'sh yoki son noto'g'ri — xato qator; o'zgarishi yo'q qator — o'tkazib
 * yuboriladi; bor kod — yangilanadi; yangi kod — qo'shiladi (namuna: guruh «kolodka»).
 */
export function planImport(
  body: readonly string[][],
  map: readonly ImportField[],
  existing: readonly Product[],
  updatedLabel: string,
): ImportPlan {
  const byCode = new Map(existing.map((p) => [p.code.toLowerCase(), p]));
  const plan: ImportPlan = {
    created: 0,
    updated: 0,
    skipped: 0,
    errors: 0,
    errorRows: [],
    products: [],
  };
  const added: Product[] = [];
  const changed = new Map<string, Product>();
  const updatedKeys = new Set<string>();
  body.forEach((cells, i) => {
    const get = (f: ImportField) => {
      const idx = map.indexOf(f);
      return idx < 0 ? undefined : (cells[idx] ?? '').trim();
    };
    const code = get('code') ?? '';
    const nums = (['price', 'wholesaleUsd', 'stock'] as const).map((f) => {
      const raw = get(f);
      return raw === undefined || raw === '' ? undefined : toNumber(raw);
    });
    if (!code || nums.includes(null)) {
      plan.errors++;
      plan.errorRows.push(i + 2);
      return;
    }
    const [price, wholesaleUsd, stock] = nums as (number | undefined)[];
    const patch: Partial<Product> = {
      ...(get('name') ? { name: get('name') } : {}),
      ...(get('brand') ? { brand: get('brand') } : {}),
      ...(get('catalogNo') ? { catalogNo: get('catalogNo') } : {}),
      ...(price !== undefined ? { price } : {}),
      ...(wholesaleUsd !== undefined ? { wholesaleUsd } : {}),
      ...(stock !== undefined ? { stock: Math.trunc(stock) } : {}),
    };
    const key = code.toLowerCase();
    const prev = changed.get(key) ?? byCode.get(key);
    if (prev) {
      const next = { ...prev, ...patch };
      const same = (Object.keys(patch) as (keyof Product)[]).every((k) => prev[k] === next[k]);
      if (same) {
        plan.skipped++;
        return;
      }
      const stamped = { ...next, updated: updatedLabel };
      changed.set(key, stamped);
      const addedIdx = added.findIndex((p) => p.code.toLowerCase() === key);
      if (addedIdx >= 0) added[addedIdx] = stamped;
      else if (!updatedKeys.has(key)) {
        updatedKeys.add(key);
        plan.updated++;
      }
      return;
    }
    const created: Product = {
      code,
      name: patch.name ?? code,
      brand: patch.brand ?? '',
      group: 'pads',
      fits: '',
      stock: patch.stock ?? 0,
      price: patch.price ?? 0,
      wholesaleUsd: patch.wholesaleUsd ?? 0,
      catalogNo: patch.catalogNo ?? null,
      updated: updatedLabel,
    };
    added.push(created);
    changed.set(key, created);
    plan.created++;
  });
  plan.products = [...added, ...existing.map((p) => changed.get(p.code.toLowerCase()) ?? p)];
  return plan;
}
