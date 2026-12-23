// F.6.2 (tz/12 «Keyingi modullar hodisalari»): `automation.*` → qoidalar paneli va mijoz kartasidagi
// «Avtomatika» bloki bekor; `follow_up_chain.changed` → doska kartochkasidagi zanjir qadami
// to'g'ridan-to'g'ri yoziladi (payload to'liq: status, step, nextStepAt).
import { registerRealtimeHandlers } from '@/realtime/registry';
import { automationKeys } from './keys';
import { writeChain } from './queries';

export function registerAutomationRealtime(): () => void {
  return registerRealtimeHandlers({
    'automation.rule_changed': (_p, ctx) => ctx.invalidate(automationKeys.rules),
    'automation.rule_status': (_p, ctx) => ctx.invalidate(automationKeys.rules),
    'automation.fired': (_p, ctx) => {
      ctx.invalidate(automationKeys.rules);
      ctx.invalidate(automationKeys.clients);
    },
    'follow_up_chain.changed': (p, ctx) => void writeChain(ctx.queryClient, p),
  });
}
