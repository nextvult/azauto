import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setQueryClient } from '@/api/queryClient';
import { createTestQueryClient } from '@/test';
import {
  attachRegistry,
  COALESCE_MS,
  resetForTests,
  type BindableSocket,
} from '@/realtime/registry';
import { taskKeys } from './keys';
import { registerTasksRealtime } from './realtime';

class FakeSocket implements BindableSocket {
  private map = new Map<string, Array<(p: unknown) => void>>();
  on(event: string, fn: (...a: never[]) => void) {
    this.map.set(event, [...(this.map.get(event) ?? []), fn as (p: unknown) => void]);
  }
  off() {}
  serverEmit(event: string, payload: unknown) {
    for (const fn of this.map.get(event) ?? []) fn(payload);
  }
}

let socket: FakeSocket;
let qc: ReturnType<typeof createTestQueryClient>;

beforeEach(() => {
  vi.useFakeTimers();
  qc = createTestQueryClient();
  setQueryClient(qc);
  socket = new FakeSocket();
  attachRegistry(socket);
  registerTasksRealtime();
});
afterEach(() => {
  resetForTests();
  vi.useRealTimers();
});

describe('F.6.2 task.* hodisalari → kesh', () => {
  it.each(['task.created', 'task.updated', 'task.completed', 'task.cancelled', 'task.due'])(
    "T63: %s hamma vazifa query'larini eskirgan deb belgilaydi (boshqa kalitlarga tegmaydi)",
    (event) => {
      qc.setQueryData(taskKeys.board('RETAIL', {}), { columns: {} });
      qc.setQueryData(taskKeys.client('RETAIL', 'c1'), { open: [] });
      qc.setQueryData(['clients', 'list'], { items: [] });
      socket.serverEmit(event, { taskId: 't1', clientId: 'c1' });
      vi.advanceTimersByTime(COALESCE_MS + 1);
      expect(qc.getQueryState(taskKeys.board('RETAIL', {}))?.isInvalidated).toBe(true);
      expect(qc.getQueryState(taskKeys.client('RETAIL', 'c1'))?.isInvalidated).toBe(true);
      expect(qc.getQueryState(['clients', 'list'])?.isInvalidated).toBe(false);
    },
  );

  it('T64: 30 ta hodisa bitta bekor qilishga birlashadi (coalesce, F.6.2.1)', () => {
    const spy = vi.spyOn(qc, 'invalidateQueries');
    for (let i = 0; i < 30; i++)
      socket.serverEmit('task.updated', { taskId: String(i), clientId: 'c' });
    vi.advanceTimersByTime(COALESCE_MS + 1);
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
