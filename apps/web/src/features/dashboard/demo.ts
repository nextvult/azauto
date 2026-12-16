// NAMUNA MA'LUMOT (maket 01-ish-stoli). Backendda hali API yo'q bloklar: bugungi sotuv, grafiklar,
// tizim holati, jamoa statistikasi, oxirgi buyurtmalar, chek qidiruvi. Sahifaga `useDashboardDemo()`
// (TanStack Query) orqali beriladi — API paydo bo'lganda faqat `queries.ts` dagi `queryFn` almashadi.
// Kompaniyaga xos matnlar (ism, tovar, xizmat nomlari) FAQAT shu faylda.

export type DemoTone = 'neutral' | 'success' | 'warning' | 'danger';

export type DemoKpi = {
  /** Bugungi sotuv: summa (so'm, butun) va buyurtmalar soni. */
  salesToday: { amount: number; orders: number; spark: number[] };
  /** Bugun kelgan murojaatlar soni. */
  newRequests: { today: number; spark: number[] };
  /** Ochiq bitimlar: kechagidan farq va chiziq. */
  openDeals: { deltaVsYesterday: number; spark: number[] };
};

export type DemoSystemItem = {
  name: string;
  detail: string;
  status: 'ok' | 'warning';
};
export type DemoSystemGroup = {
  title: string;
  note: string;
  items: DemoSystemItem[];
};

export type DemoTeamStats = {
  /** «Keldi» (HH:MM) va kechikish (daqiqa). */
  arrived: string;
  lateMinutes?: number;
  replies: number | null;
  calls: number;
  clients: number | null;
  /** So'm (butun) va buyurtmalar soni; `null` — sotuv yo'q lavozim. */
  sales: { amount: number; orders: number } | null;
};
export type DemoTeamRow = {
  id: string;
  name: string;
  role: string;
  presence: 'online' | 'busy' | 'offline';
  overdue: number;
  today: DemoTeamStats;
  week: DemoTeamStats;
};

export type DemoOrder = {
  id: string;
  number: string;
  client: string;
  detail: string;
  amount: number;
  status: 'inProgress' | 'delivered';
};

export type DemoCheck = {
  id: string;
  client: string;
  initials: string;
  time: string;
  service: string;
  card: string;
  amount: number;
  status: 'confirmed' | 'pending' | 'mismatch';
};

export type DashboardDemo = {
  kpi: DemoKpi;
  /** Konversiya (30 kun), foiz va o'zgarish (foiz punkti). */
  conversion: { percent: number; delta: number };
  system: { checkedAt: string; nextAt: string; groups: DemoSystemGroup[] };
  team: { todayDate: string; weekRange: string; rows: DemoTeamRow[] };
  /** Haftalik savdo: 7 kun (oxirgisi — bugun), mln so'm. */
  weeklySales: number[];
  /** Murojaat kanallari: oxirgi 7 kun. */
  channels: Array<{ key: string; label: string; count: number }>;
  recentOrders: DemoOrder[];
  checks: DemoCheck[];
};

export const DASHBOARD_DEMO: DashboardDemo = {
  kpi: {
    salesToday: { amount: 2_495_000, orders: 4, spark: [9, 12, 10, 14, 13, 16, 15, 19, 17, 22] },
    newRequests: { today: 27, spark: [4, 6, 5, 9, 7, 8, 12, 10, 14, 13] },
    openDeals: { deltaVsYesterday: -3, spark: [44, 43, 45, 42, 41, 43, 40, 41, 42, 39] },
  },
  conversion: { percent: 18.6, delta: 1.2 },
  system: {
    checkedAt: '14:20',
    nextAt: '14:40',
    groups: [
      {
        title: "E'tibor kerak",
        note: "Tez orada hal qilinmasa muammo bo'ladi",
        items: [
          {
            name: 'SMS (Eskiz) balansi',
            detail: "24 500 so'm qoldi · chegara 30 000 so'm",
            status: 'warning',
          },
          { name: 'Server diski', detail: "Bo'sh joy 17% (chegara 20%)", status: 'warning' },
        ],
      },
      {
        title: 'Aloqa kanallari',
        note: "Mijozlar bilan yozishmalar va qo'ng'iroqlar",
        items: [
          { name: 'Telegram akkauntlar', detail: '2 ta raqam ulangan', status: 'ok' },
          { name: 'Facebook forma lidlari', detail: 'Oxirgi lid 14:11 da olindi', status: 'ok' },
          {
            name: 'Instagram va WhatsApp',
            detail: 'Oxirgi xabar 6 daqiqa va 22 daqiqa oldin',
            status: 'ok',
          },
          {
            name: 'Telefon ilovalari (SIM)',
            detail: '3 ta qurilma aloqada, oxirgisi 2 daqiqa oldin',
            status: 'ok',
          },
        ],
      },
      {
        title: 'Hisoblar va xizmatlar',
        note: 'Pullik tashqi xizmatlar balansi',
        items: [
          {
            name: 'Meta reklama akkauntlari',
            detail: "Barcha akkaunt faol, qarz yo'q",
            status: 'ok',
          },
          {
            name: 'Server hisobi (DigitalOcean)',
            detail: 'Faol · shu oy sarfi $18,40',
            status: 'ok',
          },
          { name: 'AI yordamchi hisobi', detail: "Mablag' yetarli", status: 'ok' },
          { name: 'Aisha (ovoz → matn)', detail: 'Qolgan: 1 840 daqiqa', status: 'ok' },
        ],
      },
      {
        title: "Ma'lumotlar",
        note: 'Katalog va zaxira nusxa',
        items: [
          { name: '1C katalogi', detail: 'Bugun 08:00 da yangilangan', status: 'ok' },
          {
            name: 'Zaxira',
            detail: 'Oxirgi nusxa 14:00 · 412 MB · tashqi joyga yuborilgan',
            status: 'ok',
          },
        ],
      },
    ],
  },
  team: {
    todayDate: '15-dekabr',
    weekRange: '9–15-dekabr',
    rows: [
      {
        id: 'dy',
        name: 'Dilnoza Yusupova',
        role: 'Operator · Dona',
        presence: 'online',
        overdue: 1,
        today: {
          arrived: '09:04',
          replies: 24,
          calls: 11,
          clients: 38,
          sales: { amount: 1_665_000, orders: 2 },
        },
        week: {
          arrived: '09:03',
          replies: 131,
          calls: 62,
          clients: 207,
          sales: { amount: 27_800_000, orders: 21 },
        },
      },
      {
        id: 'br',
        name: 'Bekzod Rahimov',
        role: 'Operator · Dona',
        presence: 'busy',
        overdue: 1,
        today: {
          arrived: '09:27',
          lateMinutes: 27,
          replies: 15,
          calls: 6,
          clients: 44,
          sales: { amount: 460_000, orders: 1 },
        },
        week: {
          arrived: '09:11',
          replies: 103,
          calls: 41,
          clients: 232,
          sales: { amount: 17_600_000, orders: 13 },
        },
      },
      {
        id: 'nq',
        name: 'Nodira Qodirova',
        role: 'Operator · Dona',
        presence: 'online',
        overdue: 0,
        today: {
          arrived: '08:58',
          replies: 19,
          calls: 9,
          clients: 31,
          sales: { amount: 370_000, orders: 1 },
        },
        week: {
          arrived: '08:57',
          replies: 117,
          calls: 52,
          clients: 188,
          sales: { amount: 13_400_000, orders: 10 },
        },
      },
      {
        id: 'sa',
        name: 'Sardor Aliyev',
        role: 'Optom menejer',
        presence: 'online',
        overdue: 1,
        today: { arrived: '09:05', replies: 12, calls: 3, clients: 22, sales: null },
        week: { arrived: '09:04', replies: 61, calls: 18, clients: 94, sales: null },
      },
      {
        id: 'sr',
        name: 'Sardor Rahimov',
        role: 'Kuryer',
        presence: 'online',
        overdue: 0,
        today: { arrived: '08:02', replies: null, calls: 4, clients: null, sales: null },
        week: { arrived: '08:05', replies: null, calls: 21, clients: null, sales: null },
      },
      {
        id: 'ut',
        name: "Ulug'bek Tursunov",
        role: 'Usta',
        presence: 'online',
        overdue: 0,
        today: { arrived: '09:03', replies: null, calls: 0, clients: null, sales: null },
        week: { arrived: '09:02', replies: null, calls: 6, clients: null, sales: null },
      },
    ],
  },
  weeklySales: [10.5, 12.1, 11.4, 13.6, 9.8, 6.9, 2.5],
  channels: [
    { key: 'instagram', label: 'Instagram', count: 77 },
    { key: 'telegram', label: 'Telegram', count: 52 },
    { key: 'phone', label: 'Telefon', count: 29 },
    { key: 'whatsapp', label: 'WhatsApp', count: 17 },
    { key: 'other', label: 'Boshqa', count: 9 },
  ],
  recentOrders: [
    {
      id: 'z1298',
      number: 'Z1298',
      client: 'Rustam Ergashev',
      detail: 'Cobalt 2020 · kolodka, disk',
      amount: 605_000,
      status: 'inProgress',
    },
    {
      id: 'z1297',
      number: 'Z1297',
      client: 'Dildora Yusupova',
      detail: 'Gentra 2021 · filtrlar, svecha',
      amount: 460_000,
      status: 'delivered',
    },
    {
      id: 'z1296',
      number: 'Z1296',
      client: 'Bekzod aka (Chilonzor)',
      detail: 'Nexia 3 · kolodka, amortizator',
      amount: 1_060_000,
      status: 'inProgress',
    },
  ],
  checks: [
    {
      id: 'c1',
      client: 'Rustam Ergashev',
      initials: 'RE',
      time: '14:02',
      service: 'Payme',
      card: '8600 •• 4417',
      amount: 300_000,
      status: 'pending',
    },
    {
      id: 'c2',
      client: 'Malika Tursunova',
      initials: 'MT',
      time: '11:47',
      service: 'Click',
      card: '9860 •• 1022',
      amount: 300_000,
      status: 'confirmed',
    },
    {
      id: 'c3',
      client: 'Javlon Saidov',
      initials: 'JS',
      time: '10:15',
      service: 'Uzcard',
      card: '8600 •• 7781',
      amount: 460_000,
      status: 'confirmed',
    },
    {
      id: 'c4',
      client: 'Gulnora Saidova',
      initials: 'GS',
      time: '09:30',
      service: 'Payme',
      card: '9860 •• 3305',
      amount: 1_060_000,
      status: 'mismatch',
    },
  ],
};
