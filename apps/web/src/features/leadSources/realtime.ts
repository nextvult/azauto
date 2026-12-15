import { registerRealtimeHandlers } from '@/realtime/registry';
import { leadSourceKeys } from './keys';

/**
 * F.6.2: yangi forma arizasi manbaning «kelgan arizalar soni» va «oxirgi ariza vaqti»ni
 * o'zgartiradi (1.11.3, 5-qadam) — ro'yxat qayta olinadi (coalesce 300 ms).
 * Ulash joyi asosiy sessiyada (`src/realtime/handlers/`).
 */
export function registerLeadSourcesRealtime(): () => void {
  return registerRealtimeHandlers({
    'form.submitted': (_payload, ctx) => ctx.invalidate(leadSourceKeys.all),
  });
}
