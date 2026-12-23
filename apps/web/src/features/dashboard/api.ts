import type { TaskCreateBody } from '@azauto/shared';
import { api } from '@/api/client';
import { cleanParams } from '@/api/keys';
import type {
  DashBoard,
  DashClientCounts,
  DashClientOption,
  DashClientPage,
  DashDealPage,
  DashTask,
  DashTaskBoard,
  DashTaskPage,
} from './types';

// Ish stoli o'qiydigan yo'llar (apps/api/src/modules): tasks.routes, deals.routes, clients.routes.
// `X-Segment` ni client o'zi qo'shadi.

/** «Hozir e'tibor kerak» ro'yxatlarida ko'rinadigan qatorlar soni (maket: 4 va 3). */
export const UNSORTED_LIMIT = 4;
export const COMPLAINTS_LIMIT = 3;

export const dashboardApi = {
  taskBoard: (ownerId: string | undefined, signal?: AbortSignal) =>
    api.get<DashTaskBoard>('/tasks/board', { query: cleanParams({ ownerId }), signal }),

  tasksDone: (ownerId: string | undefined, signal?: AbortSignal) =>
    api.get<DashTaskPage>('/tasks/done', { query: cleanParams({ ownerId, limit: 50 }), signal }),

  completeTask: (task: Pick<DashTask, 'id' | 'version'>) =>
    api.post<{ task: DashTask }>(`/tasks/${task.id}/complete`, {
      body: { result: 'RESOLVED', version: task.version },
    }),

  createTask: (body: Omit<TaskCreateBody, 'dueAt'> & { dueAt: string }) =>
    api.post<{ task: DashTask }>('/tasks', { body }),

  board: (signal?: AbortSignal) => api.get<DashBoard>('/deals/board', { signal }),

  unsorted: (signal?: AbortSignal) =>
    api.get<DashDealPage>('/deals/unsorted', { query: { limit: UNSORTED_LIMIT }, signal }),

  complaints: (signal?: AbortSignal) =>
    api.get<DashClientPage>('/clients', {
      query: { tab: 'COMPLAINTS_OPEN', limit: COMPLAINTS_LIMIT },
      signal,
    }),

  clientCounts: (signal?: AbortSignal) => api.get<DashClientCounts>('/clients/counts', { signal }),

  searchClients: (q: string, signal?: AbortSignal) =>
    api.get<{ items: DashClientOption[] }>('/clients', { query: { q, limit: 8 }, signal }),
};
