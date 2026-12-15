import type { DraftPutBody } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { prisma } from '../../lib/prisma.js';
import { requireVisibleClient } from './inbox.service.js';

/** Qoralamalar (2.13): har xodim va har mijoz uchun alohida. */

export async function getDraft(actor: Actor, clientId: string) {
  await requireVisibleClient(actor, clientId);
  return prisma.messageDraft.findUnique({
    where: { userId_clientId: { userId: actor.userId, clientId } },
  });
}

/** `PUT` idempotent; matn bo'sh va fayl yo'q bo'lsa qoralama o'chiriladi. */
export async function putDraft(actor: Actor, clientId: string, body: DraftPutBody) {
  await requireVisibleClient(actor, clientId);
  const key = { userId_clientId: { userId: actor.userId, clientId } };
  if (!body.text.trim() && !body.fileIds.length) {
    await prisma.messageDraft.deleteMany({ where: { userId: actor.userId, clientId } });
    return null;
  }
  const data = {
    mode: body.mode,
    text: body.text,
    replyToId: body.replyToId ?? null,
    fileIds: body.fileIds,
    targetKey: body.targetKey ?? null,
  };
  return prisma.messageDraft.upsert({
    where: key,
    create: { userId: actor.userId, clientId, ...data },
    update: data,
  });
}

export async function deleteDraft(actor: Actor, clientId: string): Promise<void> {
  await requireVisibleClient(actor, clientId);
  await prisma.messageDraft.deleteMany({ where: { userId: actor.userId, clientId } });
}
