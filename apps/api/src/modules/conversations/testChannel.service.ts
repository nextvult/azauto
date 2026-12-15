import { randomUUID } from 'node:crypto';
import type { TestInboundBody } from '@azauto/shared';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { getQueue, getQueueEvents, QUEUES } from '../../lib/queue.js';
import { loadAccount } from './channels.js';
import type { InboundJobData, InboundResult } from './inbound.js';
import { readOutbox } from './testChannel.adapter.js';

/**
 * TEST kanali simulyatsiyasi (2.10.5). Hammasi haqiqiy oqimdan o'tadi: `inbound` navbati →
 * `parseWebhook` → `processInboundEvent`. Javob ish tugashini kutadi (10 s gacha).
 */

export const SIMULATE_WAIT_MS = 10_000;

async function testAccount(accountId: string) {
  const a = await loadAccount(accountId);
  if (!a || a.channel !== 'TEST') throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND');
  return a;
}

async function runInbound(accountId: string, events: Array<Record<string, unknown>>) {
  const queue = getQueue(QUEUES.inbound);
  const qe = await getQueueEvents(QUEUES.inbound);
  const job = await queue.add('simulate', { accountId, raw: { events } } satisfies InboundJobData);
  const out = (await job.waitUntilFinished(qe, SIMULATE_WAIT_MS)) as {
    results: InboundResult[];
    deferred: string[];
  };
  const results = [...out.results];
  for (const id of out.deferred) {
    const child = await queue.getJob(id);
    if (!child) continue;
    const r = (await child.waitUntilFinished(qe, SIMULATE_WAIT_MS)) as { results: InboundResult[] };
    results.push(...r.results);
  }
  return results;
}

export async function simulateInbound(body: TestInboundBody) {
  await testAccount(body.accountId);
  const externalId = body.externalId ?? `in-${randomUUID()}`;
  const ev = {
    kind: 'message',
    externalId,
    at: (body.at ?? new Date()).toISOString(),
    from: body.from,
    type: body.type,
    ...(body.text !== undefined ? { text: body.text } : {}),
    ...(body.fileId ? { media: { fileId: body.fileId, id: externalId } } : {}),
    ...(body.location ? { location: body.location } : {}),
    ...(body.contact ? { contact: body.contact } : {}),
    ...(body.replyToExternalId ? { replyToExternalId: body.replyToExternalId } : {}),
    ...(body.albumId ? { albumId: body.albumId } : {}),
    ...(body.echo ? { echo: {} } : {}),
    ...(body.platformAuto ? { platformAuto: true } : {}),
    ...(body.phones ? { phones: body.phones } : {}),
  };
  const [r] = await runInbound(body.accountId, [ev]);
  return {
    messageId: r?.messageId ?? null,
    clientId: r?.clientId ?? null,
    dealId: r?.dealId ?? null,
    isNewClient: r?.isNewClient ?? false,
    isNewDeal: r?.isNewDeal ?? false,
    duplicate: r?.duplicate ?? false,
    externalId,
  };
}

export async function simulateStatus(body: {
  messageId: string;
  status: string;
  reason?: string | undefined;
}) {
  const ref = await prisma.messageExternalRef.findFirst({
    where: { messageId: body.messageId },
    orderBy: { part: 'asc' },
  });
  if (!ref) throw new AppError('MESSAGE_NOT_FOUND');
  await testAccount(ref.channelAccountId);
  await runInbound(ref.channelAccountId, [
    {
      kind: 'status',
      externalId: ref.externalId,
      status: body.status,
      at: new Date().toISOString(),
      ...(body.reason ? { reason: body.reason } : {}),
    },
  ]);
}

export async function simulateReadUpTo(body: { accountId: string; externalId: string; at: Date }) {
  await testAccount(body.accountId);
  await runInbound(body.accountId, [
    { kind: 'readUpTo', from: { externalId: body.externalId }, at: body.at.toISOString() },
  ]);
}

export async function simulateEdit(body: { accountId: string; externalId: string; text: string }) {
  await testAccount(body.accountId);
  await runInbound(body.accountId, [
    { kind: 'edited', externalId: body.externalId, text: body.text, at: new Date().toISOString() },
  ]);
}

export async function simulateDelete(body: { accountId: string; externalId: string }) {
  await testAccount(body.accountId);
  await runInbound(body.accountId, [
    { kind: 'deleted', externalId: body.externalId, at: new Date().toISOString() },
  ]);
}

export async function getOutbox(accountId: string) {
  await testAccount(accountId);
  return { items: await readOutbox(accountId) };
}
