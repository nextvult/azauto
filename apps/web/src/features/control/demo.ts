// NAMUNA MA'LUMOT (maket `qismlar/19-nazorat.html`). Backendda davomat, javob tezligi, qo'ng'iroqlar,
// AI suhbat bahosi va tizim holati modullari hali yo'q: bloklar shu tiplangan namunani TanStack Query
// orqali oladi (`queries.ts`). Haqiqiy API paydo bo'lganda faqat `fetch*` funksiyalari almashtiriladi.
// Haqiqiy bloklar: «Aralashuvlar jurnali» (`GET /interventions`) va «Muddati o'tgan vazifa»
// (`GET /badges` → `tasksOverdue`). Kompaniyaga xos matnlar (ismlar, tovarlar) faqat shu faylda.

/** Namunadagi erkin matn ikkala tilda. */
export type Localized = { uz: string; ru: string };

export type Presence = 'working' | 'late' | 'absent' | 'dayOff';

export type StaffToday = {
  id: string;
  name: string;
  role: Localized;
  online: boolean;
  presence: Presence;
  /** Kechikish daqiqasi (`late`). */
  lateMin?: number;
  /** Holat ostidagi izoh («keldi 09:04»). */
  note: Localized;
  replies: number;
  /** O'rtacha javob, daqiqa; `null` — javob yo'q. */
  avgReplyMin: number | null;
  slowReplies: number;
  calls: number;
  /** Gaplashilgan vaqt, daqiqa. */
  callMin: number;
  clients: number;
  overdue: number;
  sales: number;
  /** Sotuv summasi, mln so'm. */
  salesMln: number | null;
};

export type ControlStats = {
  online: number;
  staffTotal: number;
  absent: number;
  dayOff: number;
  replies: number;
  avgReplyMin: number;
  slowReplies: number;
  calls: number;
  callMin: number;
};

export type ControlAlert = {
  id: string;
  minutes: number;
  since: string;
  client: string;
  channel: string;
  text: Localized;
  staff: string;
};

export type CoachTone = 'good' | 'normal' | 'weak';
export type CoachOutcome = 'won' | 'thinking' | 'refused';
export type CoachFeedbackKind = 'good' | 'issue' | 'tip';

export type CoachCall = {
  id: string;
  score: number;
  staff: string;
  client: string;
  time: string;
  durationSec: number;
  outcome: CoachOutcome;
  mood: Localized;
  accuracy: number;
  /** Xodim gapirgan ulush, %. */
  staffShare: number;
  feedback: readonly { kind: CoachFeedbackKind; text: Localized }[];
};

export type CoachSummary = { rated: number; average: number; good: number; weak: number };

export type SystemCheckStatus = 'ok' | 'warning';
export type SystemCheck = {
  id: string;
  status: SystemCheckStatus;
  name: Localized;
  detail: Localized;
};
export type SystemGroup = {
  id: string;
  attention?: boolean;
  name: Localized;
  hint: Localized;
  checks: readonly SystemCheck[];
};

export type IncomingCallDemo = {
  name: string;
  phone: string;
  car: string;
  last: Localized;
};

export type ControlReport = {
  /** Namuna «bugun»i (`YYYY-MM-DD`). */
  today: string;
  asOf: string;
  workHours: string;
  staffOptions: readonly { id: string; name: string }[];
  stats: ControlStats;
  staff: readonly StaffToday[];
  alerts: readonly ControlAlert[];
  coach: { summary: CoachSummary; calls: readonly CoachCall[] };
  system: { lastCheck: string; nextCheck: string; groups: readonly SystemGroup[] };
  incomingCall: IncomingCallDemo;
};

const L = (uz: string, ru: string): Localized => ({ uz, ru });
const OPERATOR = L('Operator', 'Оператор');
const WHOLESALE = L('Optom menejer', 'Менеджер опта');

export const DEMO_CONTROL: ControlReport = {
  today: '2026-12-15',
  asOf: '14:32',
  workHours: '09:00–20:00',
  staffOptions: [
    { id: 'dy', name: 'Dilnoza Yusupova' },
    { id: 'br', name: 'Bekzod Rahimov' },
    { id: 'nq', name: 'Nodira Qodirova' },
    { id: 'sa', name: 'Sardor Aliyev' },
    { id: 'on', name: 'Otabek Nazarov' },
    { id: 'me', name: 'Madina Ergasheva' },
  ],
  stats: {
    online: 4,
    staffTotal: 6,
    absent: 1,
    dayOff: 1,
    replies: 70,
    avgReplyMin: 6.1,
    slowReplies: 8,
    calls: 29,
    callMin: 98,
  },
  staff: [
    {
      id: 'dy',
      name: 'Dilnoza Yusupova',
      role: OPERATOR,
      online: true,
      presence: 'working',
      note: L('keldi 09:04', 'пришла 09:04'),
      replies: 24,
      avgReplyMin: 3.1,
      slowReplies: 0,
      calls: 11,
      callMin: 38,
      clients: 38,
      overdue: 1,
      sales: 2,
      salesMln: 1.67,
    },
    {
      id: 'br',
      name: 'Bekzod Rahimov',
      role: OPERATOR,
      online: true,
      presence: 'late',
      lateMin: 27,
      note: L('keldi 09:27', 'пришёл 09:27'),
      replies: 15,
      avgReplyMin: 14.2,
      slowReplies: 4,
      calls: 6,
      callMin: 19,
      clients: 44,
      overdue: 1,
      sales: 1,
      salesMln: 0.46,
    },
    {
      id: 'nq',
      name: 'Nodira Qodirova',
      role: OPERATOR,
      online: true,
      presence: 'working',
      note: L('keldi 08:58', 'пришла 08:58'),
      replies: 19,
      avgReplyMin: 5.8,
      slowReplies: 3,
      calls: 9,
      callMin: 27,
      clients: 31,
      overdue: 0,
      sales: 1,
      salesMln: 0.37,
    },
    {
      id: 'sa',
      name: 'Sardor Aliyev',
      role: WHOLESALE,
      online: true,
      presence: 'working',
      note: L('keldi 09:05', 'пришёл 09:05'),
      replies: 12,
      avgReplyMin: 4.9,
      slowReplies: 1,
      calls: 3,
      callMin: 14,
      clients: 22,
      overdue: 1,
      sales: 0,
      salesMln: null,
    },
    {
      id: 'on',
      name: 'Otabek Nazarov',
      role: WHOLESALE,
      online: false,
      presence: 'absent',
      note: L('ish 09:00 da boshlangan', 'работа началась в 09:00'),
      replies: 0,
      avgReplyMin: null,
      slowReplies: 0,
      calls: 0,
      callMin: 0,
      clients: 18,
      overdue: 0,
      sales: 0,
      salesMln: null,
    },
    {
      id: 'me',
      name: 'Madina Ergasheva',
      role: OPERATOR,
      online: false,
      presence: 'dayOff',
      note: L('xodim botda belgilagan', 'отметила в боте'),
      replies: 0,
      avgReplyMin: null,
      slowReplies: 0,
      calls: 0,
      callMin: 0,
      clients: 25,
      overdue: 2,
      sales: 0,
      salesMln: null,
    },
  ],
  alerts: [
    {
      id: 'a1',
      minutes: 15,
      since: '14:17',
      client: 'Nigina opa',
      channel: 'Instagram',
      text: L('«Malibu 2 uchun old kolodka bormi?»', '«Есть передние колодки на Malibu 2?»'),
      staff: 'Bekzod Rahimov',
    },
    {
      id: 'a2',
      minutes: 34,
      since: '13:58',
      client: "Ulug'bek",
      channel: 'Telegram',
      text: L('«Nexia 3 tormoz diski narxi?»', '«Сколько стоит тормозной диск на Nexia 3?»'),
      staff: 'Nodira Qodirova',
    },
  ],
  coach: {
    summary: { rated: 14, average: 76, good: 6, weak: 3 },
    calls: [
      {
        id: 'c1',
        score: 92,
        staff: 'Dilnoza Yusupova',
        client: 'Rustam Ergashev',
        time: '11:24',
        durationSec: 252,
        outcome: 'won',
        mood: L('iliq', 'тёплый'),
        accuracy: 95,
        staffShare: 46,
        feedback: [
          {
            kind: 'good',
            text: L(
              'Salomlashdi va tanishtirdi, mashina yilini aniqlab oldi',
              'Поздоровалась и представилась, уточнила год машины',
            ),
          },
          {
            kind: 'good',
            text: L(
              'Brend afzalliklarini aniq tushuntirdi, narxni asosladi',
              'Чётко объяснила преимущества бренда, обосновала цену',
            ),
          },
          {
            kind: 'issue',
            text: L(
              "Keyingi qadam aytilmadi: «Ertaga soat nechada olib ketasiz?» deb so'rash kerak edi",
              'Не назван следующий шаг: нужно было спросить «Во сколько завтра заберёте?»',
            ),
          },
          {
            kind: 'tip',
            text: L(
              "Tavsiya: har sotuvdan keyin svecha va moy filtrini qo'shib taklif qiling",
              'Совет: после каждой продажи предлагайте свечи и масляный фильтр',
            ),
          },
        ],
      },
      {
        id: 'c2',
        score: 71,
        staff: 'Nodira Qodirova',
        client: 'Anvar aka',
        time: '12:48',
        durationSec: 160,
        outcome: 'thinking',
        mood: L('neytral', 'нейтральный'),
        accuracy: 82,
        staffShare: 62,
        feedback: [
          {
            kind: 'good',
            text: L('Xushmuomala, narx haqida tez javob berdi', 'Вежлива, быстро ответила по цене'),
          },
          {
            kind: 'issue',
            text: L(
              "«Qimmat» e'tirozida muqobil (arzonroq brend) taklif qilmadi",
              'На возражение «дорого» не предложила альтернативу (более дешёвый бренд)',
            ),
          },
          {
            kind: 'issue',
            text: L(
              "Mashina yili so'ralmadi, kartada ham yo'q edi",
              'Не спросила год машины, в карточке его тоже нет',
            ),
          },
          {
            kind: 'tip',
            text: L(
              "Tavsiya: e'tirozda ikki variant (original va analog) narxini ayting",
              'Совет: при возражении называйте цену двух вариантов (оригинал и аналог)',
            ),
          },
        ],
      },
      {
        id: 'c3',
        score: 48,
        staff: 'Bekzod Rahimov',
        client: 'Nigina opa',
        time: '13:15',
        durationSec: 65,
        outcome: 'refused',
        mood: L('shoshilinch', 'торопливый'),
        accuracy: 70,
        staffShare: 71,
        feedback: [
          { kind: 'good', text: L("Qo'ng'iroqqa tez javob berdi", 'Быстро ответил на звонок') },
          {
            kind: 'issue',
            text: L(
              'Salomlashmadi, ehtiyojni aniqlamasdan narxni aytdi',
              'Не поздоровался, назвал цену, не выяснив потребность',
            ),
          },
          {
            kind: 'issue',
            text: L(
              "Mijoz gapini bo'ldi, keyingi qadam kelishilmadi",
              'Перебивал клиента, следующий шаг не согласован',
            ),
          },
          {
            kind: 'tip',
            text: L(
              "Tavsiya: avval «Qaysi mashina, necha yilgi?» deb so'rang, keyin narx ayting",
              'Совет: сначала спросите «Какая машина, какого года?», потом называйте цену',
            ),
          },
        ],
      },
    ],
  },
  system: {
    lastCheck: '14:20',
    nextCheck: '14:40',
    groups: [
      {
        id: 'attention',
        attention: true,
        name: L("E'tibor kerak", 'Требует внимания'),
        hint: L(
          "Tez orada hal qilinmasa muammo bo'ladi",
          'Если не решить в ближайшее время, будет проблема',
        ),
        checks: [
          {
            id: 'sms',
            status: 'warning',
            name: L('SMS (Eskiz) balansi', 'Баланс SMS (Eskiz)'),
            detail: L(
              "24 500 so'm qoldi · chegara 30 000 so'm",
              'Осталось 24 500 сум · порог 30 000 сум',
            ),
          },
          {
            id: 'disk',
            status: 'warning',
            name: L('Server diski', 'Диск сервера'),
            detail: L("Bo'sh joy 17% (chegara 20%)", 'Свободно 17% (порог 20%)'),
          },
        ],
      },
      {
        id: 'channels',
        name: L('Aloqa kanallari', 'Каналы связи'),
        hint: L("Mijozlar bilan yozishmalar va qo'ng'iroqlar", 'Переписка и звонки с клиентами'),
        checks: [
          {
            id: 'tg',
            status: 'ok',
            name: L('Telegram akkauntlar', 'Аккаунты Telegram'),
            detail: L('2 ta raqam ulangan', 'Подключено 2 номера'),
          },
          {
            id: 'fb',
            status: 'ok',
            name: L('Facebook forma lidlari', 'Лиды форм Facebook'),
            detail: L('Oxirgi lid 14:11 da olindi', 'Последний лид получен в 14:11'),
          },
          {
            id: 'ig',
            status: 'ok',
            name: L('Instagram va WhatsApp', 'Instagram и WhatsApp'),
            detail: L(
              'Oxirgi xabar 6 daqiqa va 22 daqiqa oldin',
              'Последнее сообщение 6 и 22 минуты назад',
            ),
          },
          {
            id: 'sim',
            status: 'ok',
            name: L('Telefon ilovalari (SIM)', 'Телефонные приложения (SIM)'),
            detail: L(
              '3 ta qurilma aloqada, oxirgisi 2 daqiqa oldin',
              '3 устройства на связи, последнее 2 минуты назад',
            ),
          },
        ],
      },
      {
        id: 'accounts',
        name: L('Hisoblar va xizmatlar', 'Счета и сервисы'),
        hint: L('Pullik tashqi xizmatlar balansi', 'Баланс платных внешних сервисов'),
        checks: [
          {
            id: 'meta',
            status: 'ok',
            name: L('Meta reklama akkauntlari', 'Рекламные аккаунты Meta'),
            detail: L("Barcha akkaunt faol, qarz yo'q", 'Все аккаунты активны, долгов нет'),
          },
          {
            id: 'do',
            status: 'ok',
            name: L('Server hisobi (DigitalOcean)', 'Счёт сервера (DigitalOcean)'),
            detail: L('Faol · shu oy sarfi $18,40', 'Активен · расход за месяц $18,40'),
          },
          {
            id: 'ai',
            status: 'ok',
            name: L('AI yordamchi hisobi', 'Счёт AI-помощника'),
            detail: L("Mablag' yetarli", 'Средств достаточно'),
          },
          {
            id: 'stt',
            status: 'ok',
            name: L('Aisha (ovoz → matn)', 'Aisha (голос → текст)'),
            detail: L('Qolgan: 1 840 daqiqa', 'Осталось: 1 840 минут'),
          },
        ],
      },
      {
        id: 'data',
        name: L("Ma'lumotlar", 'Данные'),
        hint: L('Katalog va zaxira nusxa', 'Каталог и резервная копия'),
        checks: [
          {
            id: '1c',
            status: 'ok',
            name: L('1C katalogi', 'Каталог 1C'),
            detail: L('Bugun 08:00 da yangilangan', 'Обновлён сегодня в 08:00'),
          },
          {
            id: 'backup',
            status: 'ok',
            name: L('Zaxira', 'Резервная копия'),
            detail: L(
              'Oxirgi nusxa 14:00 · 412 MB · tashqi joyga yuborilgan',
              'Последняя копия 14:00 · 412 МБ · отправлена во внешнее хранилище',
            ),
          },
        ],
      },
    ],
  },
  incomingCall: {
    name: 'Rustam Ergashev',
    phone: '+998 90 123 45 67',
    car: 'Chevrolet Cobalt, 2020',
    last: L(
      'Oxirgi murojaat: 12-dekabr · old kolodka',
      'Последнее обращение: 12 декабря · передние колодки',
    ),
  },
};

export type ControlPeriod = 'today' | 'yesterday' | 'week';
export type ControlQuery = { period: ControlPeriod | null; date: string; staffId: string | null };

/** Hozircha namuna (raqamlar filtrga qarab o'zgarmaydi — maketdagidek). */
export function fetchControlReport(_query: ControlQuery): Promise<ControlReport> {
  return Promise.resolve(DEMO_CONTROL);
}
