import type {
  AttendanceDay,
  AttendanceRow,
  DayMark,
  ManualFine,
  PayrollData,
  ReplyFine,
  SaleOrder,
  TaskFine,
} from './types';

// NAMUNA MA'LUMOT (maket 17-oylik). Oylik/davomat moduli backendda hali yo'q — sahifa tuzilishi
// shu namuna ustida ishlaydi. Sahifada «Namuna ma'lumot» belgisi turadi; haqiqiy API kelganda
// `queries.ts` dagi `queryFn` almashtiriladi, bu fayl o'chiriladi.

const r = (at: string, client: string, replyMin: number | null): ReplyFine => ({
  at,
  client,
  replyMin,
  usd: 0.5,
});
const tf = (
  task: string,
  client: string,
  due: string,
  days: number,
  usd: number,
  open = false,
): TaskFine => ({ task, client, due, days, open, usd });
const mf = (date: string, reason: string, usd: number): ManualFine => ({ date, reason, usd });
const o = (
  no: string,
  date: string,
  paid: number,
  pct: number,
  full: number,
  brands: string,
  usd: number,
): SaleOrder => ({ no, date, paid, pct, full, brands, usd });

/** Kunlik davomat kodi: `ok 09:08 19:29 562 w L12 U90 N` | `dam` | `-` (hali kelmagan kun). */
function parseDays(code: string): AttendanceDay[] {
  return code.split(',').map((c) => {
    if (c === '-') return { mark: 'bosh' };
    const [mark, ...rest] = c.split(' ');
    const d: AttendanceDay = { mark: mark as DayMark };
    for (const t of rest) {
      if (/^\d\d:\d\d$/.test(t)) {
        if (d.in) d.out = t;
        else d.in = t;
      } else if (/^\d+$/.test(t)) d.worked = Number(t);
      else if (t === 'w') d.via = 'wifi';
      else if (t === 'b') d.via = 'bot';
      else if (t === 'N') d.now = true;
      else if (t === 'Y') d.notYet = true;
      else if (t.startsWith('L')) d.late = Number(t.slice(1));
      else if (t.startsWith('U')) d.under = Number(t.slice(1));
    }
    return d;
  });
}

const att = (
  id: string,
  code: string,
  s: [number, number, number, number, number, number, number],
): AttendanceRow => ({
  id,
  days: parseDays(code),
  workedDays: s[0],
  planDays: s[1],
  workedMin: s[2],
  lateDays: s[3],
  lateMin: s[4],
  underMin: s[5],
  absent: s[6],
});

export const PAYROLL_DEMO: PayrollData = {
  month: '2026-12',
  today: 15,
  nowTime: '14:20',
  workStart: '09:00',
  workEnd: '19:00',
  rate: 12650,
  employees: [
    {
      id: 'dilnoza',
      name: 'Dilnoza Yusupova',
      role: 'operator',
      calc: {
        kind: 'salary',
        okladSom: 3_500_000,
        salesUsd: 187.51,
        salesOrders: 41,
        profitUsd: 540,
        profitPct: 10,
        underMin: 187,
        underRate: 240,
        underUsd: 3.55,
        reply: [
          r('3-dek 11:20', 'Sherzod Normatov', 22),
          r('8-dek 15:05', 'Aziza Karimova', null),
          r('12-dek 10:40', 'Gulnora Ahmedova', 31),
        ],
        tasks: [
          tf(
            'Mijozga narx haqida qayta qo‘ng‘iroq qilish',
            'Otabek aka (Gentra)',
            '10-dek 09:00',
            5,
            1,
            true,
          ),
          tf('Buyurtma tafsilotini aniqlashtirish', 'Davron aka (Cobalt)', '11-dek 12:00', 2, 0.5),
          tf('Javobsiz qo‘ng‘iroq', 'Zafar Ismoilov', '5-dek 17:00', 1, 0.25),
        ],
        manual: [mf('2-dek', 'Mijozga noto‘g‘ri narx aytildi (buyurtma Z1272)', 2)],
        orders: [
          o('Z1237', '1-dek', 7_040_000, 100, 7_040_000, 'FBR 2% · MONAER 3%', 11.64),
          o('Z1236', '1-dek', 6_360_000, 100, 6_360_000, 'MOBIS 1% · FBR 2% · SWAG 0%', 8.41),
          o('Z1251', '5-dek', 4_370_000, 100, 4_370_000, 'MONAER 3% · FBR 2%', 8.37),
          o('Z1258', '9-dek', 3_596_000, 100, 3_596_000, 'SWAG 0% · MONAER 3%', 8.3),
          o('Z1260', '10-dek', 4_180_000, 100, 4_180_000, 'FBR 2% · MONAER 3% · MOBIS 1%', 8.14),
          o('Z1265', '12-dek', 8_370_000, 100, 8_370_000, 'FBR 2% · MONAER 3%', 14.54),
        ],
        restOrders: { count: 35, usd: 128.11 },
      },
    },
    {
      id: 'nodira',
      name: 'Nodira Qodirova',
      role: 'operator',
      calc: {
        kind: 'salary',
        okladSom: 3_500_000,
        salesUsd: 166.97,
        salesOrders: 37,
        profitUsd: 480,
        profitPct: 10,
        underMin: 119,
        underRate: 240,
        underUsd: 2.26,
        reply: [r('4-dek 17:54', 'Shahlo Tursunova', 19)],
        tasks: [tf('Javobsiz qo‘ng‘iroq', 'Gulnora Ahmedova', '11-dek 12:00', 1, 0.25, true)],
        manual: [],
        orders: [
          o('Z1238', '1-dek', 6_384_000, 100, 6_384_000, 'SWAG 0% · MONAER 3% · FBR 2%', 10.25),
          o('Z1242', '2-dek', 4_650_000, 100, 4_650_000, 'FBR 2% · MONAER 3%', 7.9),
          o('Z1248', '4-dek', 6_060_000, 100, 6_060_000, 'FBR 2% · MONAER 3%', 10.17),
          o('Z1247', '4-dek', 4_562_000, 100, 4_562_000, 'FBR 2% · SWAG 0% · MONAER 3%', 8.37),
          o('Z1268', '14-dek', 5_720_000, 100, 5_720_000, 'MOBIS 1% · MONAER 3% · FBR 2%', 10.21),
          o('Z1271', '15-dek', 7_056_000, 70, 10_080_000, 'FBR 2%', 11.16),
        ],
        restOrders: { count: 31, usd: 108.91 },
      },
    },
    {
      id: 'madina',
      name: 'Madina Ergasheva',
      role: 'operator',
      calc: {
        kind: 'salary',
        okladSom: 3_200_000,
        salesUsd: 115.22,
        salesOrders: 29,
        profitUsd: 410,
        profitPct: 10,
        underMin: 38,
        underRate: 219,
        underUsd: 0.66,
        reply: [r('3-dek 13:11', 'Ulug‘bek Rashidov', null)],
        tasks: [
          tf('Javobsiz qo‘ng‘iroq', 'Ulug‘bek Rashidov', '8-dek 16:00', 3, 0.75, true),
          tf('To‘lovni eslatish', 'Aziza Karimova', '9-dek 13:00', 3, 0.75, true),
          tf('Taklifni yuborish', 'Zafar Ismoilov', '11-dek 10:00', 5, 1),
        ],
        manual: [],
        orders: [
          o('Z1239', '1-dek', 3_976_000, 70, 5_680_000, 'MOBIS 1% · FBR 2%', 6.16),
          o('Z1243', '2-dek', 3_630_000, 100, 3_630_000, 'MOBIS 1% · MONAER 3%', 8.09),
          o('Z1249', '4-dek', 2_880_000, 100, 2_880_000, 'MONAER 3%', 6.83),
          o('Z1252', '5-dek', 4_440_000, 100, 4_440_000, 'MOBIS 1% · MONAER 3% · FBR 2%', 8.19),
          o('Z1270', '14-dek', 4_560_000, 100, 4_560_000, 'MOBIS 1% · FBR 2%', 6.92),
          o('Z1269', '14-dek', 3_906_000, 70, 5_580_000, 'MONAER 3% · FBR 2% · MOBIS 1%', 6.83),
        ],
        restOrders: { count: 23, usd: 72.2 },
      },
    },
    {
      id: 'bekzod',
      name: 'Bekzod Rahimov',
      role: 'operator',
      calc: {
        kind: 'salary',
        okladSom: 3_000_000,
        salesUsd: 82.14,
        salesOrders: 24,
        profitUsd: 360,
        profitPct: 10,
        underMin: 856,
        underRate: 206,
        underUsd: 13.92,
        reply: [
          r('6-dek 15:02', 'Sherzod Normatov', null),
          r('7-dek 10:56', 'Kamola Yo‘ldosheva', null),
        ],
        tasks: [tf('To‘lovni eslatish', 'Sherzod Normatov', '10-dek 16:00', 4, 1)],
        manual: [mf('7-dek', 'Mijoz bilan muloqot qoidasi buzildi', 1.5)],
        orders: [
          o('Z1241', '1-dek', 2_740_000, 100, 2_740_000, 'MONAER 3% · MOBIS 1%', 5.68),
          o('Z1240', '1-dek', 3_164_000, 70, 4_520_000, 'MONAER 3% · FBR 2%', 5.18),
          o('Z1253', '5-dek', 3_490_000, 100, 3_490_000, 'MOBIS 1% · FBR 2% · MONAER 3%', 5.76),
          o('Z1254', '5-dek', 3_430_000, 100, 3_430_000, 'FBR 2% · MOBIS 1%', 5.11),
          o('Z1255', '7-dek', 3_470_000, 100, 3_470_000, 'MOBIS 1% · MONAER 3% · FBR 2%', 5.83),
          o(
            'Z1257',
            '8-dek',
            4_060_000,
            100,
            4_060_000,
            'MONAER 3% · MOBIS 1% · SWAG 0% · FBR 2%',
            5.61,
          ),
        ],
        restOrders: { count: 18, usd: 48.97 },
      },
    },
    {
      id: 'sardor',
      name: 'Sardor Aliyev',
      role: 'wholesale',
      calc: {
        kind: 'salary',
        okladSom: 4_500_000,
        salesUsd: 195.72,
        salesOrders: 13,
        profitUsd: 1250,
        profitPct: 10,
        underMin: 68,
        underRate: 309,
        underUsd: 1.66,
        reply: [
          r('5-dek 09:06', 'Otabek aka (Gentra)', null),
          r('5-dek 09:52', 'Sherzod Normatov', null),
          r('7-dek 14:56', 'Ulug‘bek Rashidov', 21),
          r('9-dek 10:28', 'Bahodir Saidov', 34),
          r('11-dek 13:36', 'Otabek aka (Gentra)', 46),
        ],
        tasks: [
          tf('Taklifni yuborish', 'Gulnora Ahmedova', '7-dek 10:00', 1, 0.25),
          tf('Javobsiz qo‘ng‘iroq', 'Sherzod Normatov', '9-dek 14:00', 5, 1),
          tf('Mijozga qayta qo‘ng‘iroq', 'Otabek aka (Gentra)', '4-dek 12:00', 6, 1),
        ],
        manual: [],
        orders: [
          o('Z1244', '2-dek', 23_140_000, 100, 23_140_000, 'FBR 2% · MOBIS 1%', 36.25),
          o('Z1246', '3-dek', 18_040_000, 100, 18_040_000, 'MONAER 3% · MOBIS 1% · FBR 2%', 32.76),
          o('Z1256', '7-dek', 13_460_000, 100, 13_460_000, 'MONAER 3% · FBR 2%', 28.27),
          o('Z1259', '9-dek', 10_048_000, 100, 10_048_000, 'SWAG 0% · MONAER 3% · FBR 2%', 16.67),
          o('Z1261', '10-dek', 10_030_000, 100, 10_030_000, 'MONAER 3% · SWAG 0%', 19.23),
          o('Z1262', '10-dek', 8_420_000, 100, 8_420_000, 'MOBIS 1% · FBR 2% · MONAER 3%', 13.57),
        ],
        restOrders: { count: 7, usd: 48.97 },
      },
    },
    {
      id: 'otabek',
      name: 'Otabek Nazarov',
      role: 'wholesale',
      calc: {
        kind: 'salary',
        okladSom: 4_200_000,
        salesUsd: 152.94,
        salesOrders: 11,
        profitUsd: 980,
        profitPct: 10,
        underMin: 255,
        underRate: 299,
        underUsd: 6.03,
        reply: [
          r('2-dek 16:26', 'Bahodir Saidov', null),
          r('3-dek 09:12', 'Kamola Yo‘ldosheva', 35),
          r('7-dek 16:46', 'Shahlo Tursunova', null),
          r('10-dek 15:01', 'Otabek aka (Gentra)', 16),
          r('12-dek 11:32', 'Ulug‘bek Rashidov', 47),
        ],
        tasks: [],
        manual: [mf('7-dek', 'Mijoz bilan muloqot qoidasi buzildi', 1.5)],
        orders: [
          o('Z1245', '2-dek', 17_780_000, 100, 17_780_000, 'FBR 2% · MOBIS 1%', 27.08),
          o('Z1250', '4-dek', 6_570_000, 100, 6_570_000, 'MONAER 3% · SWAG 0%', 13.33),
          o('Z1263', '10-dek', 5_050_000, 100, 5_050_000, 'MONAER 3%', 11.98),
          o('Z1264', '11-dek', 16_360_000, 100, 16_360_000, 'FBR 2% · MONAER 3% · MOBIS 1%', 26.21),
          o('Z1267', '12-dek', 12_620_000, 100, 12_620_000, 'FBR 2% · MOBIS 1%', 19.62),
          o('Z1266', '12-dek', 8_930_000, 50, 17_860_000, 'FBR 2% · MOBIS 1% · MONAER 3%', 16.31),
        ],
        restOrders: { count: 5, usd: 38.41 },
      },
    },
    {
      id: 'ulugbek',
      name: 'Ulug‘bek Tursunov',
      role: 'master',
      calc: {
        kind: 'master',
        worksCount: 27,
        worksSom: 4_310_000,
        worksUsd: 340.71,
        pendingCount: 2,
        pendingSom: 110_000,
        manual: [],
        works: [
          {
            at: '11-dek 11:03',
            title: 'Amortizator almashtirish',
            car: 'Onix',
            by: 'Ulug‘bek',
            som: 250_000,
          },
          {
            at: '12-dek 12:08',
            title: 'Moy va filtr almashtirish',
            car: 'Gentra',
            by: 'Ulug‘bek',
            som: 90_000,
          },
          {
            at: '12-dek 16:17',
            title: 'Tormoz diskini almashtirish',
            car: 'Onix',
            by: 'Ulug‘bek',
            som: 180_000,
          },
          {
            at: '12-dek 13:19',
            title: 'Moy va filtr almashtirish',
            car: 'Damas',
            by: 'Ulug‘bek',
            som: 90_000,
          },
          {
            at: '14-dek 14:39',
            title: 'Orqa kolodka almashtirish',
            car: 'Onix',
            by: 'Ulug‘bek',
            som: 110_000,
          },
          {
            at: '14-dek 16:00',
            title: 'Rul uchi almashtirish',
            car: 'Damas',
            by: 'Ulug‘bek',
            som: 150_000,
          },
          {
            at: '14-dek 16:19',
            title: 'Tormoz diskini almashtirish',
            car: 'Tracker',
            by: 'Ulug‘bek',
            som: 180_000,
          },
        ],
      },
    },
    {
      id: 'srahimov',
      name: 'Sardor Rahimov',
      role: 'courier',
      calc: {
        kind: 'courier',
        delivered: 48,
        returned: 2,
        onWay: 0,
        deliveriesUsd: 112.85,
        cashSom: 412_000,
        manual: [mf('', '', 3)],
        deliveries: [
          { date: '12-dek', zone: 'Yakkasaroy', som: 25_000 },
          { date: '12-dek', zone: 'Olmazor', som: 30_000 },
          { date: '14-dek', zone: 'Mirzo Ulug‘bek', som: 30_000 },
          { date: '14-dek', zone: 'Mirzo Ulug‘bek', som: 30_000 },
          { date: '15-dek', zone: 'Chilonzor', som: 25_000 },
          { date: '15-dek', zone: 'Olmazor', som: 30_000 },
          { date: '15-dek', zone: 'Yakkasaroy', som: 25_000 },
        ],
      },
    },
  ],
  attendance: [
    att(
      'dilnoza',
      'ok 09:08 19:29 562 w,ok 09:09 19:31 562 w,ok 08:56 17:19 450 w U90,ok 08:52 19:05 554 w,ok 08:56 19:33 577 w,dam,kech 09:12 18:55 522 w L12,kech 09:25 19:17 537 w L25,ok 09:00 19:22 569 w,ok 08:59 19:15 563 w,ok 09:01 19:12 555 w,kech 09:29 19:05 523 w L29,dam,ok 09:03 17:53 478 w U62,ok 09:04 w N,-,-,-,-,dam,-,-,-,-,-,-,dam,-,-,-,-',
      [12, 12, 6452, 3, 66, 187, 0],
    ),
    att(
      'nodira',
      'ok 09:00 18:45 533 w,ok 09:04 19:02 544 w,ok 08:59 18:54 534 w,ok 08:51 17:41 472 w U68,dam,kech 09:31 19:02 519 w L31,kech 09:12 19:22 556 w L12,ok 09:02 19:35 576 w,ok 09:00 19:00 539 w,kech 09:26 19:10 523 w L26,ok 08:56 18:51 535 w,dam,ok 09:07 18:47 527 w U13,kech 09:12 19:16 548 w L12,ok 08:58 w N,-,-,-,dam,-,-,-,-,-,-,dam,-,-,-,-,-',
      [12, 12, 6406, 4, 81, 119, 0],
    ),
    att(
      'madina',
      'ok 08:53 19:22 567 w,ok 09:02 19:30 575 w,ok 09:05 18:58 535 w,ok 09:04 19:31 575 w,kech 09:13 19:03 528 w L13,dam,ok 09:09 19:20 550 w,ok 09:07 19:12 547 w,kech 09:11 19:38 570 w L11,kech 09:29 19:00 514 w L29,ok 08:51 19:37 591 w,ok 09:00 19:12 550 w,dam,ok 08:52 19:25 578 w,dam,-,-,-,-,dam,-,-,-,-,-,-,dam,-,-,-,-',
      [12, 12, 6680, 3, 53, 38, 0],
    ),
    att(
      'bekzod',
      'ok 08:58 19:37 581 w,ok 09:00 19:04 543 w,kech 09:18 19:33 563 w L18,dam,ok 08:55 19:26 574 w,kech 09:31 19:17 534 w L31,kech 09:29 17:28 424 w L29,kech 09:22 18:48 506 w L22,yoq U540,ok 08:54 17:54 486 w U54,dam,kech 09:21 18:41 499 w L21,ok 09:04 19:34 578 w,ok 08:55 17:36 469 w U71,kech 09:27 w L27 N,-,-,dam,-,-,-,-,-,-,dam,-,-,-,-,-,-',
      [11, 12, 5757, 5, 121, 856, 1],
    ),
    att(
      'sardor',
      'ok 08:57 19:25 569 w,ok 09:07 19:09 550 w,ok 08:52 19:02 556 w,ok 08:52 19:03 556 w,ok 08:58 19:02 544 w,dam,ok 09:01 19:05 552 w,ok 08:55 17:45 472 w U68,ok 08:58 18:49 539 w,ok 09:06 19:02 535 w,ok 08:58 18:45 535 w,ok 08:54 18:43 530 w,dam,ok 09:08 18:55 535 w,ok 09:05 w N,-,-,-,-,dam,-,-,-,-,-,-,dam,-,-,-,-',
      [12, 12, 6473, 0, 0, 68, 0],
    ),
    att(
      'otabek',
      'dam,kech 09:24 19:06 526 w L24,ok 09:04 18:57 538 w,ok 08:56 18:50 535 w,kech 09:32 17:25 415 w L32,ok 09:09 17:43 460 w U80,ok 09:02 19:24 563 w,dam,ok 08:58 19:23 567 w,ok 09:02 19:15 561 w,ok 09:05 18:41 522 w U18,ok 08:56 19:27 569 w,ok 09:03 18:56 532 w,ok 08:57 18:41 522 w U18,yoq Y,-,-,-,-,-,-,dam,-,-,-,-,-,-,dam,-,-',
      [12, 12, 6310, 2, 56, 255, 0],
    ),
    att(
      'ulugbek',
      'ok 08:51 18:49 543 b,ok 08:57 19:18 566 b,ok 09:07 19:32 566 b,ok 09:02 18:42 523 b U17,ok 09:03 18:52 535 b,dam,ok 09:04 18:46 520 b U20,kech 09:30 18:55 505 b L30,ok 09:09 17:23 436 b U104,kech 09:14 18:58 530 b L14,ok 09:06 19:18 555 b,ok 08:54 19:19 570 b,dam,ok 09:05 19:00 539 b,ok 09:03 b N,-,-,-,-,dam,-,-,-,-,-,-,dam,-,-,-,-',
      [12, 12, 6388, 2, 44, 176, 0],
    ),
    att(
      'srahimov',
      'ok 09:05 17:12 435 b U105,ok 08:57 18:59 549 b,ok 08:52 19:02 554 b,ok 08:57 19:20 568 b,ok 08:56 17:11 436 b U104,dam,ok 09:09 19:15 549 b,ok 09:01 18:48 529 b U11,ok 09:08 19:16 554 b,kech 09:25 19:22 538 b L25,ok 08:54 19:15 563 b,ok 08:57 18:56 546 b,dam,ok 08:56 17:47 470 b U70,ok 08:02 b N,-,-,-,-,dam,-,-,-,-,-,-,dam,-,-,-,-',
      [12, 12, 6291, 1, 25, 290, 0],
    ),
  ],
  todayRows: [
    { id: 'dilnoza', status: 'work', since: '09:04', forMin: 316, via: 'wifi' },
    { id: 'nodira', status: 'work', since: '08:58', forMin: 322, via: 'wifi' },
    { id: 'madina', status: 'off' },
    { id: 'bekzod', status: 'late', since: '09:27', forMin: 293, lateMin: 27, via: 'wifi' },
    { id: 'sardor', status: 'work', since: '09:05', forMin: 315, via: 'wifi' },
    { id: 'otabek', status: 'absent' },
    { id: 'ulugbek', status: 'work', since: '09:03', forMin: 317, via: 'bot', distance: 41 },
    { id: 'srahimov', status: 'work', since: '08:02', forMin: 378, via: 'bot', distance: 28 },
  ],
  closed: [
    {
      month: '2026-11',
      from: 4,
      usd: 2962.4,
      som: 37_400_300,
      rate: 12625,
      closedAt: '1-dek 10:12',
    },
  ],
  me: {
    id: 'dilnoza',
    closed: [{ month: '2026-11', usd: 412.18, som: 5_203_772, rate: 12625 }],
    daily: [
      { day: 1, orders: 5, usd: 30.17 },
      { day: 2, orders: 0, usd: 0 },
      { day: 3, orders: 4, usd: 16.21 },
      { day: 4, orders: 4, usd: 8.27 },
      { day: 5, orders: 5, usd: 24.13 },
      { day: 6, orders: 0, usd: 0, off: true },
      { day: 7, orders: 4, usd: 19.34 },
      { day: 8, orders: 3, usd: 9.66 },
      { day: 9, orders: 3, usd: 20.4 },
      { day: 10, orders: 4, usd: 12.99 },
      { day: 11, orders: 2, usd: 8.25 },
      { day: 12, orders: 2, usd: 18.4 },
      { day: 13, orders: 0, usd: 0, off: true },
      { day: 14, orders: 1, usd: 2.17 },
      { day: 15, orders: 4, usd: 17.55 },
    ],
  },
};

/** Oy tanlagich (maket): joriy va o'tgan oylar, ajratgich, keyingi oylar. */
export const PAYROLL_MONTHS = [
  '2026-12',
  '2026-11',
  '2026-10',
  '2026-09',
  '2026-08',
  '2026-07',
  '2026-06',
  '2026-05',
  '2026-04',
  '2026-03',
  '2026-02',
  '2026-01',
  null,
  '2027-01',
  '2027-02',
  '2027-03',
] as const;
