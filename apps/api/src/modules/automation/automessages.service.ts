import type { AutoMessageCreateBody, AutoMessagePatchBody } from '@azauto/shared';
import type { AutoMessageRule } from '../../generated/prisma/client.js';
import { metaOf, type Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { isUniqueViolation, prisma, transaction, type Tx } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { getFile } from '../files/files.service.js';
import { listStages } from '../pipeline/pipeline.service.js';

/**
 * 6.6.14 `AutoMessageRule` CRUD (`automation.manage`, joriy segment). Har o'zgarish `AuditLog`ga
 * (`auto_message.create|update|delete`). Taymerlar shu qoidalardan `stage_auto_message` ichida.
 */

/** 6.6.14: ilova fayli 2 MB gacha (`createFileFromStream({ purpose: 'AUTO_MESSAGE', maxBytes })`). */
export const AUTO_MESSAGE_FILE_MAX_BYTES = 2 * 1024 * 1024;

export interface AutoMessageView {
  id: string;
  segment: string;
  stageId: string | null;
  dealStatus: 'WON' | 'LOST' | null;
  enabled: boolean;
  delayHours: number;
  maxPerDeal: number;
  sendFrom: string;
  sendTo: string;
  textUz: string;
  textRu: string;
  attachmentFileId: string | null;
  attachment: { id: string; name: string; mime: string; size: number } | null;
  updatedById: string | null;
  updatedAt: string;
  version: number;
}

type Target =
  | {
      type: 'STAGE';
      stageId: string;
      nameUz: string;
      nameRu: string | null;
      role: string | null;
      position: number;
    }
  | { type: 'STATUS'; dealStatus: 'WON' | 'LOST' };

async function view(r: AutoMessageRule, db: Tx | typeof prisma = prisma): Promise<AutoMessageView> {
  const f = r.attachmentFileId ? await getFile(r.attachmentFileId, { tx: db }) : null;
  return {
    id: r.id,
    segment: r.segment,
    stageId: r.stageId,
    dealStatus: (r.dealStatus as 'WON' | 'LOST' | null) ?? null,
    enabled: r.enabled,
    delayHours: r.delayHours,
    maxPerDeal: r.maxPerDeal,
    sendFrom: r.sendFrom,
    sendTo: r.sendTo,
    textUz: r.textUz,
    textRu: r.textRu,
    attachmentFileId: r.attachmentFileId,
    attachment: f ? { id: f.id, name: f.name, mime: f.mime, size: f.size } : null,
    updatedById: r.updatedById,
    updatedAt: r.updatedAt.toISOString(),
    version: r.version,
  };
}

const auditOf = (r: AutoMessageRule) => ({
  segment: r.segment,
  stageId: r.stageId,
  dealStatus: r.dealStatus,
  enabled: r.enabled,
  delayHours: r.delayHours,
  maxPerDeal: r.maxPerDeal,
  sendFrom: r.sendFrom,
  sendTo: r.sendTo,
  textUz: r.textUz,
  textRu: r.textRu,
  attachmentFileId: r.attachmentFileId,
});

async function checkFile(id: string | null | undefined, tx: Tx): Promise<void> {
  if (!id) return;
  const f = await getFile(id, { tx });
  if (!f || f.status !== 'READY' || f.size > AUTO_MESSAGE_FILE_MAX_BYTES) {
    throw new AppError('AUTO_MESSAGE_FILE_INVALID', { details: { fileId: id } });
  }
}

/** Yoqilgan qoidada matn ham, fayl ham yo'q → `AUTO_MESSAGE_TEXT_REQUIRED`. */
function checkContent(r: {
  enabled: boolean;
  textUz: string;
  textRu: string;
  attachmentFileId: string | null;
}): void {
  if (r.enabled && !r.textUz.trim() && !r.textRu.trim() && !r.attachmentFileId) {
    throw new AppError('AUTO_MESSAGE_TEXT_REQUIRED');
  }
}

/** `GET /automation/auto-messages`: o'chirilmagan bosqichlar (`position`) + `WON` + `LOST`. */
export async function listAutoMessages(
  actor: Actor,
): Promise<{ items: Array<{ target: Target; rule: AutoMessageView | null }> }> {
  const [stages, rules] = await Promise.all([
    listStages(actor.segment),
    prisma.autoMessageRule.findMany({ where: { segment: actor.segment } }),
  ]);
  const byStage = new Map(rules.filter((r) => r.stageId).map((r) => [r.stageId!, r]));
  const byStatus = new Map(rules.filter((r) => r.dealStatus).map((r) => [r.dealStatus!, r]));
  const items: Array<{ target: Target; rule: AutoMessageView | null }> = [];
  for (const s of stages) {
    const r = byStage.get(s.id);
    items.push({
      target: {
        type: 'STAGE',
        stageId: s.id,
        nameUz: s.nameUz,
        nameRu: s.nameRu,
        role: s.role ?? null,
        position: s.position,
      },
      rule: r ? await view(r) : null,
    });
  }
  for (const st of ['WON', 'LOST'] as const) {
    const r = byStatus.get(st);
    items.push({ target: { type: 'STATUS', dealStatus: st }, rule: r ? await view(r) : null });
  }
  return { items };
}

/** `POST /automation/auto-messages` → `201`. */
export async function createAutoMessage(
  actor: Actor,
  body: AutoMessageCreateBody,
): Promise<AutoMessageView> {
  try {
    return await transaction(async (tx) => {
      if (body.stageId) {
        const st = await tx.pipelineStage.findUnique({
          where: { id: body.stageId },
          select: { segment: true, isDeleted: true },
        });
        if (!st || st.isDeleted || st.segment !== actor.segment) {
          throw new AppError('AUTO_MESSAGE_TARGET_INVALID', { details: { stageId: body.stageId } });
        }
      }
      const attachmentFileId = body.attachmentFileId ?? null;
      await checkFile(attachmentFileId, tx);
      checkContent({ ...body, attachmentFileId });
      const exists = await tx.autoMessageRule.findFirst({
        where: body.stageId
          ? { segment: actor.segment, stageId: body.stageId }
          : { segment: actor.segment, dealStatus: body.dealStatus! },
        select: { id: true },
      });
      if (exists) throw new AppError('AUTO_MESSAGE_EXISTS', { details: { id: exists.id } });
      const r = await tx.autoMessageRule.create({
        data: {
          segment: actor.segment,
          stageId: body.stageId ?? null,
          dealStatus: body.dealStatus ?? null,
          enabled: body.enabled,
          delayHours: body.delayHours,
          maxPerDeal: body.maxPerDeal,
          sendFrom: body.sendFrom,
          sendTo: body.sendTo,
          textUz: body.textUz,
          textRu: body.textRu,
          attachmentFileId,
          updatedById: actor.userId,
        },
      });
      await writeAudit(tx, metaOf(actor), {
        action: 'auto_message.create',
        entityType: 'AutoMessageRule',
        entityId: r.id,
        after: auditOf(r),
      });
      return view(r, tx);
    });
  } catch (err) {
    // Parallel ikki so'rov: noyob indeks ikkinchisini to'xtatadi.
    if (isUniqueViolation(err)) throw new AppError('AUTO_MESSAGE_EXISTS');
    throw err;
  }
}

/** `PATCH /automation/auto-messages/:id` (`version` bilan). */
export async function patchAutoMessage(
  actor: Actor,
  id: string,
  body: AutoMessagePatchBody,
): Promise<AutoMessageView> {
  return transaction(async (tx) => {
    const cur = await tx.autoMessageRule.findFirst({ where: { id, segment: actor.segment } });
    if (!cur) throw new AppError('AUTO_MESSAGE_NOT_FOUND');
    if (cur.version !== body.version) {
      throw new AppError('CONFLICT', { details: { version: cur.version } });
    }
    const next = {
      enabled: body.enabled ?? cur.enabled,
      delayHours: body.delayHours ?? cur.delayHours,
      maxPerDeal: body.maxPerDeal ?? cur.maxPerDeal,
      sendFrom: body.sendFrom ?? cur.sendFrom,
      sendTo: body.sendTo ?? cur.sendTo,
      textUz: body.textUz ?? cur.textUz,
      textRu: body.textRu ?? cur.textRu,
      attachmentFileId:
        body.attachmentFileId === undefined ? cur.attachmentFileId : body.attachmentFileId,
    };
    if (next.sendFrom === next.sendTo) {
      throw validationError({ sendTo: ['START_EQUALS_END'] });
    }
    if (next.attachmentFileId !== cur.attachmentFileId) await checkFile(next.attachmentFileId, tx);
    checkContent(next);
    const { count } = await tx.autoMessageRule.updateMany({
      where: { id, version: body.version },
      data: { ...next, updatedById: actor.userId, version: { increment: 1 } },
    });
    if (count === 0) throw new AppError('CONFLICT');
    const r = (await tx.autoMessageRule.findUnique({ where: { id } }))!;
    await writeAudit(tx, metaOf(actor), {
      action: 'auto_message.update',
      entityType: 'AutoMessageRule',
      entityId: id,
      before: auditOf(cur),
      after: auditOf(r),
    });
    return view(r, tx);
  });
}

/** `DELETE /automation/auto-messages/:id` → `204`. */
export async function deleteAutoMessage(actor: Actor, id: string): Promise<void> {
  await transaction(async (tx) => {
    const cur = await tx.autoMessageRule.findFirst({ where: { id, segment: actor.segment } });
    if (!cur) throw new AppError('AUTO_MESSAGE_NOT_FOUND');
    await tx.autoMessageRule.delete({ where: { id } });
    await writeAudit(tx, metaOf(actor), {
      action: 'auto_message.delete',
      entityType: 'AutoMessageRule',
      entityId: id,
      before: auditOf(cur),
    });
  });
}
