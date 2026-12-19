import { isSettingKey } from '@azauto/shared';
import { testChannelEnabled } from '../../config/env.js';
import { domainEvents, type ListenerContext } from '../../lib/domainEvents.js';
import { logger } from '../../lib/logger.js';
import { registerCleanupJob } from '../../lib/registries.js';
import { evictFromRooms, registerSocketHandler, rooms } from '../../lib/socket.js';
import { registerClientMergeHook } from '../clients/merge.service.js';
import { getSetting } from '../settings/settings.service.js';
import { registerChannelAdapter } from './channels.js';
import { mergeConversationsHook } from './merge.js';
import { presenceSocketHandler } from './presence.js';
import { publishConversation } from './realtime.js';
import { sendSystemMessage } from './send.service.js';
import { saveSystemMessage } from './system.service.js';
import { testChannelAdapter } from './testChannel.adapter.js';

/** 2-modul tinglovchilari, registr yozuvlari va hook'lari (API va worker ikkalasida). */

const jobKey = (ctx: ListenerContext, fallback: string) => String(ctx.job?.id ?? fallback);

/** 2.16.2: boshqa modullar hodisalaridan chatga yozuvlar (async, idempotent). */
export const chatEntryHandlers = {
  formSubmitted: async (p: {
    submissionId: string;
    clientId: string;
    dealId: string | null;
    leadSourceName: string;
    fields: Array<{ label: string; value: string }>;
  }) => {
    const lines = p.fields.map((f) => `${f.label}: ${f.value}`);
    await saveSystemMessage({
      clientId: p.clientId,
      dealId: p.dealId,
      type: 'EVENT',
      code: 'FORM_SUBMITTED',
      params: { submissionId: p.submissionId, leadSourceName: p.leadSourceName, fields: p.fields },
      text: [`📝 Yangi ariza: ${p.leadSourceName}`, ...lines].join('\n'),
      direction: 'IN',
      channel: 'FORM',
      authorType: 'CLIENT',
      idempotencyKey: `form:${p.submissionId}`,
    });
  },
  complaintCreated: async (p: {
    complaintId: string;
    clientId: string;
    orderId?: string | null;
    text: string;
    createdById: string | null;
  }) => {
    await saveSystemMessage({
      clientId: p.clientId,
      type: 'EVENT',
      code: 'COMPLAINT_CREATED',
      params: { complaintId: p.complaintId, orderId: p.orderId ?? null, text: p.text },
      text: `⚠️ Shikoyat: ${p.text}`,
      userId: p.createdById,
      authorType: p.createdById ? 'USER' : 'SYSTEM',
      idempotencyKey: `complaint:${p.complaintId}`,
    });
  },
  productRequestCreated: async (p: {
    productRequestId: string;
    clientId: string;
    dealId?: string | null;
    text: string;
    createdById: string | null;
  }) => {
    await saveSystemMessage({
      clientId: p.clientId,
      dealId: p.dealId ?? null,
      type: 'EVENT',
      code: 'PRODUCT_REQUEST_CREATED',
      params: { productRequestId: p.productRequestId, text: p.text },
      text: `🔎 Mahsulot so'rovi: ${p.text}`,
      userId: p.createdById,
      authorType: p.createdById ? 'USER' : 'SYSTEM',
      idempotencyKey: `product_request:${p.productRequestId}`,
    });
  },
  segmentMoved: async (p: { clientId: string; from: string; to: string }, key: string) => {
    await saveSystemMessage({
      clientId: p.clientId,
      type: 'NOTE',
      text: p.to === 'WHOLESALE' ? "🏬 Optom bo'limiga o'tkazildi" : "🛒 Dona bo'limiga qaytarildi",
      authorType: 'SYSTEM',
      idempotencyKey: `segment_moved:${p.clientId}:${key}`,
    });
  },
  taskCompleted: async (p: {
    taskId: string;
    clientId: string;
    dealId: string | null;
    result: string | null;
    comment: string | null;
    closedByType: string;
    closedById: string | null;
  }) => {
    if (p.closedByType !== 'USER') return;
    await saveSystemMessage({
      clientId: p.clientId,
      dealId: p.dealId,
      type: 'NOTE',
      text: `✓ Vazifa: ${[p.result, p.comment].filter(Boolean).join(' — ')}`,
      authorType: 'SYSTEM',
      userId: p.closedById,
      idempotencyKey: `task:${p.taskId}:completed`,
    });
  },
  invoice: async (
    kind: 'INVOICE_PAID' | 'INVOICE_REFUNDED',
    p: {
      invoiceId: string;
      orderId: string | null;
      clientId: string;
      provider: string;
      amountUzs: string;
    },
  ) => {
    await saveSystemMessage({
      clientId: p.clientId,
      type: 'EVENT',
      code: kind,
      params: {
        invoiceId: p.invoiceId,
        orderId: p.orderId,
        provider: p.provider,
        amountUzs: p.amountUzs,
      },
      text: `${kind === 'INVOICE_PAID' ? "💳 To'lov" : '↩ Qaytarish'}: ${p.amountUzs} (${p.provider})`,
      authorType: 'SYSTEM',
      idempotencyKey: `invoice:${p.invoiceId}:${kind}`,
    });
  },
  receiptConfirmed: async (p: { receiptId: string; clientId: string; locale: string }) => {
    // Matn 4-modul sozlamasida (`payments.receiptConfirmedText`, 4.21: `{ uz, ru }` — mijoz tilida).
    const key = 'payments.receiptConfirmedText';
    if (!isSettingKey(key)) return;
    const raw = (await getSetting(key)) as unknown;
    const text =
      typeof raw === 'string'
        ? raw
        : raw && typeof raw === 'object'
          ? ((raw as Record<string, unknown>)[p.locale] ?? (raw as Record<string, unknown>).uz)
          : null;
    if (typeof text !== 'string' || !text.trim()) return;
    await sendSystemMessage({
      clientId: p.clientId,
      authorType: 'AUTO',
      purpose: 'RECEIPT_CONFIRMED',
      text,
      idempotencyKey: `receipt:${p.receiptId}:confirmed`,
    });
  },
};

let registered = false;

export function registerConversations(): void {
  if (registered) return;
  registered = true;
  if (testChannelEnabled) registerChannelAdapter(testChannelAdapter);
  registerClientMergeHook('2.messages', mergeConversationsHook);
  registerSocketHandler('2.presence', presenceSocketHandler);
  registerCleanupJob({
    key: '2.files.unattached',
    module: 2,
    everyHours: 24,
    description: "Biriktirilmagan fayllar (24 soatdan eski) o'chiriladi",
  });

  const h = chatEntryHandlers;
  const async = (id: string) => ({ id, mode: 'async' as const });
  domainEvents.on('form.submitted', (p) => h.formSubmitted(p), async('2.chat.form_submitted'));
  domainEvents.on('complaint.created', (p) => h.complaintCreated(p), async('2.chat.complaint'));
  domainEvents.on(
    'product_request.created',
    (p) => h.productRequestCreated(p),
    async('2.chat.product_request'),
  );
  domainEvents.on(
    'client.segment_moved',
    (p, ctx) => h.segmentMoved(p, jobKey(ctx, `${p.to}:${Date.now()}`)),
    async('2.chat.segment_moved'),
  );
  domainEvents.on('task.completed', (p) => h.taskCompleted(p), async('2.chat.task_completed'));
  domainEvents.on(
    'invoice.paid',
    (p) => h.invoice('INVOICE_PAID', p),
    async('2.chat.invoice_paid'),
  );
  domainEvents.on(
    'invoice.refunded',
    (p) => h.invoice('INVOICE_REFUNDED', p),
    async('2.chat.invoice_refunded'),
  );
  domainEvents.on('receipt.confirmed', (p) => h.receiptConfirmed(p), async('2.chat.receipt'));

  // 2.4.4: 1-modul o'zgarishlari — trigger qatorni yangilagan; commit'dan keyin socket.
  const pub = (clientId: string, prev?: string | null) =>
    publishConversation(clientId, prev).catch((err: unknown) =>
      logger.error({ err, clientId }, 'conversation.updated yuborilmadi'),
    );
  const after = (id: string) => ({ id, mode: 'afterCommit' as const });
  domainEvents.on(
    'client.assigned',
    async (p) => {
      for (const id of p.clientIds) await pub(id, p.from);
    },
    after('2.socket.client_assigned'),
  );
  domainEvents.on('client.segment_moved', (p) => pub(p.clientId), after('2.socket.segment_moved'));
  // Mijoz boshqa segmentga ko'chsa, eski segment xodimlari ochiq chat xonasidan chiqariladi:
  // ruxsat faqat `conversation.join`da tekshiriladi, aks holda yangi xabarlarni olishda davom etardi.
  domainEvents.on(
    'client.segment_moved',
    (p) =>
      evictFromRooms(
        [rooms.conv(p.clientId), rooms.convadm(p.clientId)],
        (id) => id.segment === p.to,
      ),
    after('2.socket.segment_moved_evict'),
  );
  domainEvents.on(
    'client.trashed',
    async (p) => {
      for (const id of p.clientIds) await pub(id);
    },
    after('2.socket.client_trashed'),
  );
  domainEvents.on(
    'client.restored',
    async (p) => {
      for (const id of p.clientIds) await pub(id);
    },
    after('2.socket.client_restored'),
  );
  for (const ev of [
    'deal.created',
    'deal.accepted',
    'deal.stage_changed',
    'deal.closed',
    'deal.reopened',
  ] as const) {
    domainEvents.on(ev, (p) => pub(p.clientId), after(`2.socket.${ev}`));
  }
}
