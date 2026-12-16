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
    current: readonly number[];
    previous: readonly number[];
    /** Oldingi davr nomi (legend). */
    previousLabel: Localized;
    /** X o'qi izohi. */
    axisLabel: Localized;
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

const LEADS = [24, 27, 31, 29, 35, 32, 20, 24, 28, 33, 30, 36, 28, 22, 13];
const SOLD = [5, 6, 8, 7, 9, 8, 3, 5, 7, 9, 8, 10, 6, 4, 1];
const REVENUE = [8.4, 9.7, 11.2, 10.3, 12.9, 11.8, 7.6, 8.9, 10.5, 12.1, 11.4, 13.6, 9.8, 6.9, 2.5];

export const DEMO_REPORT: AnalyticsReport = {
  today: '2026-12-15',
  updatedAt: '14:30',
  staff: [
    { id: 'dy', name: 'Dilnoza Yusupova' },
    { id: 'nq', name: 'Nodira Qodirova' },
    { id: 'me', name: 'Madina Ergasheva' },
    { id: 'br', name: 'Bekzod Rahimov' },
    { id: 'sa', name: 'Sardor Aliyev' },
  ],
  kpi: {
    leads: { value: 412, previous: 378, deltaPct: 9, spark: LEADS },
    sold: { value: 96, previous: 81, deltaPct: 19, spark: SOLD },
    conversion: { value: 23, previous: 21, deltaPt: 1.9 },
    revenue: {
      value: 147_626_000,
      previous: 131_480_000,
      deltaPct: 12,
      spark: REVENUE,
      orders: 118,
      avgCheck: 1_251_000,
      avgCheckDeltaPct: -0.6,
    },
  },
  insights: [
    {
      tone: 'good',
      icon: 'trendUp',
      label: L('Manbalar', 'Источники'),
      text: L(
        "**Qo'ng'iroq eng yaxshi sotadi (31%).** Instagram izoh — 41 ta murojaat, lekin 15% sotuv: javob sifati va tezligini tekshiring.",
        '**Звонки продают лучше всего (31%).** Комментарии Instagram — 41 обращение, но 15% продаж: проверьте качество и скорость ответа.',
      ),
    },
    {
      tone: 'risk',
      icon: 'warning',
      label: L('Yangi kelganlar', 'Новые'),
      text: L(
        "**6 ta murojaat hali olinmagan.** 5 daqiqada javob olsa sotuv 2–3 barobar ko'p bo'ladi.",
        '**6 обращений ещё не взяты.** При ответе за 5 минут продаж в 2–3 раза больше.',
      ),
    },
    {
      tone: 'attention',
      icon: 'percent',
      label: L('Rad etilganlar', 'Отказы'),
      text: L(
        "70 ta rad etilgan. Asosiy sabab — **«Narxi to'g'ri kelmadi» (27%)**: arzonroq muqobil taklif skripti tayyorlang.",
        '70 отказов. Главная причина — **«Не подошла цена» (27%)**: подготовьте скрипт с более дешёвой альтернативой.',
      ),
    },
    {
      tone: 'attention',
      icon: 'clock',
      label: L('Birinchi javob', 'Первый ответ'),
      text: L(
        '**Bekzod Rahimov** — birinchi javob mediana 38 daqiqa (71 ta murojaat). Maqsad: 5 daqiqagacha.',
        '**Бекзод Рахимов** — медиана первого ответа 38 минут (71 обращение). Цель: до 5 минут.',
      ),
    },
  ],
  daily: {
    current: REVENUE,
    previous: [7.9, 8.8, 9.4, 9.1, 10.8, 10.2, 6.8, 8.1, 9.0, 10.4, 9.7, 11.5, 8.9, 6.5, 4.4],
    previousLabel: L('16–30 noyabr', '16–30 ноября'),
    axisLabel: L(
      'Dekabr kunlari (15-kun — bugun, kun hali tugamagan)',
      'Дни декабря (15-е — сегодня, день ещё не закончился)',
    ),
    total: 147.6,
    previousTotal: 131.5,
    average: 9.8,
  },
  funnel: {
    total: 412,
    stages: [
      { key: 'new', name: L("Yangi so'rov", 'Новый запрос'), count: 36, sharePct: 8.7 },
      {
        key: 'car',
        name: L('Avtomobil aniqlanmoqda', 'Уточняется автомобиль'),
        count: 42,
        sharePct: 10,
      },
      { key: 'interest', name: L('Qiziqmoqda', 'Интересуется'), count: 64, sharePct: 16 },
      { key: 'price', name: L('Narx berildi', 'Цена отправлена'), count: 58, sharePct: 14 },
      { key: 'callback', name: L('Qayta aloqa', 'Повторная связь'), count: 46, sharePct: 11 },
    ],
    won: { key: 'won', name: L('Sotildi', 'Продано'), count: 96, sharePct: 23 },
    lost: { key: 'lost', name: L('Olmadi', 'Не купил'), count: 70, sharePct: 17 },
  },
  sources: [
    {
      key: 'ig',
      name: L('Instagram', 'Instagram'),
      icon: 'instagram',
      leads: 118,
      sold: 29,
      amount: 44_820_000,
    },
    {
      key: 'tg',
      name: L('Telegram', 'Telegram'),
      icon: 'telegram',
      leads: 96,
      sold: 27,
      amount: 41_250_000,
    },
    {
      key: 'call',
      name: L("Qo'ng'iroq", 'Звонок'),
      icon: 'phone',
      leads: 64,
      sold: 20,
      amount: 31_100_000,
    },
    {
      key: 'igc',
      name: L('Instagram izoh', 'Комментарий Instagram'),
      icon: 'instagram',
      leads: 41,
      sold: 6,
      amount: 8_900_000,
    },
    {
      key: 'wa',
      name: L('WhatsApp', 'WhatsApp'),
      icon: 'whatsapp',
      leads: 32,
      sold: 5,
      amount: 7_450_000,
    },
    {
      key: 'fb',
      name: L('Facebook (Messenger)', 'Facebook (Messenger)'),
      icon: 'messenger',
      leads: 27,
      sold: 3,
      amount: 4_200_000,
    },
    {
      key: 'ad',
      name: L('Reklama formasi (lid)', 'Рекламная форма (лид)'),
      icon: 'star',
      leads: 19,
      sold: 3,
      amount: 3_900_000,
    },
    {
      key: 'ref',
      name: L('Tavsiya', 'Рекомендация'),
      icon: 'user',
      leads: 8,
      sold: 3,
      amount: 6_706_000,
    },
    { key: 'unk', name: L("Noma'lum", 'Неизвестно'), icon: 'info', leads: 7, sold: 0, amount: 0 },
  ],
  reasons: [
    { key: 'price', name: L("Narxi to'g'ri kelmadi", 'Не подошла цена'), count: 19, sharePct: 27 },
    { key: 'noanswer', name: L('Javob bermadi', 'Не ответил'), count: 16, sharePct: 23 },
    {
      key: 'justprice',
      name: L("Shunchaki narx so'radi", 'Просто спросил цену'),
      count: 10,
      sharePct: 14,
    },
    {
      key: 'think',
      name: L("O'ylab ko'raman dedi", 'Сказал, что подумает'),
      count: 8,
      sharePct: 11,
    },
    { key: 'nostock', name: L("Tovar yo'q edi", 'Не было товара'), count: 7, sharePct: 10 },
    {
      key: 'elsewhere',
      name: L('Boshqa joydan oldi', 'Купил в другом месте'),
      count: 5,
      sharePct: 7.1,
    },
    {
      key: 'notneeded',
      name: L('Hozir kerak emas ekan', 'Сейчас не нужно'),
      count: 3,
      sharePct: 4.3,
    },
    { key: 'none', name: L('Sabab yozilmagan', 'Причина не указана'), count: 2, sharePct: 2.9 },
  ],
  staffRows: [
    {
      id: 'dy',
      name: 'Dilnoza Yusupova',
      leads: 118,
      sold: 34,
      firstReplyMin: 3,
      amount: 51_940_000,
    },
    {
      id: 'nq',
      name: 'Nodira Qodirova',
      leads: 104,
      sold: 27,
      firstReplyMin: 6,
      amount: 41_380_000,
    },
    {
      id: 'me',
      name: 'Madina Ergasheva',
      leads: 92,
      sold: 21,
      firstReplyMin: 4,
      amount: 33_150_000,
    },
    {
      id: 'br',
      name: 'Bekzod Rahimov',
      leads: 71,
      sold: 11,
      firstReplyMin: 38,
      amount: 15_420_000,
    },
    { id: 'sa', name: 'Sardor Aliyev', leads: 27, sold: 3, firstReplyMin: 14, amount: 5_736_000 },
  ],
  payments: [
    { key: 'cash', name: L('Naqd', 'Наличные'), amount: 58_400_000 },
    { key: 'card', name: L('Plastik', 'Карта'), amount: 36_250_000 },
    { key: 'click', name: L('Click', 'Click'), amount: 19_800_000 },
    { key: 'usd', name: L('Dollar', 'Доллар'), note: '$1 200', amount: 15_180_000 },
    { key: 'transfer', name: L("O'tkazma", 'Перевод'), amount: 11_600_000 },
    {
      key: 'firm',
      name: L('Firma orqali', 'Через фирму'),
      note: 'Avtolider MCHJ',
      amount: 5_400_000,
    },
  ],
  discounts: 1_696_000,
  usdRate: 12_650,
};

export type AnalyticsQuery = { from: string; to: string; staffId: string | null; segment: Segment };

/**
 * Hozircha namuna qaytaradi (raqamlar filtrga qarab o'zgarmaydi — maketdagidek). Haqiqiy API:
 * `api.get<AnalyticsReport>('/analytics', { query, signal })`.
 */
export function fetchAnalyticsReport(_query: AnalyticsQuery): Promise<AnalyticsReport> {
  return Promise.resolve(DEMO_REPORT);
}
