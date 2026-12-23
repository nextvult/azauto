// F.6.2 (9-modul qatori): `integration.status` (`admins` xonasi) — kanal holati nishonlari va
// ulanish ro'yxatlari bekor (`['integrations']`). `telegram.staff_linked|unlinked` (9.24.1) —
// xodimlar boti bog'lanishlari ro'yxati. `telephony.ringing|ring_ended` (9.10.3) — jiringlash
// oynachasi (xotiradagi ro'yxat). `coach.call_evaluated` (9.13.2) — qo'ng'iroq ostidagi
// «🎯 Suhbat bahosi». `transcript.completed` alohida kerak emas: 2-modul `message.updated` yuboradi.
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { resetRinging, ringEnded, ringStarted } from './chat/ringing';
import { integrationsKeys } from './keys';

const all = (_p: unknown, ctx: RealtimeContext) => ctx.invalidate(integrationsKeys.root);
const links = (_p: unknown, ctx: RealtimeContext) => ctx.invalidate(integrationsKeys.telegramLinks);
const evaluated = (p: unknown, ctx: RealtimeContext) => {
  const callId = (p as { callId?: unknown } | null)?.callId;
  if (typeof callId === 'string') ctx.invalidate(integrationsKeys.callEvaluation(callId));
};

export function registerIntegrationsRealtime(): () => void {
  const off = registerRealtimeHandlers({
    'integration.status': all,
    'telegram.staff_linked': links,
    'telegram.staff_unlinked': links,
    'telephony.ringing': (p: unknown) => ringStarted(p),
    'telephony.ring_ended': (p: unknown) => ringEnded(p),
    'coach.call_evaluated': evaluated,
  });
  return () => {
    off();
    resetRinging();
  };
}
