import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { taskKeys } from './keys';

/**
 * `task.*` → kesh (F.6.2, 3-modul): standart qoida — bekor qilish. Doska, sanoq, ochiq vazifa
 * oynasi, mijoz kartasidagi vazifalar bloki — hammasi `['tasks']` ostida, bitta chaqiruv yetadi.
 * `task.due` da ham faqat kesh: toast/ovoz bildirishnomalar feature'ida. Faol bo'lmagan query
 * faqat eskirgan deb belgilanadi (F.6.2.4), qayta so'rov ochilganda ketadi.
 */
export function registerTasksRealtime(): () => void {
  const refresh = (_payload: unknown, ctx: RealtimeContext): void => ctx.invalidate(taskKeys.all);
  return registerRealtimeHandlers({
    'task.created': refresh,
    'task.updated': refresh,
    'task.completed': refresh,
    'task.cancelled': refresh,
    'task.due': refresh,
  });
}
