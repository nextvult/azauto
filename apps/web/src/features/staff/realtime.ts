// F.6.2: 5-modul hodisalari (tz/07 5.19.1, S.4.2) → davomat, oylik va jadval keshi bekor. Hodisa
// faqat ko'ra oladigan xodimga keladi (5.16: davomat va oylik — `user:{id}` va `admins` xonalari),
// shuning uchun qo'shimcha filtr yo'q (F.6.2.3). Yopiq sahifa keshi faqat eskirgan deb belgilanadi.
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { staffKeys } from './keys';

function payroll(ctx: RealtimeContext): void {
  ctx.invalidate(staffKeys.payrollListAll);
  ctx.invalidate(staffKeys.payrollCardAll);
  ctx.invalidate(staffKeys.payrollDetailsAll);
  ctx.invalidate(staffKeys.closuresAll);
}

function attendance(ctx: RealtimeContext): void {
  ctx.invalidate(staffKeys.me);
  ctx.invalidate(staffKeys.summaryAll);
  ctx.invalidate(staffKeys.daysAll);
  ctx.invalidate(staffKeys.marksAll);
  ctx.invalidate(staffKeys.teamAll);
}

/** Jadval va dam olish kunlari: kunlik hisob (me'yor, kelmaganlik) va oylik ham o'zgaradi. */
function schedule(ctx: RealtimeContext): void {
  ctx.invalidate(staffKeys.schedulesAll);
  ctx.invalidate(staffKeys.scheduleAll);
  ctx.invalidate(staffKeys.daysOffAll);
  attendance(ctx);
  payroll(ctx);
}

export function registerStaffRealtime(): () => void {
  return registerRealtimeHandlers({
    'attendance.state': (_p, ctx) => attendance(ctx),
    'payroll.changed': (_p, ctx) => payroll(ctx),
    'schedule.changed': (_p, ctx) => schedule(ctx),
    'dayoff.changed': (_p, ctx) => schedule(ctx),
    // Bugun o'rganilgan ofis manzili (5.8.2): zona sahifasi va bugungi davomat.
    'attendance.office_learned': (_p, ctx) => {
      ctx.invalidate(staffKeys.zone);
      attendance(ctx);
    },
    // Sozlamalar (5.15.2): oylik va davomat parametrlari, zona, valyuta, vaqt zonasi.
    'settings.updated': (p, ctx) => {
      const keys = Array.isArray(p.keys) ? p.keys : [];
      if (!keys.some((k) => /^(payroll|attendance|staff)\.|^company\.(currency|timezone)/.test(k)))
        return;
      ctx.invalidate(staffKeys.settings);
      ctx.invalidate(staffKeys.zone);
      schedule(ctx);
    },
    // Kurs (4-modul): yopilmagan oy joriy kurs bilan hisoblanadi (5.12.2).
    'exchange_rate.changed': (_p, ctx) => {
      ctx.invalidate(staffKeys.rate);
      payroll(ctx);
    },
  });
}
