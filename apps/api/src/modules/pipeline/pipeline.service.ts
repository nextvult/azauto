import type { Segment, StageRole, StagesPutBody } from '@azauto/shared';
import { metaOf, type Actor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import { advisoryLock, prisma, transaction, type Db } from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';

/** Voronka bosqichlari (1.3). */

export const stageSelect = {
  id: true,
  segment: true,
  position: true,
  nameUz: true,
  nameRu: true,
  color: true,
  role: true,
} as const;

export type Stage = {
  id: string;
  segment: Segment;
  position: number;
  nameUz: string;
  nameRu: string | null;
  color: string;
  role: StageRole | null;
};

export async function listStages(segment: Segment, db: Db = prisma): Promise<Stage[]> {
  return db.pipelineStage.findMany({
    where: { segment, isDeleted: false },
    orderBy: { position: 'asc' },
    select: stageSelect,
  });
}

/** `getFirstStage` (S.3.2): `position` bo'yicha eng kichik o'chirilmagan bosqich. */
export async function getFirstStage(segment: Segment, db: Db = prisma): Promise<Stage> {
  const s = await db.pipelineStage.findFirst({
    where: { segment, isDeleted: false },
    orderBy: { position: 'asc' },
    select: stageSelect,
  });
  // Seed har segmentda kamida bitta bosqich yaratadi, PUT esa bo'sh ro'yxatni rad etadi.
  if (!s) throw new Error(`Voronkada bosqich yo'q: ${segment}`);
  return s;
}

/** `getStageByRole` (S.3.2). `role` berilmasa — 1-bosqich. */
export async function getStageByRole(
  segment: Segment,
  role?: StageRole,
  db: Db = prisma,
): Promise<Stage | null> {
  if (!role) return getFirstStage(segment, db);
  return db.pipelineStage.findFirst({
    where: { segment, role, isDeleted: false },
    select: stageSelect,
  });
}

/** Faol bosqich (joriy segment, o'chirilmagan). Aks holda `400 STAGE_INVALID`. */
export async function requireStage(db: Db, segment: Segment, stageId: string): Promise<Stage> {
  const s = await db.pipelineStage.findFirst({
    where: { id: stageId, segment, isDeleted: false },
    select: stageSelect,
  });
  if (!s) throw new AppError('STAGE_INVALID', { details: { stageId } });
  return s;
}

/** 1.3.5: butun ro'yxat bitta tranzaksiyada. Ro'yxatda yo'q bosqich o'chiriladi. */
export async function saveStages(actor: Actor, body: StagesPutBody): Promise<Stage[]> {
  const segment = actor.segment;
  const roles = body.stages.map((s) => s.role).filter((r): r is StageRole => !!r);
  const dupRole = roles.find((r, i) => roles.indexOf(r) !== i);
  if (dupRole) throw validationError({ stages: ['DUPLICATE_ROLE'] }, { role: dupRole });
  const ids = body.stages.map((s) => s.id).filter((id): id is string => !!id);
  if (new Set(ids).size !== ids.length) throw validationError({ stages: ['DUPLICATE_ID'] });

  await transaction(async (tx) => {
    await advisoryLock(tx, `crm:stages:${segment}`);
    const before = await listStages(segment, tx);
    const existing = new Set(before.map((s) => s.id));
    const unknown = ids.find((id) => !existing.has(id));
    if (unknown) throw new AppError('STAGE_INVALID', { details: { stageId: unknown } });

    const removed = before.filter((s) => !ids.includes(s.id));
    if (removed.length) {
      const busy = await tx.deal.groupBy({
        by: ['stageId'],
        where: { stageId: { in: removed.map((s) => s.id) }, status: 'OPEN' },
        _count: { _all: true },
      });
      if (busy.length) {
        throw new AppError('STAGE_NOT_EMPTY', {
          details: { stageId: busy[0]!.stageId, count: busy[0]!._count._all },
        });
      }
      await tx.pipelineStage.updateMany({
        where: { id: { in: removed.map((s) => s.id) } },
        data: { isDeleted: true, role: null },
      });
    }
    // Rollar almashganda qisman noyob indeks vaqtincha buzilmasligi uchun avval tozalanadi.
    await tx.pipelineStage.updateMany({
      where: { segment, isDeleted: false },
      data: { role: null },
    });
    for (const [position, s] of body.stages.entries()) {
      const data = {
        position,
        nameUz: s.nameUz,
        nameRu: s.nameRu || null,
        color: s.color,
        role: s.role ?? null,
      };
      if (s.id) await tx.pipelineStage.update({ where: { id: s.id }, data });
      else await tx.pipelineStage.create({ data: { ...data, segment } });
    }
    const after = await listStages(segment, tx);
    await writeAudit(tx, metaOf(actor), {
      action: 'pipeline.update',
      entityType: 'PipelineStage',
      entityId: segment,
      before: { stages: before },
      after: { stages: after },
    });
  });
  return listStages(segment);
}

/** 1.3.6: yangi bazada standart bosqichlar (seed). Bosqich bor segmentga tegmaydi. */
export const DEFAULT_STAGES: Record<
  Segment,
  Array<{ nameUz: string; nameRu: string; color: string; role?: StageRole }>
> = {
  RETAIL: [
    { nameUz: "Yangi so'rov", nameRu: 'Новый запрос', color: '#3b82f6', role: 'NEW' },
    {
      nameUz: 'Avtomobil aniqlanmoqda',
      nameRu: 'Уточнение авто',
      color: '#8b5cf6',
      role: 'VEHICLE',
    },
    { nameUz: 'Qiziqmoqda', nameRu: 'Интересуется', color: '#f59e0b', role: 'INTERESTED' },
    { nameUz: 'Narx berildi', nameRu: 'Цена отправлена', color: '#10b981', role: 'PRICE_GIVEN' },
    { nameUz: 'Qayta aloqa', nameRu: 'Повторная связь', color: '#ef4444', role: 'FOLLOW_UP' },
  ],
  WHOLESALE: [
    { nameUz: "Yangi so'rov", nameRu: 'Новый запрос', color: '#3b82f6', role: 'NEW' },
    { nameUz: 'Prays yuborildi', nameRu: 'Прайс отправлен', color: '#8b5cf6' },
    { nameUz: 'Sinov buyurtma', nameRu: 'Пробный заказ', color: '#f59e0b' },
    { nameUz: 'Doimiy mijoz', nameRu: 'Постоянный клиент', color: '#10b981' },
  ],
};

export async function ensureDefaultStages(db: Db = prisma): Promise<void> {
  for (const segment of Object.keys(DEFAULT_STAGES) as Segment[]) {
    const count = await db.pipelineStage.count({ where: { segment, isDeleted: false } });
    if (count > 0) continue;
    await db.pipelineStage.createMany({
      data: DEFAULT_STAGES[segment].map((s, position) => ({ ...s, segment, position })),
    });
  }
}
