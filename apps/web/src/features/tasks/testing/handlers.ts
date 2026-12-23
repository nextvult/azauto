import { http, HttpResponse } from 'msw';
import type { TaskBoard, TaskCounts } from '../types';
import { makeBoard, makeCounts } from './factories';

// `@/test` ni import qilish dev-kod uchun taqiqlangan (ESLint boundaries): yo'l shu yerda.
const API = '/api/v1';

/** Doska va sanoq uchun standart handlerlar; test kerakligini `server.use` bilan almashtiradi. */
export function createTaskHandlers(o: { board?: TaskBoard; counts?: TaskCounts } = {}) {
  return [
    http.get(`${API}/tasks/board`, () => HttpResponse.json(o.board ?? makeBoard())),
    http.get(`${API}/tasks/counts`, () => HttpResponse.json(o.counts ?? makeCounts())),
  ];
}
