import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { attachRegistry, detachRegistry, flushCoalesced } from '@/realtime/registry';
import { createMockSocket, type MockSocket } from '@/test';
import { automationKeys } from './keys';
import { registerAutomationRealtime } from './realtime';

let socket: MockSocket;
let qc: QueryClient;
let off: () => void;
const stale = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  qc = new QueryClient();
  setQueryClient(qc);
  socket = createMockSocket();
  attachRegistry(socket as never);
  off = registerAutomationRealtime();
  qc.setQueryData(automationKeys.rules, { items: [], integrationsMode: 'live' });
  qc.setQueryData(automationKeys.client('RETAIL', 'c1'), { firings: [], chain: null });
  qc.setQueryData(automationKeys.chain('RETAIL', 'd1'), null);
});
afterEach(() => {
  off();
  detachRegistry();
});

function emit(event: string, payload: unknown) {
  socket.serverEmit(event, payload);
  flushCoalesced();
}

describe('automation realtime (6.9.1)', () => {
  it('automation.rule_changed — qoidalar paneli bekor', () => {
    emit('automation.rule_changed', { key: 'x', enabled: false, dryRun: false, actorId: 'u' });
    expect(stale(automationKeys.rules)).toBe(true);
    expect(stale(automationKeys.client('RETAIL', 'c1'))).toBe(false);
  });

  it('automation.fired — panel va mijoz bloki bekor', () => {
    emit('automation.fired', { ruleKey: 'x' });
    expect(stale(automationKeys.rules)).toBe(true);
    expect(stale(automationKeys.client('RETAIL', 'c1'))).toBe(true);
  });

  it("follow_up_chain.changed — kartochka qadami to'g'ridan-to'g'ri yangilanadi", () => {
    emit('follow_up_chain.changed', {
      dealId: 'd1',
      clientId: 'c1',
      status: 'ACTIVE',
      step: 2,
      nextStepAt: '2026-12-24T05:00:00.000Z',
    });
    expect(qc.getQueryData(automationKeys.chain('RETAIL', 'd1'))).toMatchObject({
      step: 2,
      status: 'ACTIVE',
    });
  });

  it('follow_up_chain.changed qadamsiz — kesh bekor', () => {
    emit('follow_up_chain.changed', { dealId: 'd1', clientId: 'c1' });
    expect(stale(automationKeys.chain('RETAIL', 'd1'))).toBe(true);
  });
});
