import { domainEvents, type ListenerContext } from '../../lib/domainEvents.js';
import { redis } from '../../lib/redis.js';
import { registerCleanupJob } from '../../lib/registries.js';
import { registerClientMergeHook } from '../clients/merge.service.js';
import { getUnreadConversationsCount } from '../conversations/inbox.service.js';
import { registerBadgeProvider } from '../notifications/badges.js';
import { notifyUsersExternal } from '../notifications/external.js';
import {
  invalidateUserDirectory,
  markClientNotificationsRead,
  notify,
  unreadCount,
} from '../notifications/notifications.service.js';
import { deleteSessionSubscriptions } from '../notifications/push.service.js';
import { closeAutoTasksOnContact } from './auto.service.js';
import { getOverdueCount } from './board.service.js';
import {
  mergeTasksHook,
  onClientAssigned,
  onClientRestored,
  onClientTrashed,
  onDealClosed,
  onSegmentMoved,
} from './reactions.js';

/** 3-modul tinglovchilari, hook'lari va registr yozuvlari (API va worker ikkalasida, 3.22.3). */

const ONCE_TTL_SEC = 86_400;
const READ_ON_CONTACT = ['NEW_MESSAGE', 'MISSED_CALL'];

/**
 * Async tinglovchi idempotentligi (S.1.5): bir BullMQ ishi qayta urinilsa, bildirishnoma ikki
 * marta yozilmasin («× n» soni oshib ketmasin).
 */
async function once(ctx: ListenerContext, id: string, fn: () => Promise<unknown>): Promise<void> {
  const jobId = ctx.job?.id;
  if (!jobId) {
    await fn();
    return;
  }
  const key = `once:${id}:${jobId}`;
  if (await redis.exists(key)) return;
  await fn();
  await redis.set(key, '1', 'EX', ONCE_TTL_SEC);
}

let registered = false;

export function registerTasks(): void {
  if (registered) return;
  registered = true;

  registerClientMergeHook('3.tasks', mergeTasksHook);
  registerCleanupJob({
    key: '3.notifications',
    module: 3,
    everyHours: 24,
    description: "Eski bildirishnomalar o'chiriladi (NEW_MESSAGE 2 kun, qolganlari 30 kun)",
  });
  registerCleanupJob({
    key: '3.tasks.autoMaintenance',
    module: 3,
    everyHours: 1,
    description:
      "Avtomatik vazifalar: 30 kunlik tozalash, egasini mas'ulga moslash, xavfsizlik to'ri",
  });
  registerBadgeProvider('conversationsUnread', (a) => getUnreadConversationsCount(a));
  registerBadgeProvider('tasksOverdue', (a) => getOverdueCount(a));
  registerBadgeProvider('notificationsUnread', (a) => unreadCount(a.userId));

  const async = (id: string) => ({ id, mode: 'async' as const });
  const on = domainEvents.on;

  // --- 0-modul ---
  on('session.revoked', (p, ctx) => deleteSessionSubscriptions(p.sessionId, ctx.tx), {
    id: '3.push.session_revoked',
    mode: 'sync',
  });
  for (const ev of ['user.created', 'user.updated', 'user.deleted'] as const) {
    on(ev, () => invalidateUserDirectory(), { id: `3.users_cache.${ev}`, mode: 'afterCommit' });
  }

  // --- 1-modul ---
  on('client.assigned', (p, ctx) => onClientAssigned(p, ctx.tx), {
    id: '3.tasks.client_assigned',
    mode: 'sync',
  });
  on(
    'client.assigned',
    (p, ctx) =>
      once(ctx, '3.notify.client_assigned', async () => {
        if (!p.to || p.to === p.actorId) return;
        await notify({
          type: 'DEAL_ASSIGNED',
          userIds: [p.to],
          clientId: p.clientIds.length === 1 ? p.clientIds[0] : undefined,
          data: { count: p.clientIds.length, via: p.via },
          actorId: p.actorId ?? undefined,
        });
        if (p.via === 'ROUND_ROBIN') {
          await notifyUsersExternal([p.to], {
            code: 'distribution.assigned',
            params: { count: p.clientIds.length },
          });
        }
      }),
    async('3.notify.client_assigned'),
  );
  on('client.segment_moved', (p, ctx) => onSegmentMoved(p, ctx.tx), {
    id: '3.tasks.segment_moved',
    mode: 'sync',
  });
  on(
    'client.trashed',
    async (p) => {
      for (const id of [...p.clientIds].sort()) {
        await onClientTrashed(id);
        await markClientNotificationsRead({ clientId: id });
      }
    },
    async('3.tasks.client_trashed'),
  );
  on(
    'client.restored',
    async (p) => {
      for (const id of [...p.clientIds].sort()) await onClientRestored(id);
    },
    async('3.tasks.client_restored'),
  );
  on('deal.closed', (p) => onDealClosed(p), async('3.tasks.deal_closed'));
  on(
    'deal.created',
    (p, ctx) =>
      once(ctx, '3.notify.deal_created', async () => {
        if (p.status !== 'UNSORTED') return;
        await notify({ type: 'NEW_DEAL', clientId: p.clientId, dealId: p.dealId, data: {} });
      }),
    async('3.notify.deal_created'),
  );
  on(
    'form.submitted',
    (p, ctx) =>
      once(ctx, '3.notify.form_submitted', () =>
        notify({
          type: 'FORM_SUBMITTED',
          clientId: p.clientId,
          dealId: p.dealId ?? undefined,
          data: { leadSourceName: p.leadSourceName, kind: p.kind },
        }),
      ),
    async('3.notify.form_submitted'),
  );
  on(
    'complaint.created',
    (p, ctx) =>
      once(ctx, '3.notify.complaint', () =>
        notify({
          type: 'COMPLAINT',
          clientId: p.clientId,
          data: { complaintId: p.complaintId, text: p.text.slice(0, 180) },
          actorId: p.createdById ?? undefined,
        }),
      ),
    async('3.notify.complaint'),
  );
  on(
    'product_request.created',
    (p, ctx) =>
      once(ctx, '3.notify.product_request', () =>
        notify({
          type: 'PRODUCT_REQUEST',
          clientId: p.clientId,
          dealId: p.dealId ?? undefined,
          data: { productRequestId: p.productRequestId, text: p.text.slice(0, 180) },
          actorId: p.createdById ?? undefined,
        }),
      ),
    async('3.notify.product_request'),
  );

  // --- 2-modul ---
  on(
    'message.received',
    (p, ctx) =>
      once(ctx, '3.notify.message_received', async () => {
        // Forma arizasi `FORM_SUBMITTED` bilan alohida keladi — ikki marta signal bermaslik.
        if (p.kind === 'FORM') return;
        await notify({
          type: 'NEW_MESSAGE',
          clientId: p.clientId,
          dealId: p.dealId ?? undefined,
          data: {
            channel: p.channel,
            text: p.textPreview.slice(0, 180),
            ...(p.kind === 'COMMENT' ? { isComment: true } : {}),
          },
        });
      }),
    async('3.notify.message_received'),
  );
  on(
    'message.sent',
    async (p) => {
      if (p.authorType !== 'USER' && p.authorType !== 'EXTERNAL') return;
      await closeAutoTasksOnContact({
        clientId: p.clientId,
        via: 'MESSAGE',
        at: new Date(p.at),
        userId: p.userId ?? null,
      });
    },
    async('3.tasks.message_sent'),
  );
  on(
    'message.failed',
    (p, ctx) =>
      once(ctx, '3.notify.message_failed', async () => {
        if (p.authorType !== 'USER' || !p.userId) return;
        await notify({
          type: 'MESSAGE_FAILED',
          clientId: p.clientId,
          userIds: [p.userId],
          data: { messageId: p.messageId, channel: p.channel, reason: p.reason },
        });
      }),
    async('3.notify.message_failed'),
  );
  on(
    'message.note_created',
    (p, ctx) =>
      once(ctx, '3.notify.mention', async () => {
        if (!p.mentions.length) return;
        await notify({
          type: 'MENTION',
          clientId: p.clientId,
          userIds: p.mentions,
          data: { messageId: p.messageId, authorId: p.authorId, isAdminNote: p.isAdminNote },
          actorId: p.authorId,
        });
      }),
    async('3.notify.mention'),
  );
  on(
    'intervention.created',
    (p, ctx) =>
      once(ctx, '3.notify.intervention', () =>
        notify({
          type: 'STAFF_INTERVENED',
          clientId: p.clientId,
          userIds: [p.ownerId],
          data: {
            interventionId: p.interventionId,
            userId: p.userId,
            kind: p.kind,
            reasonCode: p.reasonCode,
          },
          actorId: p.userId,
        }),
      ),
    async('3.notify.intervention'),
  );
  on(
    'conversation.replied',
    (p) => markClientNotificationsRead({ clientId: p.clientId, types: READ_ON_CONTACT }),
    async('3.notify.conversation_replied'),
  );

  // --- 9-modul ---
  on(
    'call.completed',
    async (p) => {
      if (!(p.talkSec > 0)) return;
      await closeAutoTasksOnContact({
        clientId: p.clientId,
        via: 'CALL',
        at: new Date(p.endedAt),
        userId: p.userId,
      });
      await markClientNotificationsRead({ clientId: p.clientId, types: READ_ON_CONTACT });
    },
    async('3.tasks.call_completed'),
  );
  on(
    'call.missed',
    (p, ctx) =>
      once(ctx, '3.notify.call_missed', () =>
        notify({
          type: 'MISSED_CALL',
          clientId: p.clientId,
          data: { callId: p.callId, phone: p.phone, line: p.line },
        }),
      ),
    async('3.notify.call_missed'),
  );
}
