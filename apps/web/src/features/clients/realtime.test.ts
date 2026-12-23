import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { setSession } from '@/auth/authStore';
import { attachRegistry, detachRegistry, flushCoalesced } from '@/realtime/registry';
import { createMockSocket, makeAccessToken, makeUser, type MockSocket } from '@/test';
import { toastStore } from '@/ui';
import { clientKeys } from './keys';
import { registerClientsRealtime } from './realtime';

let socket: MockSocket;
let qc: QueryClient;
let off: () => void;

function seed() {
  for (const s of ['RETAIL', 'WHOLESALE'] as const) {
    qc.setQueryData(clientKeys.list(s, { tab: 'ALL' }), { pages: [], pageParams: [] });
    qc.setQueryData(clientKeys.counts(s, {}), {});
    qc.setQueryData(clientKeys.trash(s, {}), { pages: [], pageParams: [] });
  }
  qc.setQueryData(clientKeys.detail('c1'), { id: 'c1' });
}
const stale = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated ?? false;

beforeEach(() => {
  qc = new QueryClient();
  setQueryClient(qc);
  socket = createMockSocket();
  attachRegistry(socket as never);
  off = registerClientsRealtime();
  seed();
});
afterEach(() => {
  off();
  detachRegistry();
});

function emit(event: string, payload: unknown) {
  socket.serverEmit(event, payload);
  flushCoalesced();
}

describe('registerClientsRealtime (F.6.2)', () => {
  it("client.created: shu segment ro'yxati, sanog'i bekor; karta tegilmaydi", () => {
    emit('client.created', { clientId: 'x', segment: 'RETAIL' });
    expect(stale(clientKeys.list('RETAIL', { tab: 'ALL' }))).toBe(true);
    expect(stale(clientKeys.counts('RETAIL', {}))).toBe(true);
    expect(stale(clientKeys.list('WHOLESALE', { tab: 'ALL' }))).toBe(false);
    expect(stale(clientKeys.detail('c1'))).toBe(false);
  });

  it("client.updated: faqat ro'yxat maydoni o'zgarsa ro'yxat bekor", () => {
    emit('client.updated', { clientId: 'c1', fields: ['locale'], segment: 'RETAIL' });
    expect(stale(clientKeys.list('RETAIL', { tab: 'ALL' }))).toBe(false);
    emit('client.updated', { clientId: 'c1', fields: ['name'], segment: 'RETAIL' });
    expect(stale(clientKeys.list('RETAIL', { tab: 'ALL' }))).toBe(true);
  });

  it("client.assigned: ro'yxat bekor; o'z toasti YO'Q (yangi mas'ulga faqat DEAL_ASSIGNED bildirishnomasi)", async () => {
    const me = makeUser();
    setSession({ accessToken: makeAccessToken(), user: me });
    toastStore.clear();
    emit('client.assigned', {
      clientIds: ['c1', 'c2'],
      from: null,
      to: me.id,
      actorId: null,
      segment: 'RETAIL',
    });
    expect(stale(clientKeys.counts('RETAIL', {}))).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    // Server xuddi shu shartda bildirishnoma yaratadi — ikkinchi toast takror bo'lardi.
    expect(toastStore.getSnapshot()).toHaveLength(0);
  });

  it('client.segment_moved: ikkala segment; client.merged: segmentsiz — ikkalasi', () => {
    emit('client.segment_moved', {
      clientId: 'c1',
      from: 'RETAIL',
      to: 'WHOLESALE',
      ownerId: null,
    });
    expect(stale(clientKeys.list('RETAIL', { tab: 'ALL' }))).toBe(true);
    expect(stale(clientKeys.list('WHOLESALE', { tab: 'ALL' }))).toBe(true);
    seed();
    emit('client.merged', { primaryId: 'c1', secondaryId: 'c2' });
    expect(stale(clientKeys.trash('RETAIL', {}))).toBe(true);
    expect(stale(clientKeys.trash('WHOLESALE', {}))).toBe(true);
  });

  it("client.trashed / client.restored: ro'yxat, sanoq va savat bekor", () => {
    emit('client.trashed', { clientIds: ['c1'], segment: 'WHOLESALE' });
    expect(stale(clientKeys.trash('WHOLESALE', {}))).toBe(true);
    expect(stale(clientKeys.trash('RETAIL', {}))).toBe(false);
    emit('client.restored', { clientIds: ['c1'] });
    expect(stale(clientKeys.trash('RETAIL', {}))).toBe(true);
  });
});

describe('clientKeys (F.5.2)', () => {
  it('segment key ichida; detail segmentsiz; undefined filtrlar tashlanadi', () => {
    expect(clientKeys.list('RETAIL', { tab: 'ALL', q: undefined })).toEqual([
      'clients',
      'RETAIL',
      'list',
      { tab: 'ALL' },
    ]);
    expect(clientKeys.all('WHOLESALE')).toEqual(['clients', 'WHOLESALE']);
    expect(clientKeys.detail('x')).toEqual(['clients', 'detail', 'x']);
    expect(clientKeys.events('x', {}).slice(0, 3)).toEqual(clientKeys.detail('x'));
    expect(clientKeys.vehicles('x').slice(0, 3)).toEqual(clientKeys.detail('x'));
    expect(clientKeys.complaints('x').slice(0, 3)).toEqual(clientKeys.detail('x'));
    expect(clientKeys.productRequests('x').slice(0, 3)).toEqual(clientKeys.detail('x'));
    expect(clientKeys.lists('RETAIL')).toEqual(['clients', 'RETAIL', 'list']);
  });
});
