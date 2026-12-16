import { parseFreeWorkText } from '@azauto/shared';
import { assertPermission, type BotActor } from '../../lib/botActor.js';
import { AppError } from '../../lib/errors.js';
import { prisma } from '../../lib/prisma.js';
import { dayRange } from '../delivery/common.js';
import { D, money } from '../sales/money.js';
import { addWork, listMasterServices, masterToday, workView } from './master.service.js';

/**
 * Usta boti uchun yadro funksiyalari (8.7.4, S.3.9). Hammasi `actor` oladi (`master.self`).
 * `sourceKey` — Telegram `callback_query.id`: takror kelsa mavjud yozuv qaytadi.
 */

async function assertActiveMaster(actor: BotActor) {
  assertPermission(actor, 'master.self');
  const u = await prisma.user.findUnique({
    where: { id: actor.userId },
    select: { role: true, isActive: true, deletedAt: true },
  });
  if (!u || u.role !== 'MASTER' || !u.isActive || u.deletedAt) throw new AppError('MASTER_INVALID');
}

/** 🔧 Ish qo'shish → xizmat tugmalari. */
export async function listServices() {
  return listMasterServices();
}

/** Ro'yxatdan ish: darhol `APPROVED`, summa xizmat narxiga teng (8.7.3 (1)). */
export async function addListedWork(
  actor: BotActor,
  serviceId: string,
  o: { sourceKey?: string } = {},
) {
  await assertActiveMaster(actor);
  const s = await prisma.masterService.findFirst({ where: { id: serviceId, isDeleted: false } });
  if (!s) throw new AppError('MASTER_SERVICE_NOT_FOUND');
  const { work } = await addWork({
    masterId: actor.userId,
    kind: 'LISTED',
    serviceId: s.id,
    title: s.name,
    amountUzs: D(s.priceUzs),
    workedAt: new Date(),
    status: 'APPROVED',
    createdById: actor.userId,
    createdVia: 'BOT',
    sourceKey: o.sourceKey,
  });
  return { work: workView(work), today: await masterToday(actor.userId) };
}

/** ✏️ Boshqa ish: usta botda yozsa `PENDING` — admin tasdiqlamaguncha oylikka kirmaydi. */
export async function addFreeWork(
  actor: BotActor,
  input: { title: string; amountUzs: string },
  o: { sourceKey?: string } = {},
) {
  await assertActiveMaster(actor);
  const title = input.title.trim();
  if (
    !title ||
    title.length > 200 ||
    !/^\d{1,12}(\.\d{1,2})?$/.test(input.amountUzs) ||
    !D(input.amountUzs).greaterThan(0)
  ) {
    throw new AppError('MASTER_WORK_TEXT_INVALID');
  }
  const { work } = await addWork({
    masterId: actor.userId,
    kind: 'FREE',
    serviceId: null,
    title,
    amountUzs: D(input.amountUzs),
    workedAt: new Date(),
    status: 'PENDING',
    createdById: actor.userId,
    createdVia: 'BOT',
    sourceKey: o.sourceKey,
  });
  return { work: workView(work), today: await masterToday(actor.userId) };
}

/** 📊 Bugun: bugungi ishlar va jami. */
export async function getMyWorkToday(actor: BotActor) {
  assertPermission(actor, 'master.self');
  const r = await dayRange();
  const works = await prisma.masterWork.findMany({
    where: { masterId: actor.userId, deletedAt: null, workedAt: { gte: r.from, lt: r.to } },
    orderBy: [{ workedAt: 'asc' }, { id: 'asc' }],
  });
  return {
    works: works.map((w) => ({
      workedAt: w.workedAt,
      title: w.title,
      amountUzs: money(w.amountUzs),
      status: w.status,
    })),
    today: await masterToday(actor.userId),
  };
}

export { parseFreeWorkText };
