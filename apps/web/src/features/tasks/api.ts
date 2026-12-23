import type {
  TaskBulkBody,
  TaskColumn,
  TaskCompleteBody,
  TaskCreateBody,
  TaskPatchBody,
} from '@azauto/shared';
import { api } from '@/api/client';
import { cleanParams } from '@/api/keys';
import type { Page } from '@/lib/infinite';
import type {
  ClientOption,
  ClientTasks,
  TaskBoard,
  TaskBulkResult,
  TaskCardData,
  TaskColumnPage,
  TaskCompleteResult,
  TaskCounts,
  TaskDetail,
  TaskFilters,
  TaskOwnerOption,
  TaskSaveResult,
} from './types';

// Yo'llar: tz/05 §3.21. Barchasi `/api/v1` ostida; `X-Segment` ni client o'zi qo'shadi.

/** Doska va sanoqlar so'rovi: `undefined` maydonlar yuborilmaydi. */
const filterQuery = (f: TaskFilters) => cleanParams(f);

export const tasksApi = {
  board: (f: TaskFilters, signal?: AbortSignal) =>
    api.get<TaskBoard>('/tasks/board', { query: filterQuery(f), signal }),

  column: (col: TaskColumn, f: TaskFilters, cursor: string | undefined, signal?: AbortSignal) =>
    api.get<TaskColumnPage>(`/tasks/board/${col}`, {
      query: { ...filterQuery(f), cursor },
      signal,
    }),

  counts: (f: Pick<TaskFilters, 'ownerId' | 'q'>, signal?: AbortSignal) =>
    api.get<TaskCounts>('/tasks/counts', { query: filterQuery(f), signal }),

  get: (id: string, signal?: AbortSignal) => api.get<TaskDetail>(`/tasks/${id}`, { signal }),

  create: (body: Omit<TaskCreateBody, 'dueAt'> & { dueAt: string }) =>
    api.post<TaskSaveResult>('/tasks', { body }),

  patch: (id: string, body: Omit<TaskPatchBody, 'dueAt'> & { dueAt?: string }) =>
    api.patch<TaskDetail>(`/tasks/${id}`, { body }),

  complete: (id: string, body: Omit<TaskCompleteBody, 'nextDueAt'> & { nextDueAt?: string }) =>
    api.post<TaskCompleteResult>(`/tasks/${id}/complete`, { body }),

  bulk: (body: Omit<TaskBulkBody, 'dueAt'> & { dueAt: string }) =>
    api.post<TaskBulkResult>('/tasks/bulk', { body }),

  clientTasks: (clientId: string, signal?: AbortSignal) =>
    api.get<ClientTasks>(`/clients/${clientId}/tasks`, { signal }),

  /** Egasini tanlash (`users.readBasic`): faqat faol xodimlar, kursor bo'yicha hammasi. */
  async owners(signal?: AbortSignal): Promise<TaskOwnerOption[]> {
    const out: TaskOwnerOption[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 20; i++) {
      const page = await api.get<Page<TaskOwnerOption>>('/users', {
        query: { isActive: true, limit: 100, cursor },
        signal,
      });
      out.push(...page.items);
      if (!page.nextCursor) break;
      cursor = page.nextCursor;
    }
    return out;
  },

  /** Ommaviy natijadagi o'tkazib yuborilgan mijoz nomi (javobda faqat `clientId` bor). */
  clientName: (id: string, signal?: AbortSignal) =>
    api.get<Pick<ClientOption, 'id' | 'number' | 'name'>>(`/clients/${id}`, { signal }),

  searchClients: (q: string, signal?: AbortSignal) =>
    api.get<Page<ClientOption>>('/clients', { query: { q, limit: 10 }, signal }),
};

export const DONE_PATH = '/tasks/done';
export type { TaskCardData };
