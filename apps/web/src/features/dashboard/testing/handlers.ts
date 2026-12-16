import { API, http, HttpResponse } from '@/test';
import type { DashTask, DashTaskBoard } from '../types';

export const NOW = '2026-12-15T09:30:00.000Z';

export function makeTask(over: Partial<DashTask> = {}): DashTask {
  return {
    id: crypto.randomUUID(),
    type: 'FOLLOW_UP',
    text: null,
    autoKind: null,
    dueAt: '2026-12-15T04:40:00.000Z',
    isOverdue: true,
    status: 'OPEN',
    closeOnlyByCall: false,
    client: { id: crypto.randomUUID(), number: 1, name: 'Nargiza' },
    owner: null,
    completedAt: null,
    version: 1,
    ...over,
  };
}

const col = (items: DashTask[]) => ({ items, nextCursor: null, count: items.length });

export function makeTaskBoard(o: {
  overdue?: DashTask[];
  today?: DashTask[];
  upcoming?: DashTask[];
}): DashTaskBoard {
  return {
    columns: {
      overdue: col(o.overdue ?? []),
      today: col(o.today ?? []),
      upcoming: col(o.upcoming ?? []),
    },
    now: NOW,
    tomorrowStartsAt: '2026-12-15T19:00:00.000Z',
  };
}

/** Ish stoli so'rovlari: vazifalar, doska, navbat, shikoyatlar. `completed` — yopilgan vazifa id'lari. */
export function dashboardHandlers(board: DashTaskBoard) {
  const state = { completed: [] as string[] };
  return {
    state,
    handlers: [
      http.get(`${API}/tasks/board`, () => HttpResponse.json(board)),
      http.get(`${API}/tasks/done`, () => HttpResponse.json({ items: [], nextCursor: null })),
      http.post(`${API}/tasks/:id/complete`, ({ params }) => {
        state.completed.push(String(params.id));
        return HttpResponse.json({ task: makeTask({ id: String(params.id), status: 'DONE' }) });
      }),
      http.get(`${API}/deals/board`, () =>
        HttpResponse.json({
          stages: [{ stageId: 'stage-1', count: 9, sumUzs: '19200000.00' }],
          unsortedCount: 4,
        }),
      ),
      http.get(`${API}/deals/unsorted`, () =>
        HttpResponse.json({
          items: [
            {
              dealId: 'd1',
              clientId: 'c1',
              clientName: '@avto_dilshod',
              lastInboundText: 'Termostat bormi?',
              channel: 'INSTAGRAM',
              lastInboundAt: '2026-12-15T08:38:00.000Z',
              lastActivityAt: '2026-12-15T08:38:00.000Z',
            },
          ],
          nextCursor: null,
        }),
      ),
      http.get(`${API}/clients`, () =>
        HttpResponse.json({
          items: [{ id: 'cl1', name: 'Otabek Jalilov', text: 'Disk tebrandi', lastMessageAt: NOW }],
          nextCursor: null,
        }),
      ),
      http.get(`${API}/clients/counts`, () => HttpResponse.json({ COMPLAINTS_OPEN: 3 })),
    ],
  };
}
