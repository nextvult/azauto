// NAMUNA MA'LUMOT (maket 16-xodimlar). Ish jadvali, oklad, dam olish kunlari va bugungi davomat
// backendda hali yo'q. Sahifada «Namuna ma'lumot» belgisi turadi; haqiqiy API kelganda
// `queries.ts` dagi `queryFn` almashtiriladi, bu fayl o'chiriladi. Xodimlar ro'yxatining o'zi
// (ism, rol, login, telefon) — haqiqiy `GET /users` dan.

export type ScheduleRole = 'operator' | 'wholesale' | 'master' | 'courier';

export type ScheduleMember = {
  id: string;
  name: string;
  role: ScheduleRole;
  start: string;
  end: string;
  /** Kunlik me'yor, daqiqa (bo'sh — avtomatik). */
  norm: string;
  oklad: string;
  /** Dam olish kunlari (namuna oyida, kun raqami) — xodim botda belgilaydi. */
  daysOff: number[];
  /** Eski usul: har yakshanba dam (operator, optom). */
  sundayOff: boolean;
};

export type ScheduleDemo = {
  /** Namuna «bugun» (YYYY-MM-DD). */
  today: string;
  /** Dam olish kunlari ma'lum bo'lgan oy (YYYY-MM). */
  month: string;
  members: ScheduleMember[];
  /** Jamoa: bugungi davomat sanoqlari (namuna). */
  stats: {
    atWork: number;
    total: number;
    late: number;
    absent: number;
    absentName: string;
    off: number;
    offName: string;
  };
};

const m = (
  id: string,
  name: string,
  role: ScheduleRole,
  start: string,
  end: string,
  oklad: string,
  daysOff: number[],
  norm = '',
): ScheduleMember => ({
  id,
  name,
  role,
  start,
  end,
  norm,
  oklad,
  daysOff,
  sundayOff: role === 'operator' || role === 'wholesale',
});

export const STAFF_SCHEDULE_DEMO: ScheduleDemo = {
  today: '2026-12-15',
  month: '2026-12',
  members: [
    m('dilnoza', 'Dilnoza Yusupova', 'operator', '09:00', '19:00', '3 500 000', [20, 27, 21]),
    m('bekzod', 'Bekzod Rahimov', 'operator', '09:00', '19:00', '3 200 000', [22, 29]),
    m('madina', 'Madina Ergasheva', 'operator', '10:00', '19:00', '3 000 000', [15, 16, 26], '480'),
    m('nodira', 'Nodira Qodirova', 'operator', '09:00', '19:00', '3 500 000', [21, 28]),
    m('sardor', 'Sardor Aliyev', 'wholesale', '09:00', '18:00', '4 200 000', [20, 25]),
    m('otabek', 'Otabek Nazarov', 'wholesale', '09:00', '18:00', '4 000 000', [23, 30]),
    m('ulugbek', 'Ulug‘bek Tursunov', 'master', '09:00', '18:00', '0', [21, 28]),
    m('farhod', 'Farhod Sobirov', 'master', '09:00', '18:00', '0', [22, 29]),
    m('srahimov', 'Sardor Rahimov', 'courier', '09:00', '19:00', '0', [22, 27]),
    m('btursunov', 'Bekzod Tursunov', 'courier', '09:00', '19:00', '0', [24, 31]),
    m('doniyor', 'Doniyor Sodiqov', 'courier', '09:00', '19:00', '0', [23, 30]),
  ],
  stats: {
    atWork: 9,
    total: 11,
    late: 1,
    absent: 1,
    absentName: 'Otabek Nazarov',
    off: 1,
    offName: 'Madina Ergasheva',
  },
};
