import type { Locale, Segment, TemplateCreateBody, TemplatePatchBody } from '@azauto/shared';
import type { Actor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { advisoryLock, prisma, transaction, type Tx } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { getBasicUsers } from '../users/users.service.js';
import { getTemplateVariables } from './hooks.js';
import { requireVisibleClient } from './inbox.service.js';

/** Tayyor javoblar (2.12). */

const cacheKey = (segment: Segment) => `templates:${segment}`;
const CACHE_TTL_SEC = 3600;

const select = {
  id: true,
  segment: true,
  command: true,
  name: true,
  textUz: true,
  textRu: true,
  channels: true,
  position: true,
  updatedAt: true,
  version: true,
} as const;

async function invalidate() {
  await redis.del(cacheKey('RETAIL'), cacheKey('WHOLESALE'));
}

/** `GET /templates`: joriy segment uchun (`segment = joriy` yoki `null`), `position` bo'yicha. */
export async function listTemplates(actor: Actor) {
  const cached = await redis.get(cacheKey(actor.segment));
  if (cached) return JSON.parse(cached) as { items: unknown[] };
  const items = await prisma.messageTemplate.findMany({
    where: { OR: [{ segment: actor.segment }, { segment: null }] },
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select,
  });
  const out = { items };
  await redis.set(cacheKey(actor.segment), JSON.stringify(out), 'EX', CACHE_TTL_SEC);
  return out;
}

function requireText(t: { textUz: string; textRu: string }) {
  if (!t.textUz.trim() && !t.textRu.trim()) throw new AppError('TEMPLATE_TEXT_REQUIRED');
}

/** 2.12.2: buyruq segmentda ko'rinadigan shablonlar orasida noyob (qulf ostida). */
async function assertCommandFree(
  tx: Tx,
  command: string,
  segment: Segment | null,
  exceptId?: string,
) {
  await advisoryLock(tx, 'templates:command');
  const clash = await tx.messageTemplate.findFirst({
    where: {
      command,
      ...(exceptId ? { id: { not: exceptId } } : {}),
      ...(segment ? { OR: [{ segment }, { segment: null }] } : {}),
    },
    select: { id: true },
  });
  if (clash) throw new AppError('TEMPLATE_COMMAND_TAKEN', { details: { command, id: clash.id } });
}

export async function createTemplate(actor: Actor, body: TemplateCreateBody) {
  requireText(body);
  const row = await transaction(async (tx) => {
    await assertCommandFree(tx, body.command, body.segment);
    const max = await tx.messageTemplate.aggregate({ _max: { position: true } });
    return tx.messageTemplate.create({
      data: {
        segment: body.segment,
        command: body.command,
        name: body.name,
        textUz: body.textUz,
        textRu: body.textRu,
        channels: body.channels,
        position: body.position ?? (max._max.position ?? -1) + 1,
        createdById: actor.userId,
      },
      select,
    });
  });
  await invalidate();
  return row;
}

export async function updateTemplate(_actor: Actor, id: string, body: TemplatePatchBody) {
  const row = await transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "MessageTemplate" WHERE id = ${id}::uuid FOR UPDATE`;
    const cur = await tx.messageTemplate.findUnique({ where: { id } });
    if (!cur) throw new AppError('TEMPLATE_NOT_FOUND');
    if (cur.version !== body.version)
      throw new AppError('CONFLICT', { details: { version: cur.version } });
    const next = {
      segment: body.segment !== undefined ? body.segment : cur.segment,
      command: body.command ?? cur.command,
      textUz: body.textUz ?? cur.textUz,
      textRu: body.textRu ?? cur.textRu,
    };
    requireText(next);
    if (next.command !== cur.command || next.segment !== cur.segment) {
      await assertCommandFree(tx, next.command, next.segment, id);
    }
    return tx.messageTemplate.update({
      where: { id },
      data: {
        ...next,
        ...(body.name !== undefined ? { name: body.name } : {}),
        ...(body.channels !== undefined ? { channels: body.channels } : {}),
        ...(body.position !== undefined ? { position: body.position } : {}),
        version: { increment: 1 },
      },
      select,
    });
  });
  await invalidate();
  return row;
}

/** Qattiq o'chirish; `Message.templateId` `null` bo'ladi (2.12.3). */
export async function deleteTemplate(id: string): Promise<void> {
  await transaction(async (tx) => {
    const r = await tx.messageTemplate.deleteMany({ where: { id } });
    if (!r.count) throw new AppError('TEMPLATE_NOT_FOUND');
    await tx.message.updateMany({ where: { templateId: id }, data: { templateId: null } });
  });
  await invalidate();
}

export async function orderTemplates(ids: string[]): Promise<void> {
  await transaction(async (tx) => {
    for (const [i, id] of ids.entries()) {
      await tx.messageTemplate.updateMany({ where: { id }, data: { position: i } });
    }
  });
  await invalidate();
}

const FALLBACK = {
  client: { uz: 'mijoz', ru: 'клиент' },
  car: { uz: 'mashinangiz', ru: 'ваш автомобиль' },
} as const;

/** 2.12.5: ichki o'zgaruvchilar; `{buyurtma}`, `{qarz}` — 4 va 9-modullar ulaydi. */
async function builtinVariable(
  name: string,
  ctx: { clientId: string; userId: string; locale: Locale },
): Promise<string | null | undefined> {
  switch (name) {
    case 'client': {
      const c = await prisma.client.findUnique({
        where: { id: ctx.clientId },
        select: { name: true },
      });
      const n = c?.name?.trim() ?? '';
      return !n || /^[\d\s+()-]+$/.test(n) ? FALLBACK.client[ctx.locale] : n;
    }
    case 'operator':
      return (await getBasicUsers([ctx.userId]))[0]?.name ?? '';
    case 'mashina': {
      const deal = await prisma.deal.findFirst({
        where: { clientId: ctx.clientId, status: { in: ['UNSORTED', 'OPEN', 'SPAM'] } },
        select: { vehicleId: true },
      });
      const v =
        (deal?.vehicleId
          ? await prisma.clientVehicle.findUnique({ where: { id: deal.vehicleId } })
          : null) ??
        (await prisma.clientVehicle.findFirst({
          where: { clientId: ctx.clientId },
          orderBy: { createdAt: 'asc' },
        }));
      return v ? [v.model, v.year].filter(Boolean).join(' ') : FALLBACK.car[ctx.locale];
    }
    case 'buyurtma':
    case 'qarz':
      return null;
    default:
      return undefined;
  }
}

/** `POST /templates/:id/render` → `{ text, locale, missing }` (2.12.4–2.12.5). */
export async function renderTemplate(actor: Actor, id: string, clientId: string) {
  const t = await prisma.messageTemplate.findFirst({
    where: { id, OR: [{ segment: actor.segment }, { segment: null }] },
  });
  if (!t) throw new AppError('TEMPLATE_NOT_FOUND');
  const client = await requireVisibleClient(actor, clientId);
  const locale: Locale = client.locale;
  const primary = locale === 'ru' ? t.textRu : t.textUz;
  const text = primary.trim() ? primary : locale === 'ru' ? t.textUz : t.textRu;
  const ctx = { clientId, userId: actor.userId, locale };
  const names = [...new Set([...text.matchAll(/\{([\p{L}\p{N}_]+)\}/gu)].map((m) => m[1]!))];
  const values = new Map<string, string>();
  const missing: string[] = [];
  const registered = getTemplateVariables();
  for (const name of names) {
    const custom = registered.get(name);
    const v = custom ? await custom(ctx) : await builtinVariable(name, ctx);
    if (v === undefined) continue; // noma'lum — o'zgarmasdan qoladi
    if (v === null || v === '') {
      missing.push(name);
      values.set(name, '');
    } else {
      values.set(name, v);
    }
  }
  const out = text.replace(/\{([\p{L}\p{N}_]+)\}/gu, (all, n: string) =>
    values.has(n) ? values.get(n)! : all,
  );
  return { text: out, locale, missing };
}

/** Boshlang'ich shablonlar (2.12.6): jadval bo'sh bo'lsa seed'dan. */
export async function ensureDefaultTemplates(
  items: Array<{
    command: string;
    name: string;
    textUz: string;
    textRu: string;
    channels?: Array<'SMS'>;
  }>,
): Promise<number> {
  if (await prisma.messageTemplate.count()) return 0;
  await prisma.messageTemplate.createMany({
    data: items.map((t, i) => ({ ...t, channels: t.channels ?? [], position: i })),
  });
  await invalidate();
  return items.length;
}
