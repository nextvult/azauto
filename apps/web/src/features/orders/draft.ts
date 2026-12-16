/** «Yangi buyurtma» formasi holati va tovar tanlash qoidalari (sof funksiyalar) + qoralama saqlash. */
import { sessionStore } from '@/lib/storage';
import {
  autoCash,
  invalidPayFields,
  paidWithoutCash,
  parseAmount,
  parseUsdCents,
  paymentState,
  usdToSom,
  type PaymentField,
  type PaymentFields,
  type PaymentState,
} from './calc';
import type { Catalog, Order, OrderMode, OrderPayment, Product } from './types';

export type CartLine = { id: string; qty: number };

/** Qidiruvdan tanlangan haqiqiy mijoz (`GET /clients`). */
export type PickedClient = {
  id: string;
  number: number;
  name: string;
  phone: string;
  ownerName: string | null;
  channel: string | null;
};

export type Draft = {
  client: PickedClient | null;
  /** Mijoz qidiruvi ochiqmi («Almashtirish»). */
  searching: boolean;
  vehicleId: string | null;
  /** Tanlangan model plitkasi (`null` — barcha tovarlar). */
  tile: string | null;
  /** Optom: model plitkalari ko'rinadimi («Marka bo'yicha»). */
  showModels: boolean;
  q: string;
  brand: string;
  quality: string;
  cart: CartLine[];
  warehouse: string;
  comment: string;
  pay: PaymentFields;
  /** Dona: naqd qo'lda kiritilganmi (aks holda qolgan summa avtomatik). */
  cashManual: boolean;
  firmName: string;
};

export const EMPTY_PAY: PaymentFields = {
  usd: '',
  cash: '',
  card: '',
  click: '',
  transfer: '',
  firm: '',
};

export function initialDraft(mode: OrderMode, catalog: Catalog): Draft {
  return {
    client: null,
    searching: true,
    vehicleId: null,
    tile: mode === 'retail' ? (catalog.models[0]?.model ?? null) : null,
    showModels: mode === 'retail',
    q: '',
    brand: '',
    quality: '',
    cart: [],
    warehouse: catalog.warehouses[0]?.name ?? '',
    comment: '',
    pay: EMPTY_PAY,
    cashManual: false,
    firmName: '',
  };
}

/** Mashina modeli matnida plitka modeli bormi («Chevrolet Cobalt» ↔ «Cobalt»). */
export function sameModel(vehicleModel: string, tile: string): boolean {
  return vehicleModel.toLowerCase().includes(tile.toLowerCase());
}

export function fits(p: Product, model: string | null): boolean {
  return !!model && p.models.some((m) => sameModel(m, model));
}

/**
 * Natijalar (maket 07): qidiruv yozilganda model cheklovi ishlamaydi; brend va sifat — qo'shimcha
 * filtr. Tartib: avval mos (`fitModel`), keyin omborda borlari.
 */
export function pickProducts(
  products: readonly Product[],
  mode: OrderMode,
  f: Pick<Draft, 'tile' | 'q' | 'brand' | 'quality'>,
  fitModel: string | null,
): Product[] {
  const words = f.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = products.filter((p) => {
    if (p.mode !== mode) return false;
    if (f.brand && p.brand !== f.brand) return false;
    if (f.quality && p.quality !== f.quality) return false;
    if (words.length) {
      const hay = [p.name, p.brand, p.code, p.quality, ...p.models].join(' ').toLowerCase();
      return words.every((w) => hay.includes(w));
    }
    return !f.tile || fits(p, f.tile);
  });
  const stockOf = (p: Product) => Object.values(p.stock).some((n) => n > 0);
  return list
    .map((p, i) => ({ p, i }))
    .sort(
      (a, b) =>
        Number(fits(b.p, fitModel)) - Number(fits(a.p, fitModel)) ||
        Number(stockOf(b.p)) - Number(stockOf(a.p)) ||
        a.i - b.i,
    )
    .map((x) => x.p);
}

export type DraftTotals = {
  total: number;
  pieces: number;
  kinds: number;
  /** Naqd maydonida ko'rinadigan qiymat (dona, avtomatik bo'lsa hisoblangan). */
  cashShown: string;
  paid: number;
  state: PaymentState;
  /** Ortiqcha (over) yoki to'lanmagan (discount/debt) farq. */
  diff: number;
  /** Noto'g'ri yozilgan to'lov maydonlari (bo'lsa saqlab bo'lmaydi). */
  invalid: PaymentField[];
};

export function draftTotals(
  d: Draft,
  mode: OrderMode,
  byId: ReadonlyMap<string, Product>,
  rate: number,
  formatSum: (n: number) => string,
): DraftTotals {
  const total = d.cart.reduce((s, l) => s + (byId.get(l.id)?.price ?? 0) * l.qty, 0);
  const pieces = d.cart.reduce((s, l) => s + l.qty, 0);
  const auto = mode === 'retail' && !d.cashManual;
  const autoValue = autoCash(total, d.pay, rate);
  const cashShown = auto ? (autoValue > 0 ? formatSum(autoValue) : '') : d.pay.cash;
  // Hammasi butun so'm: avtomatik naqd aniq qolgan summa, `paid === total` (F-01).
  const paid = paidWithoutCash(d.pay, rate) + parseAmount(cashShown);
  return {
    total,
    pieces,
    kinds: d.cart.length,
    cashShown,
    paid,
    state: paymentState(total, paid, mode),
    diff: Math.abs(total - paid),
    invalid: invalidPayFields(d.pay, cashShown),
  };
}

/** Kiritilgan to'lovlardan buyurtma to'lovlari (nol bo'lmaganlari). */
export function draftPayments(d: Draft, cash: string, rate: number): OrderPayment[] {
  const out: OrderPayment[] = [];
  const usd = usdToSom(parseUsdCents(d.pay.usd), rate);
  if (usd) out.push({ kind: 'usd', amount: usd });
  const add = (kind: OrderPayment['kind'], v: string, extra?: Partial<OrderPayment>) => {
    const n = parseAmount(v);
    if (n) out.push({ kind, amount: n, ...extra });
  };
  add('cash', cash);
  add('card', d.pay.card);
  add('click', d.pay.click);
  add('transfer', d.pay.transfer);
  add('firm', d.pay.firm, { firm: d.firmName });
  return out;
}

/** `YYYY-MM-DDTHH:mm` (mahalliy vaqt). */
export function localStamp(now = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}T${p(now.getHours())}:${p(now.getMinutes())}`;
}

export type BuildOrderInput = {
  id: string;
  mode: OrderMode;
  draft: Draft;
  cash: string;
  rate: number;
  byId: ReadonlyMap<string, Product>;
  vehicle: string;
  seller: string;
};

export function buildOrder({
  id,
  mode,
  draft: d,
  cash,
  rate,
  byId,
  vehicle,
  seller,
}: BuildOrderInput): Order {
  const client = d.client;
  return {
    id,
    mode,
    createdAt: localStamp(),
    warehouse: d.warehouse,
    client: {
      name: client?.name ?? '',
      phone: client?.phone ?? '',
      ...(client ? { id: client.id } : {}),
    },
    vehicle,
    seller,
    items: d.cart.flatMap((l) => {
      const p = byId.get(l.id);
      return p ? [{ name: `${p.name} ${p.brand} ${p.code}`, qty: l.qty, price: p.price }] : [];
    }),
    payments: draftPayments(d, cash, rate),
    status: 'inProgress',
    delivery: { state: 'pickup' },
    ...(d.comment.trim() ? { comment: d.comment.trim() } : {}),
  };
}

/** «M1203 20» qatorlari → [kod, soni]; soni yo'q bo'lsa 1. */
export function parsePastedList(text: string): { code: string; qty: number }[] {
  return text
    .split(/\n|;/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = /^(\S+)(?:\s+[x×*]?\s*(\d+))?/i.exec(line);
      return { code: m?.[1] ?? line, qty: Math.max(1, Number(m?.[2] ?? 1)) };
    });
}

// ─── Qoralamani saqlash (bosqichlar orasida va F5 da yo'qolmasin) ───────────────────────────────
// `sessionStore` (faqat shu tab, xodimga bog'langan); saqlangach, bekor qilinganda yoki sessiya
// tugaganda o'chiriladi.

export type SavedDraft = { mode: OrderMode; drafts: Record<OrderMode, Draft> };

function isDraft(v: unknown): v is Draft {
  if (!v || typeof v !== 'object') return false;
  const d = v as Partial<Draft>;
  return Array.isArray(d.cart) && typeof d.q === 'string' && !!d.pay && typeof d.pay === 'object';
}

export function loadSavedDraft(userId: string | null): SavedDraft | null {
  if (!userId) return null;
  const v = sessionStore.getOrderDraft(userId) as Partial<SavedDraft> | null;
  if (!v || (v.mode !== 'retail' && v.mode !== 'wholesale')) return null;
  if (!isDraft(v.drafts?.retail) || !isDraft(v.drafts.wholesale)) return null;
  return { mode: v.mode, drafts: v.drafts };
}

export function saveDraft(userId: string | null, v: SavedDraft): void {
  if (userId) sessionStore.setOrderDraft(userId, v);
}

export function clearSavedDraft(): void {
  sessionStore.clearOrderDraft();
}

/** Yangi buyurtma bosqichlari: 1 Mijoz → 2 Tovarlar → 3 Tarkib va ombor → 4 To'lov → 5 Tasdiq. */
export const ORDER_STEPS = [1, 2, 3, 4, 5] as const;
export type OrderStep = (typeof ORDER_STEPS)[number];

export type StepChecks = { client: boolean; cart: boolean; warehouse: boolean; payment: boolean };

/** Har bosqich to'ldirilganmi (shu bosqichdan keyingisiga o'tish mumkinmi). */
export function stepDone(step: OrderStep, c: StepChecks): boolean {
  switch (step) {
    case 1:
      return c.client;
    case 2:
      return c.cart;
    case 3:
      return c.cart && c.warehouse;
    case 4:
      return c.payment;
    case 5:
      return false;
  }
}

/** Ochish mumkin bo'lgan eng katta bosqich: oldingi hamma bosqich to'ldirilgan bo'lishi shart. */
export function maxReachableStep(c: StepChecks): OrderStep {
  let s: OrderStep = 1;
  for (const step of ORDER_STEPS) {
    if (step === 5 || !stepDone(step, c)) return s;
    s = (step + 1) as OrderStep;
  }
  return s;
}
