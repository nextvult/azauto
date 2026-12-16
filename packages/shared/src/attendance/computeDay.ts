/**
 * Kunlik davomat hisobi (5.9). Sof funksiya: faqat server chaqiradi, frontend o'z hisobini
 * qilmaydi (5.9.1). Vaqtlar kun boshidan (mahalliy 00:00) millisekundlarda beriladi.
 */

export const DAY_FLAGS = [
  'DAY_OFF',
  'NOT_EMPLOYED',
  'ABSENT',
  'LATE',
  'UNDERTIME',
  'AT_WORK',
  'FULL',
  'NOT_COUNTED',
  'FUTURE',
] as const;
export type DayFlag = (typeof DAY_FLAGS)[number];

export interface DayParams {
  maxGapMinutes: number;
  lateGraceMinutes: number;
  undertimeGraceMinutes: number;
}

export interface DayInput {
  /** `YYYY-MM-DD` */
  date: string;
  /** Kompaniya vaqt zonasidagi bugun. */
  today: string;
  /** Hozirgi vaqt kun boshidan (ms). Faqat `date === today` da ishlatiladi. */
  nowMs?: number;
  /** `payroll.calcStartDate` (5.2.5). */
  calcStartDate: string | null;
  /** 5.3.3: shu kuni xodim ishdami. */
  employed: boolean;
  isDayOff: boolean;
  /** Jadval boshlanishi kun boshidan (ms). */
  startMs: number;
  /** Kunlik me'yor (daqiqa). */
  normMinutes: number;
  /** Faollik daqiqalari (0–1439), 5.9.2 bo'yicha saralangan (zonadagi va zonasiz). */
  activityMinutes: Iterable<number>;
  /** O'chirilmagan belgilar (vaqt tartibida bo'lishi shart emas). */
  marks: ReadonlyArray<{ ms: number; kind: 'IN' | 'OUT' }>;
  params: DayParams;
}

export interface DayResult {
  date: string;
  firstMs: number | null;
  lastMs: number | null;
  /** Ochiq «keldi»: oxirgi belgi `IN` (5.8.4). */
  open: boolean;
  /** Oxirgi belgi `OUT` («ketdi»). */
  left: boolean;
  hasPoints: boolean;
  workedMinutes: number;
  lateMinutes: number;
  undertimeMinutes: number;
  /** «Ishda emas» kunining kam ishlangan vaqti (faqat oylik uchun, 5.9.3). */
  notEmployedMinutes: number;
  absent: boolean;
  flags: DayFlag[];
}

const MIN = 60_000;

type Point = { ms: number; t: 0 | 1 | 2 }; // 0 = faollik, 1 = IN, 2 = OUT

export function computeDay(input: DayInput): DayResult {
  const { params } = input;
  const maxGap = params.maxGapMinutes * MIN;
  const points: Point[] = [];
  for (const m of input.activityMinutes) points.push({ ms: m * MIN, t: 0 });
  const marks = [...input.marks].sort((a, b) => a.ms - b.ms);
  for (const mk of marks) points.push({ ms: mk.ms, t: mk.kind === 'IN' ? 1 : 2 });
  // Bir xil vaqtda: faollik va IN oldin, OUT keyin (OUT dan keyingi oraliq qo'shilmaydi).
  points.sort((a, b) => a.ms - b.ms || a.t - b.t);

  const isToday = input.date === input.today;
  const isPast = input.date < input.today;
  const isFuture = input.date > input.today;
  const lastMark = marks.at(-1);
  const open = lastMark?.kind === 'IN';
  const left = lastMark?.kind === 'OUT';

  let workedMs = 0;
  for (let i = 0; i + 1 < points.length; i++) {
    const p = points[i]!;
    if (p.t === 2) continue;
    const gap = points[i + 1]!.ms - p.ms;
    if (gap <= maxGap) workedMs += gap;
  }
  const last = points.at(-1);
  if (isToday && last && last.t !== 2 && input.nowMs !== undefined) {
    const gap = input.nowMs - last.ms;
    if (gap >= 0 && gap <= maxGap) workedMs += gap;
  }
  const workedMinutes = Math.floor(workedMs / MIN);
  const firstMs = points[0]?.ms ?? null;
  const lastMs = last?.ms ?? null;
  const hasPoints = points.length > 0;

  const result: DayResult = {
    date: input.date,
    firstMs,
    lastMs,
    open,
    left,
    hasPoints,
    workedMinutes,
    lateMinutes: 0,
    undertimeMinutes: 0,
    notEmployedMinutes: 0,
    absent: false,
    flags: [],
  };

  if (isFuture) {
    result.flags.push('FUTURE');
    return result;
  }
  if (isToday && hasPoints) {
    const recent =
      last !== undefined &&
      last.t !== 2 &&
      input.nowMs !== undefined &&
      input.nowMs - last.ms <= maxGap;
    if (open || recent) result.flags.push('AT_WORK');
  }
  if (input.calcStartDate && input.date < input.calcStartDate) {
    result.flags.push('NOT_COUNTED');
    return result;
  }
  if (input.isDayOff) {
    result.flags.push('DAY_OFF');
    return result;
  }
  if (!input.employed) {
    result.flags.push('NOT_EMPLOYED');
    if (isPast) result.notEmployedMinutes = input.normMinutes;
    return result;
  }

  if (firstMs !== null) {
    const k = Math.floor((firstMs - input.startMs) / MIN);
    if (k > params.lateGraceMinutes) {
      result.lateMinutes = k;
      result.flags.push('LATE');
    }
  }
  if (isPast) {
    if (!hasPoints) {
      result.absent = true;
      result.undertimeMinutes = input.normMinutes;
      result.flags.push('ABSENT', 'UNDERTIME');
    } else {
      const diff = input.normMinutes - workedMinutes;
      if (diff > params.undertimeGraceMinutes) {
        result.undertimeMinutes = diff;
        result.flags.push('UNDERTIME');
      }
      if (result.lateMinutes === 0 && result.undertimeMinutes === 0) result.flags.push('FULL');
    }
  }
  return result;
}

/** Bit satri (`'0101…'`, 1440 belgi) yoki daqiqalar to'plamidan daqiqalar ro'yxati. */
export function minutesFromBits(bits: string): number[] {
  const out: number[] = [];
  for (let i = bits.indexOf('1'); i !== -1; i = bits.indexOf('1', i + 1)) out.push(i);
  return out;
}
