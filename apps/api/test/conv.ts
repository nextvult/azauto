import { randomUUID } from 'node:crypto';
import type { Job } from 'bullmq';
import type { Segment, TestInboundBody } from '@azauto/shared';
import { startConversationWorkers } from '../src/jobs/conversations.js';
import { domainEvents, type DomainEventJobData } from '../src/lib/domainEvents.js';
import { prisma } from '../src/lib/prisma.js';
import { createWorker, QUEUES } from '../src/lib/queue.js';
import { ensureTestChannel } from '../src/modules/conversations/accounts.service.js';
import { registerConversations } from '../src/modules/conversations/conversations.listeners.js';
import { inboundConfig } from '../src/modules/conversations/inbound.js';
import { outboundConfig } from '../src/modules/conversations/outbound.js';
import { simulateInbound } from '../src/modules/conversations/testChannel.service.js';
import { readOutbox } from '../src/modules/conversations/testChannel.adapter.js';
import { seedCrm } from './crm.js';
import { api, bearer, waitFor } from './helpers.js';

/** 2-modul testlari uchun yordamchilar. */

export let accounts: Record<Segment, string> = { RETAIL: '', WHOLESALE: '' };

/** Har fayl `beforeAll`da: tinglovchilar, TEST adapter, worker'lar (tez qayta urinish bilan). */
export function startConvWorkers(o: { domainEvents?: boolean } = {}) {
  registerConversations();
  outboundConfig.retryDelaysMs = [30, 30, 30, 30, 30, 30, 30, 30, 30, 30];
  inboundConfig.echoDelayMs = 0;
  inboundConfig.mediaDelaysMs = [20, 20, 20, 20, 20];
  const workers = startConversationWorkers({ maintenance: false });
  if (o.domainEvents) {
    workers.push(
      createWorker(
        QUEUES.domainEvents,
        (job: Job<DomainEventJobData>) => domainEvents.processJob(job),
        {
          concurrency: 5,
        },
      ),
    );
  }
  return workers;
}

/** Har test `beforeEach`da (jadvallar tozalangandan keyin). */
export async function seedConv(): Promise<Record<Segment, string>> {
  await seedCrm();
  accounts = await ensureTestChannel();
  return accounts;
}

let extSeq = 0;
export function nextExternalId(): string {
  extSeq += 1;
  return `tg-${Date.now().toString(36)}-${extSeq}`;
}

/** TEST kanalidan kiruvchi xabar (haqiqiy oqim: `inbound` navbati). */
export function inbound(body: Partial<TestInboundBody> & { from?: TestInboundBody['from'] } = {}) {
  return simulateInbound({
    accountId: accounts.RETAIL,
    type: 'TEXT',
    text: 'Salom',
    from: { externalId: nextExternalId(), displayName: 'Mijoz' },
    ...body,
  });
}

/** Xodim nomidan yuborish (API). */
export function sendAs(token: string, clientId: string, body: Record<string, unknown> = {}) {
  return api()
    .post(`/api/v1/conversations/${clientId}/messages`)
    .set(bearer(token))
    .send({
      clientMessageId: randomUUID(),
      mode: 'MESSAGE',
      text: 'Javob',
      expectedOwnerId: null,
      ...body,
    });
}

export async function waitStatus(messageId: string, status: string | string[], timeoutMs = 8000) {
  const list = Array.isArray(status) ? status : [status];
  await waitFor(async () => {
    const m = await prisma.message.findUnique({
      where: { id: messageId },
      select: { status: true },
    });
    return !!m?.status && list.includes(m.status);
  }, timeoutMs);
  return prisma.message.findUniqueOrThrow({ where: { id: messageId } });
}

export const outbox = (segment: Segment = 'RETAIL') => readOutbox(accounts[segment]);

export async function setAccountConfig(segment: Segment, config: Record<string, unknown>) {
  await prisma.channelAccount.update({
    where: { id: accounts[segment] },
    data: { config: config as never },
  });
}

export const conv = (clientId: string) =>
  prisma.conversation.findUniqueOrThrow({ where: { clientId } });

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
