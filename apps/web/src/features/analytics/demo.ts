// NAMUNA MA'LUMOT (maket `qismlar/18-analitika.html`). Backendda analitika moduli hali yo'q:
// sahifa shu tiplangan namunani TanStack Query orqali oladi (`queries.ts`). Haqiqiy API paydo
// bo'lganda faqat `fetchAnalyticsReport` almashtiriladi — komponentlar shu tiplarga tayanadi.
// Kompaniyaga xos matnlar (xodim ismlari, firma nomi) faqat shu faylda.

import type { Segment } from '@azauto/shared';

/** Namunadagi erkin matn ikkala tilda. `**…**` — qalin qism. */
export type Localized = { uz: string; ru: string };

export type SparkSeries = readonly number[];

export type KpiMetric = {
  value: number;
  previous: number;
  /** O'tgan davrga nisbatan o'zgarish, % (musbat — yaxshi). */
  deltaPct: number;
  spark: SparkSeries;
};

export type InsightTone = 'good' | 'risk' | 'attention' | 'info';
export type InsightIcon = 'trendUp' | 'warning' | 'percent' | 'clock';
export type Insight = { tone: InsightTone; icon: InsightIcon; label: Localized; text: Localized };

export type FunnelStage = { key: string; name: Localized; count: number; sharePct: number };

export type SourceIcon =
  'instagram' | 'telegram' | 'phone' | 'whatsapp' | 'messenger' | 'star' | 'user' | 'info';
export type SourceRow = {
  key: string;
  name: Localized;
  icon: SourceIcon;
  leads: number;
  sold: number;
  amount: number;
};

export type ReasonRow = { key: string; name: Localized; count: number; sharePct: number };

export type StaffRow = {
  id: string;
  name: string;
  leads: number;
  sold: number;
  /** Birinchi javob mediana, daqiqa. */
  firstReplyMin: number;
  amount: number;
};

export type PaymentRow = { key: string; name: Localized; note?: string; amount: number };

export type AnalyticsReport = {
  /** Namuna «bugun»i (`YYYY-MM-DD`): davr tugmalari shundan hisoblanadi. */
  today: string;
  updatedAt: string;
  staff: readonly { id: string; name: string }[];
  kpi: {
    leads: KpiMetric;
    sold: KpiMetric;
    /** Konversiya — punktlarda o'zgarish. */
    conversion: { value: number; previous: number; deltaPt: number };
    revenue: KpiMetric & { orders: number; avgCheck: number; avgCheckDeltaPct: number };
  };
  insights: readonly Insight[];
  daily: {
    /** Har nuqta — mln so'm (1 kasr). Uzun davrda (> 62 kun) nuqta — oy. */
    current: readonly number[];
    previous: readonly number[];
    /** Nuqtalar sanasi (`YYYY-MM-DD`; oylikda — oyning birinchi kuni davr ichida). */
    days: readonly string[];
    bucket: 'day' | 'month';
    /** Oldingi (taqqoslanadigan) davr: shu uzunlikdagi, darhol oldingi kunlar. */
    previousRange: { from: string; to: string };
    total: number;
    previousTotal: number;
    average: number;
  };
  funnel: { stages: readonly FunnelStage[]; won: FunnelStage; lost: FunnelStage; total: number };
  sources: readonly SourceRow[];
  reasons: readonly ReasonRow[];
  staffRows: readonly StaffRow[];
  payments: readonly PaymentRow[];
  discounts: number;
  usdRate: number;
};

const L = (uz: string, ru: string): Localized => ({ uz, ru });

// ---------------------------------------------------------------------------------------------
// Namuna generatori: hisobot filtrga (davr, xodim, bo'lim) DETERMINISTIK javob beradi — bir xil
// filtr → bir xil raqamlar. Raqamlar kun × xodim kataklaridan yig'iladi, shuning uchun o'zaro mos:
// jami = qismlar yig'indisi (manbalar, to'lov usullari, xodimlar, voronka), foizlar 100% ga teng.
// ---------------------------------------------------------------------------------------------

/** Namunaning «bugun»i: davr tugmalari shundan hisoblanadi (barcha namuna sahifalari bilan bir xil). */
export const DEMO_TODAY = '2026-12-15';
const UPDATED_AT = '14:30';
const USD_RATE = 12_650;

const DAY_MS = 86_400_000;
const parseDay = (v: string) => new Date(`${v}T00:00:00Z`);
const toDay = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (v: string, n: number) => toDay(new Date(parseDay(v).getTime() + n * DAY_MS));
const daysBetween = (a: string, b: string) =>
  Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / DAY_MS);

/** Satrdan barqaror tasodifiy son [0, 1) (FNV-1a + mulberry32). */
function rand(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  let t = h + 0x6d2b79f5;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
}

/**
 * Butun `total` ni og'irliklar bo'yicha taqsimlash (eng katta qoldiq usuli): yig'indi aynan
 * `total`, natija deterministik. `cap` berilsa har qism undan oshmaydi (ortig'i boshqalarga).
 */
export function allocate(
  total: number,
  weights: readonly number[],
  cap?: readonly number[],
): number[] {
  const out = weights.map(() => 0);
  const room = (i: number) => (cap ? (cap[i] ?? 0) - (out[i] ?? 0) : Infinity);
  let left = Math.max(0, Math.round(total));
  // Har o'tishda yoki hammasi taqsimlanadi, yoki kamida bitta qism chegarasiga yetadi.
  for (let pass = 0; left > 0 && pass <= weights.length; pass++) {
    const active = weights.flatMap((w, i) => (w > 0 && room(i) > 0 ? [i] : []));
    if (!active.length) break;
    const sum = active.reduce((a, i) => a + (weights[i] ?? 0), 0);
    const shares = active.map((i) => ({ i, v: (left * (weights[i] ?? 0)) / sum }));
    let rest = left;
    for (const e of shares) {
      const add = Math.min(Math.floor(e.v), room(e.i));
      out[e.i] = (out[e.i] ?? 0) + add;
      rest -= add;
    }
    const byFraction = [...shares].sort(
      (a, b) => b.v - Math.floor(b.v) - (a.v - Math.floor(a.v)) || a.i - b.i,
    );
    for (const e of byFraction) {
      if (rest <= 0) break;
      if (room(e.i) > 0) {
        out[e.i] = (out[e.i] ?? 0) + 1;
        rest--;
      }
    }
    left = rest;
  }
  return out;
}

/** Ulushlar (%, `digits` kasr): yig'indisi aynan 100 (hammasi 0 bo'lsa — nollar). */
export function percentages(counts: readonly number[], digits = 1): number[] {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const scale = 10 ** digits;
  return allocate(100 * scale, counts).map((v) => v / scale);
}

type StaffProfile = {
  id: string;
  name: string;
  /** Murojaatlar ulushi (og'irlik). */
  weight: number;
  /** Sotuv konversiyasi. */
  conv: number;
  /** O'rtacha chek, so'm. */
  check: number;
  /** Birinchi javob mediana, daqiqa. */
  reply: number;
};

const STAFF: readonly StaffProfile[] = [
  { id: 'dy', name: 'Dilnoza Yusupova', weight: 118, conv: 0.29, check: 1_528_000, reply: 3 },
  { id: 'nq', name: 'Nodira Qodirova', weight: 104, conv: 0.26, check: 1_532_000, reply: 6 },
  { id: 'me', name: 'Madina Ergasheva', weight: 92, conv: 0.23, check: 1_578_000, reply: 4 },
  { id: 'br', name: 'Bekzod Rahimov', weight: 71, conv: 0.155, check: 1_402_000, reply: 38 },
  { id: 'sa', name: 'Sardor Aliyev', weight: 27, conv: 0.11, check: 1_912_000, reply: 14 },
];

/** Bo'lim: optomda murojaat kam, konversiya va chek yuqori. */
const SEGMENT_MODEL: Record<Segment, { leads: number; conv: number; check: number }> = {
  RETAIL: { leads: 1, conv: 1, check: 1 },
  WHOLESALE: { leads: 0.32, conv: 1.35, check: 3.4 },
};

/** Maketdagi dekabr kunlari (1–15) — boshqa sanalar shu atrofda tasodifiy. */
const DEC_LEADS = [24, 27, 31, 29, 35, 32, 20, 24, 28, 33, 30, 36, 28, 22, 13];

function shopLeads(day: string): number {
  if (day > DEMO_TODAY) return 0;
  const d = parseDay(day);
  let base: number;
  if (day.startsWith('2026-12-')) base = DEC_LEADS[d.getUTCDate() - 1] ?? 28;
  else {
    const weekend = d.getUTCDay() === 0 ? 0.65 : 1;
    base = Math.round((21 + rand(`leads|${day}`) * 15) * weekend);
  }
  return base;
}

type Cell = { leads: number; sold: number; lost: number; revenue: number; orders: number };

function staffCells(day: string, segment: Segment): Cell[] {
  const seg = SEGMENT_MODEL[segment];
  const leads = allocate(
    shopLeads(day) * seg.leads,
    STAFF.map((s, i) => s.weight * (0.8 + 0.4 * rand(`w|${day}|${i}`))),
  );
  return STAFF.map((s, i) => {
    const l = leads[i] ?? 0;
    const j = (k: string) => 0.75 + 0.5 * rand(`${k}|${day}|${s.id}|${segment}`);
    const sold = Math.min(l, Math.round(l * s.conv * seg.conv * j('sold')));
    const lost = Math.min(l - sold, Math.round(l * 0.17 * j('lost')));
    const orders = sold + Math.round(sold * 0.23 * j('orders'));
    const revenue = Math.round((orders * s.check * seg.check * j('check')) / 1000) * 1000;
    return { leads: l, sold, lost, revenue, orders };
  });
}

type Totals = Cell;
const ZERO: Totals = { leads: 0, sold: 0, lost: 0, revenue: 0, orders: 0 };
const add = (a: Totals, b: Cell): Totals => ({
  leads: a.leads + b.leads,
  sold: a.sold + b.sold,
  lost: a.lost + b.lost,
  revenue: a.revenue + b.revenue,
  orders: a.orders + b.orders,
});

function dayList(from: string, to: string): string[] {
  const n = daysBetween(from, to);
  return Array.from({ length: Math.max(0, n + 1) }, (_, i) => addDays(from, i));
}

/** Davr bo'yicha: kunlik jamlar va xodim jamlari (tanlangan xodim bo'lsa — faqat u). */
function collect(from: string, to: string, staffIdx: readonly number[], segment: Segment) {
  const days = dayList(from, to);
  const perDay = days.map((d) => {
    const cells = staffCells(d, segment);
    return staffIdx.reduce((a, i) => add(a, cells[i] ?? ZERO), ZERO);
  });
  const perStaff = staffIdx.map((i) =>
    days.reduce((a, d) => add(a, staffCells(d, segment)[i] ?? ZERO), ZERO),
  );
  const total = perDay.reduce(add, ZERO);
  return { days, perDay, perStaff, total };
}

const mln = (som: number) => Math.round(som / 100_000) / 10;
const pctDelta = (v: number, p: number) => (p ? Math.round(((v - p) / p) * 100) : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;

/** Uzun davr (> 62 kun) grafikda oylarga yig'iladi. */
function buckets(days: readonly string[], values: readonly number[]) {
  if (days.length <= 62) return { bucket: 'day' as const, days: [...days], values: [...values] };
  const keys: string[] = [];
  const sums: number[] = [];
  days.forEach((d, i) => {
    const k = d.slice(0, 7);
    if (keys.at(-1)?.slice(0, 7) !== k) {
      keys.push(d);
      sums.push(0);
    }
    sums[sums.length - 1] = (sums.at(-1) ?? 0) + (values[i] ?? 0);
  });
  return { bucket: 'month' as const, days: keys, values: sums };
}

const STAGES = [
  { key: 'new', name: L("Yangi so'rov", 'Новый запрос'), w: 36 },
  { key: 'car', name: L('Avtomobil aniqlanmoqda', 'Уточняется автомобиль'), w: 42 },
  { key: 'interest', name: L('Qiziqmoqda', 'Интересуется'), w: 64 },
  { key: 'price', name: L('Narx berildi', 'Цена отправлена'), w: 58 },
  { key: 'callback', name: L('Qayta aloqa', 'Повторная связь'), w: 46 },
] as const;

const SOURCES: readonly {
  key: string;
  name: Localized;
  icon: SourceIcon;
  w: number;
  conv: number;
}[] = [
  { key: 'ig', name: L('Instagram', 'Instagram'), icon: 'instagram', w: 118, conv: 0.25 },
  { key: 'tg', name: L('Telegram', 'Telegram'), icon: 'telegram', w: 96, conv: 0.28 },
  { key: 'call', name: L("Qo'ng'iroq", 'Звонок'), icon: 'phone', w: 64, conv: 0.31 },
  {
    key: 'igc',
    name: L('Instagram izoh', 'Комментарий Instagram'),
    icon: 'instagram',
    w: 41,
    conv: 0.15,
  },
  { key: 'wa', name: L('WhatsApp', 'WhatsApp'), icon: 'whatsapp', w: 32, conv: 0.16 },
  {
    key: 'fb',
    name: L('Facebook (Messenger)', 'Facebook (Messenger)'),
    icon: 'messenger',
    w: 27,
    conv: 0.11,
  },
  {
    key: 'ad',
    name: L('Reklama formasi (lid)', 'Рекламная форма (лид)'),
    icon: 'star',
    w: 19,
    conv: 0.16,
  },
  { key: 'ref', name: L('Tavsiya', 'Рекомендация'), icon: 'user', w: 8, conv: 0.38 },
  { key: 'unk', name: L("Noma'lum", 'Неизвестно'), icon: 'info', w: 7, conv: 0 },
];

const REASONS = [
  { key: 'price', name: L("Narxi to'g'ri kelmadi", 'Не подошла цена'), w: 19 },
  { key: 'noanswer', name: L('Javob bermadi', 'Не ответил'), w: 16 },
  { key: 'justprice', name: L("Shunchaki narx so'radi", 'Просто спросил цену'), w: 10 },
  { key: 'think', name: L("O'ylab ko'raman dedi", 'Сказал, что подумает'), w: 8 },
  { key: 'nostock', name: L("Tovar yo'q edi", 'Не было товара'), w: 7 },
  { key: 'elsewhere', name: L('Boshqa joydan oldi', 'Купил в другом месте'), w: 5 },
  { key: 'notneeded', name: L('Hozir kerak emas ekan', 'Сейчас не нужно'), w: 3 },
  { key: 'none', name: L('Sabab yozilmagan', 'Причина не указана'), w: 2 },
] as const;

const PAYMENTS: readonly {
  key: string;
  name: Localized;
  w: number;
  /** `usd` — dollar summasi hisoblanadi; boshqa matn — o'zi. */ note?: string;
}[] = [
  { key: 'cash', name: L('Naqd', 'Наличные'), w: 58.4 },
  { key: 'card', name: L('Plastik', 'Карта'), w: 36.25 },
  { key: 'click', name: L('Click', 'Click'), w: 19.8 },
  { key: 'usd', name: L('Dollar', 'Доллар'), w: 15.18, note: 'usd' },
  { key: 'transfer', name: L("O'tkazma", 'Перевод'), w: 11.6 },
  { key: 'firm', name: L('Firma orqali', 'Через фирму'), w: 5.4, note: 'Avtolider MCHJ' },
];

const SEG_SALT: Record<Segment, number> = { RETAIL: 0, WHOLESALE: 1 };

function insightsOf(
  r: Pick<AnalyticsReport, 'sources' | 'reasons' | 'staffRows' | 'funnel'>,
): Insight[] {
  const out: Insight[] = [];
  const conv = (s: SourceRow) => (s.leads ? Math.round((s.sold / s.leads) * 100) : 0);
  const big = r.sources.filter((s) => s.leads >= 5);
  const best = [...big].sort((a, b) => conv(b) - conv(a))[0];
  const worst = [...big].sort((a, b) => conv(a) - conv(b))[0];
  if (best && worst && best !== worst) {
    out.push({
      tone: 'good',
      icon: 'trendUp',
      label: L('Manbalar', 'Источники'),
      text: L(
        `**${best.name.uz} eng yaxshi sotadi (${conv(best)}%).** ${worst.name.uz} — ${worst.leads} ta murojaat, lekin ${conv(worst)}% sotuv: javob sifati va tezligini tekshiring.`,
        `**${best.name.ru} продаёт лучше всего (${conv(best)}%).** ${worst.name.ru} — ${worst.leads} обращений, но ${conv(worst)}% продаж: проверьте качество и скорость ответа.`,
      ),
    });
  }
  const fresh = r.funnel.stages[0]?.count ?? 0;
  if (fresh) {
    out.push({
      tone: 'risk',
      icon: 'warning',
      label: L('Yangi kelganlar', 'Новые'),
      text: L(
        `**${fresh} ta murojaat hali olinmagan.** 5 daqiqada javob olsa sotuv 2–3 barobar ko'p bo'ladi.`,
        `**${fresh} обращений ещё не взяты.** При ответе за 5 минут продаж в 2–3 раза больше.`,
      ),
    });
  }
  const top = r.reasons[0];
  if (r.funnel.lost.count && top) {
    out.push({
      tone: 'attention',
      icon: 'percent',
      label: L('Rad etilganlar', 'Отказы'),
      text: L(
        `${r.funnel.lost.count} ta rad etilgan. Asosiy sabab — **«${top.name.uz}» (${Math.round(top.sharePct)}%)**: arzonroq muqobil taklif skripti tayyorlang.`,
        `${r.funnel.lost.count} отказов. Главная причина — **«${top.name.ru}» (${Math.round(top.sharePct)}%)**: подготовьте скрипт с более дешёвой альтернативой.`,
      ),
    });
  }
  const slow = [...r.staffRows]
    .filter((s) => s.leads)
    .sort((a, b) => b.firstReplyMin - a.firstReplyMin)[0];
  if (slow) {
    const ok = slow.firstReplyMin <= 5;
    out.push({
      tone: ok ? 'info' : 'attention',
      icon: 'clock',
      label: L('Birinchi javob', 'Первый ответ'),
      text: ok
        ? L(
            `**${slow.name}** — birinchi javob mediana ${slow.firstReplyMin} daqiqa (${slow.leads} ta murojaat). Maqsad bajarilmoqda.`,
            `**${slow.name}** — медиана первого ответа ${slow.firstReplyMin} мин (${slow.leads} обращений). Цель выполняется.`,
          )
        : L(
            `**${slow.name}** — birinchi javob mediana ${slow.firstReplyMin} daqiqa (${slow.leads} ta murojaat). Maqsad: 5 daqiqagacha.`,
            `**${slow.name}** — медиана первого ответа ${slow.firstReplyMin} минут (${slow.leads} обращений). Цель: до 5 минут.`,
          ),
    });
  }
  return out;
}

export type AnalyticsQuery = { from: string; to: string; staffId: string | null; segment: Segment };

/** Namuna hisobot (sof funksiya): bir xil so'rov → bir xil raqamlar. */
export function buildAnalyticsReport(query: AnalyticsQuery): AnalyticsReport {
  const { from, to, segment } = query;
  const picked = STAFF.findIndex((s) => s.id === query.staffId);
  const staffIdx = picked >= 0 ? [picked] : STAFF.map((_, i) => i);
  const len = daysBetween(from, to) + 1;
  const prevTo = addDays(from, -1);
  const prevFrom = addDays(from, -len);

  const cur = collect(from, to, staffIdx, segment);
  const prev = collect(prevFrom, prevTo, staffIdx, segment);
  const t = cur.total;
  const p = prev.total;

  const leadsSeries = cur.perDay.map((c) => c.leads);
  const soldSeries = cur.perDay.map((c) => c.sold);
  const revSeries = cur.perDay.map((c) => mln(c.revenue));
  const curB = buckets(
    cur.days,
    cur.perDay.map((c) => c.revenue),
  );
  const prevB = buckets(
    prev.days,
    prev.perDay.map((c) => c.revenue),
  );
  const activeDays = cur.days.filter((d) => d <= DEMO_TODAY).length;

  // Voronka: ochiq bosqichlar + sotildi + olmadi = murojaatlar.
  const open = allocate(
    t.leads - t.sold - t.lost,
    STAGES.map((s) => s.w),
  );
  const funnelCounts = [...open, t.sold, t.lost];
  const funnelPct = percentages(funnelCounts);
  const stage = (key: string, name: Localized, i: number): FunnelStage => ({
    key,
    name,
    count: funnelCounts[i] ?? 0,
    sharePct: funnelPct[i] ?? 0,
  });

  // Manbalar: murojaat, sotuv (murojaatdan oshmaydi) va summa (sotuvga mutanosib).
  const salt = SEG_SALT[segment];
  const srcW = SOURCES.map((s, i) => s.w * (0.85 + 0.3 * rand(`src|${from}|${to}|${salt}|${i}`)));
  const srcLeads = allocate(t.leads, srcW);
  const srcSold = allocate(
    t.sold,
    SOURCES.map((s, i) => (srcW[i] ?? 0) * s.conv),
    srcLeads,
  );
  const srcAmount = allocate(t.revenue / 1000, srcSold).map((v) => v * 1000);
  const sources: SourceRow[] = SOURCES.map((s, i) => ({
    key: s.key,
    name: s.name,
    icon: s.icon,
    leads: srcLeads[i] ?? 0,
    sold: srcSold[i] ?? 0,
    amount: srcAmount[i] ?? 0,
  }));

  const reasonCounts = allocate(
    t.lost,
    REASONS.map((r) => r.w),
  );
  const reasonPct = percentages(reasonCounts);
  const reasons: ReasonRow[] = REASONS.map((r, i) => ({
    key: r.key,
    name: r.name,
    count: reasonCounts[i] ?? 0,
    sharePct: reasonPct[i] ?? 0,
  }));

  const payAmounts = allocate(
    t.revenue / 1000,
    PAYMENTS.map((x) => x.w),
  ).map((v) => v * 1000);
  const payments: PaymentRow[] = PAYMENTS.map((x, i) => {
    const amount = payAmounts[i] ?? 0;
    const note =
      x.note === 'usd'
        ? `$${String(Math.round(amount / USD_RATE)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`
        : x.note;
    return { key: x.key, name: x.name, amount, ...(note ? { note } : {}) };
  });

  const staffRows: StaffRow[] = staffIdx.map((i, k) => {
    const s = STAFF[i]!;
    const c = cur.perStaff[k] ?? ZERO;
    return {
      id: s.id,
      name: s.name,
      leads: c.leads,
      sold: c.sold,
      firstReplyMin: Math.max(1, Math.round(s.reply * (segment === 'WHOLESALE' ? 1.4 : 1))),
      amount: c.revenue,
    };
  });

  const conv = t.leads ? (t.sold / t.leads) * 100 : 0;
  const prevConv = p.leads ? (p.sold / p.leads) * 100 : 0;
  const avgCheck = t.orders ? Math.round(t.revenue / t.orders / 1000) * 1000 : 0;
  const prevCheck = p.orders ? p.revenue / p.orders : 0;
  const funnel = {
    total: t.leads,
    stages: STAGES.map((s, i) => stage(s.key, s.name, i)),
    won: stage('won', L('Sotildi', 'Продано'), STAGES.length),
    lost: stage('lost', L('Olmadi', 'Не купил'), STAGES.length + 1),
  };
  const report: AnalyticsReport = {
    today: DEMO_TODAY,
    updatedAt: UPDATED_AT,
    staff: STAFF.map((s) => ({ id: s.id, name: s.name })),
    kpi: {
      leads: {
        value: t.leads,
        previous: p.leads,
        deltaPct: pctDelta(t.leads, p.leads),
        spark: leadsSeries,
      },
      sold: {
        value: t.sold,
        previous: p.sold,
        deltaPct: pctDelta(t.sold, p.sold),
        spark: soldSeries,
      },
      conversion: {
        value: Math.round(conv),
        previous: Math.round(prevConv),
        deltaPt: round1(conv - prevConv),
      },
      revenue: {
        value: t.revenue,
        previous: p.revenue,
        deltaPct: pctDelta(t.revenue, p.revenue),
        spark: revSeries,
        orders: t.orders,
        avgCheck,
        avgCheckDeltaPct: prevCheck ? round1(((avgCheck - prevCheck) / prevCheck) * 100) : 0,
      },
    },
    insights: [],
    daily: {
      current: curB.values.map(mln),
      previous: prevB.values.map(mln),
      days: curB.days,
      bucket: curB.bucket,
      previousRange: { from: prevFrom, to: prevTo },
      total: mln(t.revenue),
      previousTotal: mln(p.revenue),
      average: activeDays ? mln(t.revenue / activeDays) : 0,
    },
    funnel,
    sources,
    reasons,
    staffRows,
    payments,
    discounts: Math.round((t.revenue * 0.0115) / 1000) * 1000,
    usdRate: USD_RATE,
  };
  return { ...report, insights: insightsOf(report) };
}

/** Standart filtr (shu oy, hamma xodim, dona) — skelet va testlar uchun. */
export const DEMO_REPORT: AnalyticsReport = buildAnalyticsReport({
  from: `${DEMO_TODAY.slice(0, 8)}01`,
  to: DEMO_TODAY,
  staffId: null,
  segment: 'RETAIL',
});

/**
 * Namuna (filtrga deterministik javob). Haqiqiy API:
 * `api.get<AnalyticsReport>('/analytics', { query, signal })`.
 */
export function fetchAnalyticsReport(query: AnalyticsQuery): Promise<AnalyticsReport> {
  return Promise.resolve(buildAnalyticsReport(query));
}
