import type { Readable } from 'node:stream';
import { getAiProvider } from '../../../lib/ai.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { applyExtractedClientInfo } from '../../automation/extract.service.js';
import type { MessageAssistant } from '../../conversations/hooks.js';
import { getConversationContext } from '../../conversations/state.service.js';
import { saveSystemMessage } from '../../conversations/system.service.js';
import { openFileStream, setFileMeta } from '../../files/files.service.js';
import { receipts } from '../../sales/receipts.service.js';
import type { ListLine, OrderListParser } from '../../sales/wholesale.service.js';
import { getSetting } from '../../settings/settings.service.js';
import type { AiTaskOutputOf } from './tasks.js';

/**
 * Xodim tugmalari (9.12.6), optom ro'yxati (4.9.2) va chek o'qish (9.12.7).
 * AI hech qachon mijozga xabar yubormaydi: `REPLY_SUGGEST` faqat matn qaytaradi.
 */

export const AI_LOCK_SEC = 60;
export const RECEIPT_MAX_BYTES = 4.5 * 1024 * 1024;

function provider() {
  const p = getAiProvider();
  if (!p) throw new AppError('AI_NOT_CONNECTED');
  return p;
}

/** Bir mijoz uchun bir vaqtda bitta tugma (Redis lock 60 s) → `409 AI_BUSY`. */
async function withClientLock<T>(clientId: string, fn: () => Promise<T>): Promise<T> {
  const key = `ai-busy-${clientId}`;
  const got = await redis.set(key, '1', 'EX', AI_LOCK_SEC, 'NX');
  if (!got) throw new AppError('AI_BUSY');
  try {
    return await fn();
  } finally {
    await redis.del(key);
  }
}

const fileLabel = (f: { name: string; kind: string; meta: unknown } | null) => {
  if (!f) return null;
  const r = (
    f.meta as { receipt?: { confirmed?: boolean; amount?: string; currency?: string } } | null
  )?.receipt;
  if (r?.confirmed) return `[to'lov cheki: ${r.amount ?? ''} ${r.currency ?? ''}]`;
  if (r) return '[rasm: chek emas]';
  return `[${f.kind.toLowerCase()}: ${f.name}]`;
};

/** Kontekst (9.12.3): oxirgi 30 xabar + karta. Yozishma bo'lmasa `AI_NO_CONVERSATION`. */
export async function conversationInput(clientId: string) {
  const [messages, client] = await Promise.all([
    getConversationContext(clientId, { limit: 30 }),
    prisma.client.findUnique({
      where: { id: clientId },
      select: {
        name: true,
        segment: true,
        region: true,
        locale: true,
        phones: { where: { isActive: true }, select: { e164: true } },
        vehicles: { select: { model: true } },
      },
    }),
  ]);
  if (!client) throw new AppError('CLIENT_NOT_FOUND');
  const rows = messages.filter((m) => m.text || m.transcript || m.file);
  if (!rows.length) throw new AppError('AI_NO_CONVERSATION');
  return {
    segment: client.segment,
    input: {
      messages: rows.map((m) => ({
        at: m.at,
        direction: m.direction,
        author: m.authorType,
        channel: m.channel,
        text: m.text ?? m.transcript ?? null,
        file: fileLabel(m.file),
      })),
      card: {
        name: client.name,
        phones: client.phones.map((p) => p.e164),
        vehicles: client.vehicles.map((v) => v.model),
        region: client.region,
        segment: client.segment,
        locale: client.locale,
      },
    },
  };
}

export const messageAssistant: MessageAssistant = {
  suggestReply: ({ clientId, userId, hint, targetKey }) =>
    withClientLock(clientId, async () => {
      const { input, segment } = await conversationInput(clientId);
      const r = await provider().run(
        'REPLY_SUGGEST',
        { ...input, hint: hint ?? null, target: targetKey ?? null },
        { actor: { type: 'USER', userId }, clientId, segment, priority: 'INTERACTIVE' },
      );
      return { text: (r.data as AiTaskOutputOf<'REPLY_SUGGEST'>).text };
    }),

  summarize: ({ clientId, userId }) =>
    withClientLock(clientId, async () => {
      const { input, segment } = await conversationInput(clientId);
      const pending = await prisma.messageTranscript.count({
        where: { status: 'PENDING', message: { clientId } },
      });
      const r = await provider().run('CHAT_SUMMARY', input, {
        actor: { type: 'USER', userId },
        clientId,
        segment,
        priority: 'INTERACTIVE',
      });
      const d = r.data as AiTaskOutputOf<'CHAT_SUMMARY'>;
      return {
        text: [d.wish, d.agreement, d.nextStep].join('\n'),
        ...(pending ? { pendingTranscriptions: pending } : {}),
      };
    }),

  extractClientData: ({ clientId, userId }) =>
    withClientLock(clientId, async () => {
      const { input, segment } = await conversationInput(clientId);
      const r = await provider().run('EXTRACT_CLIENT_INFO', input, {
        actor: { type: 'USER', userId },
        clientId,
        segment,
        priority: 'INTERACTIVE',
      });
      const d = r.data as AiTaskOutputOf<'EXTRACT_CLIENT_INFO'>;
      const phone = d.phone ?? d.phones[0] ?? null;
      const model = d.vehicle ? [d.vehicle.make, d.vehicle.model].filter(Boolean).join(' ') : null;
      const res = await applyExtractedClientInfo(
        clientId,
        {
          ...(d.name ? { name: d.name } : {}),
          ...(phone ? { phone } : {}),
          ...(d.region ? { region: d.region } : {}),
          ...(model
            ? { vehicle: { model, year: d.vehicle?.year ?? null, fuel: d.vehicle?.fuel ?? null } }
            : {}),
        },
        { type: 'AI', userId },
      );
      const values: Record<string, unknown> = {
        name: d.name,
        phone,
        region: d.region,
        vehicle: model,
      };
      return { applied: Object.fromEntries(res.applied.map((k) => [k, values[k] ?? true])) };
    }),
};

// --- Optom ro'yxati (4-modul `registerOrderListParser`) ---

export const orderListParser: OrderListParser = {
  async parse({ text, fileId, clientId }) {
    const p = provider();
    if (!(await p.isEnabled('WHOLESALE_LIST_PARSE'))) throw new AppError('AI_NOT_CONNECTED');
    const atts = fileId ? [await attachmentOf(fileId)] : [];
    const client = await prisma.client.findUnique({
      where: { id: clientId },
      select: { segment: true },
    });
    const r = await p.run(
      'WHOLESALE_LIST_PARSE',
      { text: text ?? null, ...(atts.length ? { _attachments: atts } : {}) },
      {
        actor: { type: 'AI' },
        clientId,
        ...(client ? { segment: client.segment } : {}),
        priority: 'INTERACTIVE',
      },
    );
    const d = r.data as AiTaskOutputOf<'WHOLESALE_LIST_PARSE'>;
    return d.lines.map((l): ListLine => ({
      raw: l.raw,
      query: l.catalogNo ?? [l.vehicle, l.position, l.quality].filter(Boolean).join(' ') ?? l.raw,
      quantity: String(l.qty || 1),
    }));
  },
};

async function streamToBuffer(s: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const c of s) chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c as Uint8Array));
  return Buffer.concat(chunks);
}

async function attachmentOf(fileId: string): Promise<{ mime: string; data: string }> {
  const f = await openFileStream(fileId);
  if (f.size > RECEIPT_MAX_BYTES)
    throw new AppError('VALIDATION_ERROR', { details: { file: ['TOO_LARGE'] } });
  return { mime: f.mime, data: (await streamToBuffer(f.body)).toString('base64') };
}

// --- Chek o'qish (9.12.7) ---

export const isReceiptMime = (mime: string) =>
  /^image\/(jpeg|png|webp|gif)$/.test(mime) || mime === 'application/pdf';

const currencyOf = (c: string | null): 'UZS' | 'USD' =>
  c && /usd|\$|dollar/i.test(c) ? 'USD' : 'UZS';

/**
 * Bitta xabar faylini o'qish. `ReceiptScan` — bir fayl bir marta. Fayl hali tayyor bo'lmasa
 * xato (navbat qayta uradi). Natija: `'SKIPPED' | 'NOT_RECEIPT' | 'RECEIPT'`.
 */
export async function readReceipt(
  messageId: string,
): Promise<'SKIPPED' | 'NOT_RECEIPT' | 'RECEIPT'> {
  if (await prisma.receiptScan.findUnique({ where: { messageId }, select: { messageId: true } }))
    return 'SKIPPED';
  const p = getAiProvider();
  if (!p || !(await p.isEnabled('RECEIPT_READ'))) return 'SKIPPED';
  const m = await prisma.message.findUnique({
    where: { id: messageId },
    select: {
      id: true,
      clientId: true,
      dealId: true,
      direction: true,
      fileId: true,
      file: { select: { mime: true, sizeBytes: true, status: true } },
    },
  });
  if (!m?.fileId || !m.file || m.direction !== 'IN') return 'SKIPPED';
  if (m.file.status === 'FAILED') return 'SKIPPED';
  // Kiruvchi media hali yuklanmagan (`PENDING`) — navbat qayta uradi.
  if (m.file.status !== 'READY') throw new Error('FILE_NOT_READY');
  if (!isReceiptMime(m.file.mime) || Number(m.file.sizeBytes) > RECEIPT_MAX_BYTES) return 'SKIPPED';
  const att = await attachmentOf(m.fileId);
  const client = await prisma.client.findUnique({
    where: { id: m.clientId },
    select: { segment: true },
  });
  const r = await p.run(
    'RECEIPT_READ',
    { _attachments: [att] },
    {
      actor: { type: 'AI', ruleKey: 'ai.receipts' },
      clientId: m.clientId,
      ...(client ? { segment: client.segment } : {}),
      priority: 'BACKGROUND',
    },
  );
  const d = r.data as AiTaskOutputOf<'RECEIPT_READ'>;
  const isReceipt = d.isReceipt && d.amount !== null && d.amount > 0;
  if (isReceipt) {
    const success = d.success !== false;
    const currency = currencyOf(d.currency);
    const ing = await receipts.ingest({
      clientId: m.clientId,
      messageId: m.id,
      fileId: m.fileId,
      data: {
        amount: String(d.amount),
        currency,
        paidAt: d.date,
        payerName: d.from,
        payeeName: d.to,
        cardLast4: d.cardLast4,
        service: d.service,
        isSuccessful: success,
      },
      raw: d,
    });
    await saveSystemMessage({
      clientId: m.clientId,
      dealId: m.dealId,
      type: 'EVENT',
      code: 'RECEIPT_READ',
      params: {
        amount: String(d.amount),
        currency,
        date: d.date,
        from: d.from,
        to: d.to,
        cardLast4: d.cardLast4,
        service: d.service,
        success,
        receiptId: ing.receiptId,
        matchStatus: ing.matchStatus,
      },
      authorType: 'AI',
      idempotencyKey: `receipt-${m.id}`,
    });
    await setFileMeta(m.fileId, {
      receipt: {
        confirmed: success,
        amount: String(d.amount),
        currency,
        date: d.date,
        receiptId: ing.receiptId,
      },
    });
  } else {
    await setFileMeta(m.fileId, { receipt: { confirmed: false, isReceipt: false } });
  }
  await prisma.receiptScan.createMany({
    data: [{ messageId: m.id, isReceipt, data: d, usageId: r.usageId }],
    skipDuplicates: true,
  });
  return isReceipt ? 'RECEIPT' : 'NOT_RECEIPT';
}

/** AI yoqilganda oxirgi 3 kundagi o'qilmagan fayllar (bir marta). */
export async function backfillReceipts(
  enqueue: (messageId: string) => Promise<void>,
): Promise<number> {
  if (!(await getSetting('ai.receipts')).enabled) return 0;
  const rows = await prisma.message.findMany({
    where: {
      direction: 'IN',
      fileId: { not: null },
      createdAt: { gte: new Date(Date.now() - 3 * 86_400_000) },
      type: { in: ['IMAGE', 'FILE'] },
    },
    select: { id: true },
    take: 1000,
  });
  let n = 0;
  for (const r of rows) {
    if (
      await prisma.receiptScan.findUnique({
        where: { messageId: r.id },
        select: { messageId: true },
      })
    )
      continue;
    await enqueue(r.id).catch((err: unknown) => logger.warn({ err }, "chek navbatga qo'yilmadi"));
    n++;
  }
  return n;
}
