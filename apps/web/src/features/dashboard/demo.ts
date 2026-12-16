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
  openDeals: { spark: number[] };
};

/** Namuna matni ikki tilda (RU tanlanganda o'zbekcha qolmasin). */
export type DemoText = { uz: string; ru: string };

export type DemoSystemItem = {
  id: string;
  name: DemoText;
  detail: DemoText;
  status: 'ok' | 'warning';
};
export type DemoSystemGroup = {
  id: string;
  title: DemoText;
  note: DemoText;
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
  team: { rows: DemoTeamRow[] };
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
    openDeals: { spark: [44, 43, 45, 42, 41, 43, 40, 41, 42, 39] },
  },
  conversion: { percent: 18.6, delta: 1.2 },
  system: {
    checkedAt: '14:20',
    nextAt: '14:40',
    groups: [
      {
        id: 'attention',
        title: { uz: "E'tibor kerak", ru: 'Требует внимания' },
        note: {
          uz: "Tez orada hal qilinmasa muammo bo'ladi",
          ru: 'Если не решить в ближайшее время — будут проблемы',
        },
        items: [
          {
            id: 'sms',
            name: { uz: 'SMS (Eskiz) balansi', ru: 'Баланс SMS (Eskiz)' },
            detail: {
              uz: "24 500 so'm qoldi · chegara 30 000 so'm",
              ru: 'Осталось 24 500 сум · порог 30 000 сум',
            },
            status: 'warning',
          },
          {
            id: 'disk',
            name: { uz: 'Server diski', ru: 'Диск сервера' },
            detail: { uz: "Bo'sh joy 17% (chegara 20%)", ru: 'Свободно 17% (порог 20%)' },
            status: 'warning',
          },
        ],
      },
      {
        id: 'channels',
        title: { uz: 'Aloqa kanallari', ru: 'Каналы связи' },
        note: {
          uz: "Mijozlar bilan yozishmalar va qo'ng'iroqlar",
          ru: 'Переписка и звонки с клиентами',
        },
        items: [
          {
            id: 'telegram',
            name: { uz: 'Telegram akkauntlar', ru: 'Аккаунты Telegram' },
            detail: { uz: '2 ta raqam ulangan', ru: 'Подключено 2 номера' },
            status: 'ok',
          },
          {
            id: 'fbForms',
            name: { uz: 'Facebook forma lidlari', ru: 'Лиды из форм Facebook' },
            detail: { uz: 'Oxirgi lid 14:11 da olindi', ru: 'Последний лид получен в 14:11' },
            status: 'ok',
          },
          {
            id: 'igWa',
            name: { uz: 'Instagram va WhatsApp', ru: 'Instagram и WhatsApp' },
            detail: {
              uz: 'Oxirgi xabar 6 daqiqa va 22 daqiqa oldin',
              ru: 'Последнее сообщение 6 и 22 минуты назад',
            },
            status: 'ok',
          },
          {
            id: 'sim',
            name: { uz: 'Telefon ilovalari (SIM)', ru: 'Телефонные приложения (SIM)' },
            detail: {
              uz: '3 ta qurilma aloqada, oxirgisi 2 daqiqa oldin',
              ru: '3 устройства на связи, последнее 2 минуты назад',
            },
            status: 'ok',
          },
        ],
      },
      {
        id: 'accounts',
        title: { uz: 'Hisoblar va xizmatlar', ru: 'Счета и сервисы' },
        note: { uz: 'Pullik tashqi xizmatlar balansi', ru: 'Баланс платных внешних сервисов' },
        items: [
          {
            id: 'meta',
            name: { uz: 'Meta reklama akkauntlari', ru: 'Рекламные аккаунты Meta' },
            detail: {
              uz: "Barcha akkaunt faol, qarz yo'q",
              ru: 'Все аккаунты активны, долгов нет',
            },
            status: 'ok',
          },
          {
            id: 'server',
            name: { uz: 'Server hisobi (DigitalOcean)', ru: 'Счёт сервера (DigitalOcean)' },
            detail: { uz: 'Faol · shu oy sarfi $18,40', ru: 'Активен · расход за месяц $18,40' },
            status: 'ok',
          },
          {
            id: 'ai',
            name: { uz: 'AI yordamchi hisobi', ru: 'Счёт AI-помощника' },
            detail: { uz: "Mablag' yetarli", ru: 'Средств достаточно' },
            status: 'ok',
          },
          {
            id: 'aisha',
            name: { uz: 'Aisha (ovoz → matn)', ru: 'Aisha (голос → текст)' },
            detail: { uz: 'Qolgan: 1 840 daqiqa', ru: 'Осталось: 1 840 минут' },
            status: 'ok',
          },
        ],
      },
      {
        id: 'data',
        title: { uz: "Ma'lumotlar", ru: 'Данные' },
        note: { uz: 'Katalog va zaxira nusxa', ru: 'Каталог и резервная копия' },
        items: [
          {
            id: 'catalog1c',
            name: { uz: '1C katalogi', ru: 'Каталог 1С' },
            detail: { uz: 'Bugun 08:00 da yangilangan', ru: 'Обновлён сегодня в 08:00' },
            status: 'ok',
          },
          {
            id: 'backup',
            name: { uz: 'Zaxira', ru: 'Резервная копия' },
            detail: {
              uz: 'Oxirgi nusxa 14:00 · 412 MB · tashqi joyga yuborilgan',
              ru: 'Последняя копия 14:00 · 412 МБ · отправлена во внешнее хранилище',
            },
            status: 'ok',
          },
        ],
      },
    ],
  },
  team: {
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
  // To'lovlar sahifasidagi namuna cheklar bilan bir xil (bir xil mijoz, vaqt, xizmat, holat).
  checks: [
    {
      id: 'c1',
      client: 'Rustam Ergashev',
      initials: 'RE',
      time: '14:32',
      service: 'Payme',
      card: '8600 •• 0000',
      amount: 300_000,
      status: 'confirmed',
    },
    {
      id: 'c2',
      client: 'Dildora Yusupova',
      initials: 'DY',
      time: '13:58',
      service: 'Payme',
      card: '9860 •• 0000',
      amount: 460_000,
      status: 'pending',
    },
    {
      id: 'c3',
      client: 'Bekzod aka',
      initials: 'BA',
      time: '12:40',
      service: 'Uzum',
      card: '8600 •• 0000',
      amount: 600_000,
      status: 'mismatch',
    },
    {
      id: 'c4',
      client: 'Sanjar Aliyev',
      initials: 'SA',
      time: '11:15',
      service: 'Payme',
      card: '5614 •• 0000',
      amount: 860_000,
      status: 'confirmed',
    },
  ],
};
