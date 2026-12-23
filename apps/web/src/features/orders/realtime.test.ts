import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { attachRegistry, detachRegistry, flushCoalesced } from '@/realtime/registry';
import { createMockSocket, type MockSocket } from '@/test';
import { orderKeys } from './keys';
import { registerOrdersRealtime } from './realtime';

let socket: MockSocket;
let qc: QueryClient;
let off: () => void;

const LIST_R = orderKeys.list('RETAIL', { tab: 'ALL' });
const LIST_W = orderKeys.list('WHOLESALE', { tab: 'ALL' });
const BOARD_W = orderKeys.board('WHOLESALE', '', false);
const DETAIL_W = orderKeys.detail('WHOLESALE', 'o1');
const OTHER_DETAIL = orderKeys.detail('WHOLESALE', 'o2');
const PRODUCTS = orderKeys.productsAll('RETAIL');
const stale = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  qc = new QueryClient();
  setQueryClient(qc);
  socket = createMockSocket();
  attachRegistry(socket as never);
  off = registerOrdersRealtime();
  for (const k of [LIST_R, LIST_W, BOARD_W, DETAIL_W, OTHER_DETAIL, PRODUCTS, orderKeys.rate]) {
    qc.setQueryData(k, {});
  }
});
afterEach(() => {
  off();
  detachRegistry();
});

function emit(event: string, payload: unknown) {
  socket.serverEmit(event, payload);
  flushCoalesced();
}

describe('orders realtime (F.6.2)', () => {
  it("optom bosqichi o'zgarsa — doska, ro'yxat va shu buyurtma bekor", () => {
    emit('order.wholesale_stage_changed', { orderId: 'o1', from: 'PICKING', to: 'READY' });
    expect(stale(BOARD_W)).toBe(true);
    expect(stale(LIST_W)).toBe(true);
    expect(stale(DETAIL_W)).toBe(true);
    expect(stale(OTHER_DETAIL)).toBe(false);
    expect(stale(PRODUCTS)).toBe(false);
  });

  it("segment payloadda bo'lsa faqat o'sha segment bekor", () => {
    emit('order.created', { orderId: 'o9', segment: 'RETAIL' });
    expect(stale(LIST_R)).toBe(true);
    expect(stale(LIST_W)).toBe(false);
  });

  it('stock.changed — tovar qidiruvi bekor, buyurtmalar emas', () => {
    emit('stock.changed', { productIds: ['p1'] });
    expect(stale(PRODUCTS)).toBe(true);
    expect(stale(LIST_R)).toBe(false);
  });

  it('exchange_rate.changed — kurs bekor', () => {
    emit('exchange_rate.changed', { rate: '12700' });
    expect(stale(orderKeys.rate)).toBe(true);
  });
});
