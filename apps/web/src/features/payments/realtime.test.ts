import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { attachRegistry, detachRegistry, flushCoalesced } from '@/realtime/registry';
import { createMockSocket, type MockSocket } from '@/test';
import { paymentsKeys } from './keys';
import { registerPaymentsRealtime } from './realtime';

let socket: MockSocket;
let qc: QueryClient;
let off: () => void;

const LIST = paymentsKeys.list('RETAIL', {});
const ORDERS = paymentsKeys.clientOrders('WHOLESALE', 'c1');
const stale = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  qc = new QueryClient();
  setQueryClient(qc);
  socket = createMockSocket();
  attachRegistry(socket as never);
  off = registerPaymentsRealtime();
  qc.setQueryData(LIST, { pages: [], pageParams: [] });
  qc.setQueryData(ORDERS, []);
  qc.setQueryData(['orders', 'x'], []);
});
afterEach(() => {
  off();
  detachRegistry();
});

function emit(event: string, payload: unknown) {
  socket.serverEmit(event, payload);
  flushCoalesced();
}

describe('payments realtime (F.6.2)', () => {
  it.each([
    ['receipt.created', { receiptId: 'r1', clientId: 'c1', matchStatus: 'NO_ORDER' }],
    ['receipt.confirmed', { receiptId: 'r1', clientId: 'c1', orderId: null, locale: 'uz' }],
    ['receipt.updated', { receiptId: 'r1', clientId: 'c1' }],
    ['order.created', { orderId: 'o1' }],
    ['order.cancelled', { orderId: 'o1' }],
  ])("%s — to'lovlar keshi (hamma segment) bekor", (event, payload) => {
    emit(event, payload);
    expect(stale(LIST)).toBe(true);
    expect(stale(ORDERS)).toBe(true);
    expect(stale(['orders', 'x'])).toBe(false);
  });

  it("o'chirilgandan keyin hodisa ta'sir qilmaydi", () => {
    off();
    emit('receipt.created', { receiptId: 'r1', clientId: 'c1', matchStatus: 'NO_ORDER' });
    expect(stale(LIST)).toBe(false);
    off = () => {};
  });
});
