// Oylik va davomat (maket 17) turlari. Backend moduli hali yo'q: ma'lumot `demo.ts` dan keladi va
// `queries.ts` orqali beriladi — haqiqiy API paydo bo'lganda faqat `queryFn` almashadi.

export type PayRole = 'operator' | 'wholesale' | 'master' | 'courier';

/** Javob kechikishi jarimasi (15+ daqiqa). `replyMin: null` — javob berilmagan. */
export type ReplyFine = { at: string; client: string; replyMin: number | null; usd: number };
/** Vazifa kechikishi jarimasi: kuniga $0.25, eng ko'pi $1.00. */
export type TaskFine = {
  task: string;
  client: string;
  due: string;
  days: number;
  open: boolean;
  usd: number;
};
/** Admin qo'lda yozgan jarima. */
export type ManualFine = { date: string; reason: string; usd: number };
/** Sotuvdan ulush kelgan buyurtma. */
export type SaleOrder = {
  no: string;
  date: string;
  paid: number;
  pct: number;
  full: number;
  brands: string;
  usd: number;
};

export type SalaryCalc = {
  kind: 'salary';
  okladSom: number;
  salesUsd: number;
  salesOrders: number;
  profitUsd: number;
  profitPct: number;
  underMin: number;
  underRate: number;
  underUsd: number;
  reply: ReplyFine[];
  tasks: TaskFine[];
  manual: ManualFine[];
  orders: SaleOrder[];
  restOrders: { count: number; usd: number };
};

export type MasterWork = { at: string; title: string; car: string; by: string; som: number };
export type MasterCalc = {
  kind: 'master';
  worksCount: number;
  worksSom: number;
  worksUsd: number;
  pendingCount: number;
  pendingSom: number;
  manual: ManualFine[];
  works: MasterWork[];
};

export type Delivery = { date: string; zone: string; som: number };
export type CourierCalc = {
  kind: 'courier';
  delivered: number;
  returned: number;
  onWay: number;
  deliveriesUsd: number;
  cashSom: number;
  manual: ManualFine[];
  deliveries: Delivery[];
};

export type PayEmployee = {
  id: string;
  name: string;
  role: PayRole;
  calc: SalaryCalc | MasterCalc | CourierCalc;
};

export type DayMark = 'ok' | 'kech' | 'yoq' | 'dam' | 'bosh';
export type AttendanceDay = {
  mark: DayMark;
  in?: string;
  out?: string;
  /** Ishlagan vaqt, daqiqa. */
  worked?: number;
  via?: 'wifi' | 'bot' | 'manual';
  late?: number;
  under?: number;
  /** Bugun: hozir ishda (ketish hali yo'q). */
  now?: boolean;
  /** Bugun: hali kelmagan. */
  notYet?: boolean;
  note?: string;
};
export type AttendanceRow = {
  id: string;
  days: AttendanceDay[];
  workedDays: number;
  planDays: number;
  workedMin: number;
  lateDays: number;
  lateMin: number;
  underMin: number;
  absent: number;
};

export type TodayStatus = 'work' | 'late' | 'off' | 'absent';
export type TodayRow = {
  id: string;
  status: TodayStatus;
  since?: string;
  forMin?: number;
  lateMin?: number;
  via?: 'wifi' | 'bot';
  /** Bot orqali kelganda do'kongacha masofa, metr. */
  distance?: number;
};

export type ClosedMonth = {
  /** `YYYY-MM` */
  month: string;
  /** Hisob boshlangan kun (oy ichida). */
  from?: number;
  usd: number;
  som: number;
  rate: number;
  closedAt?: string;
};

export type DailySale = { day: number; orders: number; usd: number; off?: boolean };

export type MonthOption = { value: string; label: string; disabled?: boolean };

export type PayrollData = {
  /** Namuna oyi (`2026-12`) va «bugun». */
  month: string;
  today: number;
  /** Namunadagi «hozir» va ish vaqti. */
  nowTime: string;
  workStart: string;
  workEnd: string;
  rate: number;
  employees: PayEmployee[];
  attendance: AttendanceRow[];
  todayRows: TodayRow[];
  closed: ClosedMonth[];
  /** «Mening oyligim» — namuna xodim. */
  me: { id: string; closed: ClosedMonth[]; daily: DailySale[] };
};
