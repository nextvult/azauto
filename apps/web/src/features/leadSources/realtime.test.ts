import { describe, expect, it, vi } from 'vitest';
import type { ServerEvents } from '@/realtime/events';
import type * as Registry from '@/realtime/registry';
import type { RealtimeContext, RealtimeHandlers } from '@/realtime/registry';
import { leadSourceKeys } from './keys';

const registered: RealtimeHandlers[] = [];
const off = vi.fn();
vi.mock('@/realtime/registry', async (importOriginal) => ({
  ...(await importOriginal<typeof Registry>()),
  registerRealtimeHandlers: (h: RealtimeHandlers) => {
    registered.push(h);
    return off;
  },
}));

describe('registerLeadSourcesRealtime (F.6.2)', () => {
  it("form.submitted → lid manbalari ro'yxati bekor (arizalar soni, oxirgi ariza)", async () => {
    const { registerLeadSourcesRealtime } = await import('./realtime');
    const unregister = registerLeadSourcesRealtime();
    const handler = registered[0]?.['form.submitted'];
    expect(handler).toBeTypeOf('function');
    const invalidate = vi.fn();
    const payload = { clientId: 'c', dealId: null } as unknown as ServerEvents['form.submitted'];
    const ctx = { invalidate } as unknown as RealtimeContext;
    handler!(payload, ctx);
    expect(invalidate).toHaveBeenCalledWith(leadSourceKeys.all);
    unregister();
    expect(off).toHaveBeenCalled();
  });
});
