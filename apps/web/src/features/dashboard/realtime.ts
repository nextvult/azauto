import {
  registerRealtimeHandlers,
  type RealtimeContext,
  type RealtimeHandlers,
} from '@/realtime/registry';
import { dashboardKeys } from './keys';

/**
 * 7.5.1: Ish stoli `client.*`, `deal.*`, `task.*` va `monitor.updated` hodisalarida bekor qilinadi
 * (keng prefiks, F.5.2.1; sahifa yopiq bo'lsa faqat eskirgan deb belgilanadi, F.6.2.4).
 */
const EVENTS = [
  'client.created',
  'client.updated',
  'client.assigned',
  'client.segment_moved',
  'client.merged',
  'client.trashed',
  'client.restored',
  'deal.created',
  'deal.stage_changed',
  'deal.accepted',
  'deal.closed',
  'deal.reopened',
  'task.created',
  'task.updated',
  'task.completed',
  'task.cancelled',
  'task.due',
  'monitor.updated',
] as const;

export function registerDashboardRealtime(): () => void {
  const handlers: RealtimeHandlers = {};
  for (const e of EVENTS)
    handlers[e] = (_p: unknown, ctx: RealtimeContext) => ctx.invalidate(dashboardKeys.all);
  return registerRealtimeHandlers(handlers);
}
