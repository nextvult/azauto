import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { attachRegistry, detachRegistry, flushCoalesced } from '@/realtime/registry';
import { createMockSocket, type MockSocket } from '@/test';
import { shopKeys } from './keys';
import { registerShopRealtime } from './realtime';

let socket: MockSocket;
let qc: QueryClient;
let off: () => void;
const LIST = shopKeys.orders('WHOLESALE', {});
const stale = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  qc = new QueryClient();
  setQueryClient(qc);
  socket = createMockSocket();
  attachRegistry(socket as never);
  off = registerShopRealtime();
  qc.setQueryData(LIST, { pages: [], pageParams: [] });
  qc.setQueryData(['orders', 'x'], []);
});
afterEach(() => {
  off();
  detachRegistry();
});

describe('shop realtime (8.4)', () => {
  it.each([
    [
      'shop.order_created',
      { shopOrderId: 's', orderId: 'o', clientId: 'c', segment: 'RETAIL', isTest: false },
    ],
    ['shop.order_status_changed', { shopOrderId: 's', from: 'NEW', to: 'CONFIRMED' }],
    ['shop.order_cancelled', { shopOrderId: 's', by: 'CUSTOMER' }],
  ])("%s — do'kon buyurtmalari bekor", (event, payload) => {
    socket.serverEmit(event, payload);
    flushCoalesced();
    expect(stale(LIST)).toBe(true);
    expect(stale(['orders', 'x'])).toBe(false);
  });
});
