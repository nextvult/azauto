import { randomBytes } from 'node:crypto';
import { ROLE_PERMISSIONS, ROLE_SEGMENT, type Locale, type Role } from '@azauto/shared';
import type { Actor } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { localDate } from '../../../lib/time.js';
import { getSalesToday } from '../../analytics/staff.service.js';
import { writeAudit } from '../../audit/audit.service.js';
import { listAwaitingReply } from '../../conversations/state.service.js';
import { getCompanyTimezone, getSetting } from '../../settings/settings.service.js';
import { attendanceReminders } from '../../staff/attendance.service.js';
import { cancelDayOff, listDayOffOptions, setDayOff } from '../../staff/schedule.service.js';
import { listOpenTasksSummary, listTasksForDigest } from '../../tasks/auto.service.js';
import '../integrations.events.js';
import { callBot, getBot, TgApiError, waitRateLimit } from './botApi.js';
import type { TgMessage, TgUpdate } from './business.js';
import { t } from './texts.js';

/**
 * Kompaniya Telegram boti — xodimlar uchun (9.14): bog'lash, menyular, tugmalar.
 * Bot faqat menyu tugmasiga yoki o'zi boshlagan muloqotga javob beradi.
 */

const LINK_TTL_SEC = 15 * 60;
const CB_TTL_SEC = 7 * 86_400;
const STATE_TTL_SEC = 30 * 60;
const linkKey = (token: string) => `tg:link:${token}`;
const cbKey = (id: string) => `tg:cb:${id}`;
const stateKey = (chatId: string) => `tgbot:state:${chatId}`;

// --- Xodim keshi (`user.updated` / `user.deleted` tozalaydi) ---

export interface StaffUser {
  id: string;
  name: string;
  role: Role;
  locale: Locale;
  isActive: boolean;
  deleted: boolean;
}
const userCache = new Map<string, { at: number; u: StaffUser | null }>();
const USER_TTL_MS = 60_000;

export async function getStaffUser(userId: string): Promise<StaffUser | null> {
  const c = userCache.get(userId);
  if (c && Date.now() - c.at < USER_TTL_MS) return c.u;
  const r = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, role: true, locale: true, isActive: true, deletedAt: true },
  });
  const u: StaffUser | null = r
    ? {
        id: r.id,
        name: r.name,
        role: r.role,
        locale: r.locale,
        isActive: r.isActive,
        deleted: !!r.deletedAt,
      }
    : null;
  userCache.set(userId, { at: Date.now(), u });
  return u;
}
export function invalidateStaffUser(userId?: string): void {
  if (userId) userCache.delete(userId);
  else userCache.clear();
}

// --- Bog'lash (9.14.1) ---

export async function createLinkToken(actor: Actor, targetUserId?: string) {
  const userId = targetUserId ?? actor.userId;
  if (userId !== actor.userId && !actor.permissions.has('telegram.linkOthers')) {
    throw new AppError('FORBIDDEN');
  }
  const u = await getStaffUser(userId);
  if (!u || u.deleted || !u.isActive) throw new AppError('NOT_FOUND');
  const bot = await getBot();
  const username = bot ? (bot.row.config as { username?: string }).username : undefined;
  if (!bot || !username) throw new AppError('INTEGRATION_NOT_CONNECTED');
  const token = randomBytes(32).toString('base64url');
  await redis.set(linkKey(token), userId, 'EX', LINK_TTL_SEC);
  return {
    url: `https://t.me/${username}?start=${token}`,
    expiresAt: new Date(Date.now() + LINK_TTL_SEC * 1000).toISOString(),
  };
}

export async function unlinkStaff(userId: string, actor: Actor): Promise<void> {
  await transaction(async (tx) => {
    const row = await tx.telegramStaffLink.findUnique({ where: { userId } });
    if (!row) throw new AppError('NOT_FOUND');
    await tx.telegramStaffLink.delete({ where: { userId } });
    await writeAudit(
      tx,
      { actorId: actor.userId, ip: actor.ip, requestId: actor.requestId },
      {
        action: 'telegram.unlink',
        entityType: 'User',
        entityId: userId,
        before: { username: row.username },
        after: null,
      },
    );
    await domainEvents.emit('telegram.staff_unlinked', { userId }, { tx });
  });
}

export async function listStaffLinks() {
  const users = await prisma.user.findMany({
    where: { deletedAt: null, isActive: true },
    select: { id: true, name: true, role: true },
    orderBy: { name: 'asc' },
  });
  const links = await prisma.telegramStaffLink.findMany({
    where: { userId: { in: users.map((u) => u.id) } },
  });
  const by = new Map(links.map((l) => [l.userId, l]));
  const items = users.map((u) => {
    const l = by.get(u.id);
    return {
      userId: u.id,
      name: u.name,
      role: u.role,
      linked: !!l,
      isBlocked: l?.isBlocked ?? false,
      username: l?.username ?? null,
      linkedAt: l?.linkedAt ?? null,
    };
  });
  return { items, linked: items.filter((i) => i.linked).length, total: items.length };
}

/** `actor` = bog'langan xodim (9.14.3, S.2.1). Bog'lanmagan yoki faolsiz — `null`. */
export async function resolveBotActor(
  chatId: string,
  requestId = 'tg',
): Promise<(Actor & { via: 'BOT' }) | null> {
  const link = await prisma.telegramStaffLink.findUnique({ where: { chatId } });
  if (!link) return null;
  const u = await getStaffUser(link.userId);
  if (!u || u.deleted || !u.isActive) return null;
  return {
    userId: u.id,
    sessionId: 'telegram-bot',
    role: u.role,
    permissions: ROLE_PERMISSIONS[u.role],
    segment: ROLE_SEGMENT[u.role] ?? 'RETAIL',
    deviceType: 'MOBILE',
    ip: 'telegram',
    requestId,
    via: 'BOT',
  };
}

// --- Yuborish ---

export type BotSendResult = 'SENT' | 'BLOCKED' | 'RETRY' | 'FAILED';

/**
 * Xodim chatiga xabar. `403 bot was blocked` → `isBlocked = true` (`BLOCKED`).
 * `RETRY` — rate limit / vaqtincha xato (chaqiruvchi navbatga qo'yadi).
 */
export async function sendStaffMessage(
  chatId: string,
  text: string,
  extra: Record<string, unknown> = {},
): Promise<BotSendResult> {
  const bot = await getBot();
  if (!bot) return 'FAILED';
  if (!(await waitRateLimit(bot.row.id, chatId))) return 'RETRY';
  try {
    await callBot(
      bot.token,
      'sendMessage',
      { chat_id: chatId, text, ...extra },
      {
        integrationId: bot.row.id,
      },
    );
    return 'SENT';
  } catch (err) {
    if (err instanceof TgApiError) {
      if (err.blocked) {
        await prisma.telegramStaffLink.updateMany({ where: { chatId }, data: { isBlocked: true } });
        return 'BLOCKED';
      }
      if (err.status === 429 || err.status >= 500) return 'RETRY';
      logger.warn({ status: err.status, description: err.description }, 'telegram bot: xato');
      return 'FAILED';
    }
    const kind = (err as { kind?: string })?.kind;
    if (kind === 'CONNECT') return 'RETRY';
    logger.warn({ kind }, 'telegram bot: yuborilmadi');
    return 'FAILED';
  }
}

/** Tugma `callback_data = {action}:{qisqa id}`, payload Redis'da 7 kun. */
export async function makeCallback(
  userId: string,
  action: string,
  payload: Record<string, string>,
): Promise<string> {
  const id = randomBytes(9).toString('base64url');
  await redis.set(cbKey(id), JSON.stringify({ userId, action, payload }), 'EX', CB_TTL_SEC);
  return `${action}:${id}`.slice(0, 64);
}

// --- Menyular (9.14.3) ---

type MenuKey =
  | 'menu.myTasks'
  | 'menu.today'
  | 'menu.yesterday'
  | 'menu.recentCalls'
  | 'menu.tips'
  | 'menu.dayOff'
  | 'menu.team'
  | 'menu.sales'
  | 'menu.tasks'
  | 'menu.help';

const STAFF_MENU: MenuKey[][] = [
  ['menu.myTasks', 'menu.today', 'menu.yesterday'],
  ['menu.recentCalls', 'menu.tips'],
  ['menu.dayOff', 'menu.help'],
];
const ADMIN_MENU: MenuKey[][] = [
  ['menu.team', 'menu.sales'],
  ['menu.tasks', 'menu.help'],
];

const menuOf = (role: Role) => (role === 'ADMIN' ? ADMIN_MENU : STAFF_MENU);

function keyboard(role: Role, locale: Locale) {
  return {
    reply_markup: {
      keyboard: menuOf(role).map((row) => row.map((k) => ({ text: t(k, locale) }))),
      resize_keyboard: true,
      is_persistent: true,
    },
  };
}

/** 9.13 (murabbiy) tugmalari: provayder 9.13 qismi tomonidan ro'yxatdan o'tkaziladi. */
export interface CoachBotProvider {
  dailyReport(userId: string, date: string): Promise<string>;
  recentCalls(userId: string): Promise<string>;
  tips(userId: string): Promise<string>;
}
let coachProvider: CoachBotProvider | null = null;
export function registerCoachBotProvider(p: CoachBotProvider | null): void {
  coachProvider = p;
}

/** Tashqi (boshqa modul) tugma amallari: `ExternalMessage.buttons[].action`. */
export type BotAction = (actor: Actor, payload: Record<string, string>) => Promise<string | void>;
const botActions = new Map<string, BotAction>();
export function registerBotAction(action: string, fn: BotAction): void {
  botActions.set(action, fn);
}

async function today(): Promise<string> {
  return localDate(new Date(), await getCompanyTimezone());
}
function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function namesOf(ids: string[], model: 'user' | 'client'): Promise<Map<string, string>> {
  if (!ids.length) return new Map();
  const rows =
    model === 'user'
      ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
      : await prisma.client.findMany({
          where: { id: { in: ids } },
          select: { id: true, name: true },
        });
  return new Map(rows.map((r) => [r.id, r.name ?? '—']));
}

async function menuReply(
  key: MenuKey,
  actor: Actor,
  u: StaffUser,
  chatId: string,
): Promise<{ text: string; extra?: Record<string, unknown> }> {
  const L = u.locale;
  switch (key) {
    case 'menu.myTasks': {
      const d = await listTasksForDigest(u.id, { today: 8, overdue: 5 });
      const aw = await listAwaitingReply({ segment: actor.segment, ownerId: u.id, limit: 5 });
      const lines = [t('tasks.header', L, { today: d.today.length, overdue: d.overdue.length })];
      for (const x of [...d.overdue, ...d.today]) {
        lines.push(`• ${x.clientName}${x.text ? ` — ${x.text}` : ''}`);
      }
      if (aw.items.length) {
        const names = await namesOf(
          aw.items.map((i) => i.clientId),
          'client',
        );
        lines.push('', t('tasks.awaiting', L));
        for (const i of aw.items) lines.push(`• ${names.get(i.clientId) ?? '—'}`);
      }
      if (!d.today.length && !d.overdue.length && !aw.items.length) lines.push(t('tasks.none', L));
      return { text: lines.join('\n') };
    }
    case 'menu.today':
    case 'menu.yesterday': {
      if (!coachProvider) return { text: t('bot.not_available', L) };
      const date = key === 'menu.today' ? await today() : shiftDate(await today(), -1);
      return { text: await coachProvider.dailyReport(u.id, date) };
    }
    case 'menu.recentCalls':
      return {
        text: coachProvider ? await coachProvider.recentCalls(u.id) : t('bot.not_available', L),
      };
    case 'menu.tips':
      return { text: coachProvider ? await coachProvider.tips(u.id) : t('bot.not_available', L) };
    case 'menu.dayOff': {
      const dates = await listDayOffOptions(u.id, actor);
      if (!dates.length) return { text: t('dayoff.none', L) };
      await redis.set(stateKey(chatId), JSON.stringify({ menu: 'dayOff' }), 'EX', STATE_TTL_SEC);
      const rows: Array<Array<{ text: string; callback_data: string }>> = [];
      for (const date of dates.slice(0, 14)) {
        rows.push([
          { text: date, callback_data: await makeCallback(u.id, 'dayoff.set', { date }) },
        ]);
      }
      return {
        text: t('dayoff.pick', L),
        extra: { reply_markup: { inline_keyboard: rows } },
      };
    }
    case 'menu.team': {
      const date = await today();
      const d = await attendanceReminders.teamDigest(date);
      const lines = [
        t('team.header', L, {
          date,
          arrived: d.arrived.length,
          notArrived: d.notArrived.length,
          dayOff: d.dayOff.length,
        }),
      ];
      for (const x of d.notArrived) lines.push(`⚪ ${x.name} (${x.scheduleStart})`);
      for (const x of d.arrived)
        lines.push(`✅ ${x.name}${x.lateMinutes ? ` (+${x.lateMinutes})` : ''}`);
      return { text: lines.join('\n') };
    }
    case 'menu.sales': {
      const s = await getSalesToday({});
      return { text: t('sales.header', L, { count: s.count, sum: s.sumUzs }) };
    }
    case 'menu.tasks': {
      const s = await listOpenTasksSummary({});
      const names = await namesOf(
        s.byOwner.map((r) => r.userId),
        'user',
      );
      const lines = [t('openTasks.header', L)];
      for (const r of s.byOwner) {
        lines.push(
          t('openTasks.row', L, {
            name: names.get(r.userId) ?? '—',
            open: r.open,
            overdue: r.overdue,
          }),
        );
      }
      if (!s.byOwner.length) lines.push(t('tasks.none', L));
      return { text: lines.join('\n') };
    }
    case 'menu.help': {
      const h = await getSetting('telegram.helpText');
      const v = u.role === 'ADMIN' ? h.admin : h.staff;
      return { text: (L === 'ru' ? v.ru || v.uz : v.uz || v.ru) || t('bot.unknown_command', L) };
    }
  }
}

function menuKeyOf(text: string, role: Role): MenuKey | null {
  for (const row of menuOf(role)) {
    for (const k of row) if (t(k, 'uz') === text || t(k, 'ru') === text) return k;
  }
  return null;
}

function errorText(err: unknown, locale: Locale): string {
  const code = err instanceof AppError ? err.code : 'INTERNAL';
  return t('bot.error', locale, { code });
}

/** `/start {token}`: bog'lash; tokensiz — blokdan chiqish yoki «faqat xodimlar uchun». */
async function handleStart(m: TgMessage, token: string | undefined): Promise<void> {
  const chatId = String(m.chat.id);
  const tgUserId = String(m.from?.id ?? m.chat.id);
  const username = m.from?.username ?? m.chat.username ?? null;
  if (!token) {
    const link = await prisma.telegramStaffLink.findUnique({ where: { chatId } });
    const u = link ? await getStaffUser(link.userId) : null;
    if (!link || !u || u.deleted || !u.isActive) {
      await sendStaffMessage(chatId, t('bot.staff_only', 'uz'));
      return;
    }
    if (link.isBlocked) {
      await prisma.telegramStaffLink.update({ where: { chatId }, data: { isBlocked: false } });
    }
    await sendStaffMessage(chatId, t('bot.unblocked', u.locale), keyboard(u.role, u.locale));
    return;
  }
  const userId = await redis.getdel(linkKey(token));
  const u = userId ? await getStaffUser(userId) : null;
  if (!userId || !u || u.deleted || !u.isActive) {
    await sendStaffMessage(chatId, t('bot.link_invalid', 'uz'));
    return;
  }
  const other = await prisma.telegramStaffLink.findUnique({ where: { chatId } });
  if (other && other.userId !== userId) {
    await sendStaffMessage(chatId, t('bot.link_other', u.locale));
    return;
  }
  await transaction(async (tx) => {
    await tx.telegramStaffLink.upsert({
      where: { userId },
      create: { userId, chatId, tgUserId, username, isBlocked: false },
      update: { chatId, tgUserId, username, isBlocked: false, linkedAt: new Date() },
    });
    await writeAudit(
      tx,
      { actorId: userId, ip: 'telegram' },
      {
        action: 'telegram.link',
        entityType: 'User',
        entityId: userId,
        before: null,
        after: { username },
      },
    );
    await domainEvents.emit('telegram.staff_linked', { userId }, { tx });
  });
  await sendStaffMessage(
    chatId,
    t('bot.linked', u.locale, { name: u.name }),
    keyboard(u.role, u.locale),
  );
}

/** Botning o'ziga yozilgan shaxsiy xabar (9.4.4 `message`). Mijoz hech qachon yaratilmaydi. */
export async function handleStaffMessage(m: TgMessage, updateId: number): Promise<void> {
  if (m.chat.type && m.chat.type !== 'private') return;
  const chatId = String(m.chat.id);
  const text = (m.text ?? '').trim();
  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?$/.exec(text);
  if (start) return handleStart(m, start[1]);
  const actor = await resolveBotActor(chatId, `tg-${updateId}`);
  const link = await prisma.telegramStaffLink.findUnique({ where: { chatId } });
  if (!actor) {
    // Faolsiz/o'chirilgan xodimga bot javob bermaydi (havola saqlanadi, 9.14.1).
    if (!link) await sendStaffMessage(chatId, t('bot.staff_only', 'uz'));
    return;
  }
  if (link?.isBlocked) {
    await prisma.telegramStaffLink.update({ where: { chatId }, data: { isBlocked: false } });
  }
  const u = (await getStaffUser(actor.userId))!;
  const key = menuKeyOf(text, u.role);
  if (!key) {
    await sendStaffMessage(chatId, t('bot.unknown_command', u.locale), keyboard(u.role, u.locale));
    return;
  }
  // Yangi menyu tugmasi muloqot holatini tozalaydi.
  await redis.del(stateKey(chatId));
  try {
    const r = await menuReply(key, actor, u, chatId);
    await sendStaffMessage(chatId, r.text, r.extra ?? keyboard(u.role, u.locale));
  } catch (err) {
    logger.warn({ err, key }, 'telegram bot: menyu xatosi');
    await sendStaffMessage(chatId, errorText(err, u.locale));
  }
}

/** Tugma bosildi: payload Redis'dan, egalik qayta tekshiriladi. */
export async function handleCallback(
  cb: NonNullable<TgUpdate['callback_query']>,
  updateId: number,
): Promise<void> {
  const bot = await getBot();
  const answer = async (text?: string) => {
    if (!bot) return;
    await callBot(
      bot.token,
      'answerCallbackQuery',
      { callback_query_id: cb.id, ...(text ? { text } : {}) },
      { integrationId: bot.row.id },
    ).catch(() => undefined);
  };
  const chatId = String(cb.message?.chat.id ?? cb.from.id);
  const actor = await resolveBotActor(chatId, `tg-${updateId}`);
  if (!actor) {
    await answer(t('bot.staff_only', 'uz'));
    return;
  }
  const u = (await getStaffUser(actor.userId))!;
  const [action, id] = (cb.data ?? '').split(':');
  const raw = id ? await redis.get(cbKey(id)) : null;
  if (!action || !raw) {
    await answer(t('bot.expired', u.locale));
    return;
  }
  const data = JSON.parse(raw) as {
    userId: string;
    action: string;
    payload: Record<string, string>;
  };
  if (data.userId !== actor.userId || data.action !== action) {
    await answer(t('bot.forbidden', u.locale));
    return;
  }
  try {
    let reply: string | void;
    if (action === 'dayoff.set') {
      const date = data.payload.date!;
      await setDayOff({ userId: actor.userId, date, source: 'BOT' }, actor);
      await redis.del(stateKey(chatId));
      await answer(t('bot.done', u.locale));
      await sendStaffMessage(chatId, t('dayoff.set', u.locale, { date }), {
        reply_markup: {
          inline_keyboard: [
            [
              {
                text: t('dayoff.cancelBtn', u.locale),
                callback_data: await makeCallback(actor.userId, 'dayoff.cancel', { date }),
              },
            ],
          ],
        },
      });
      return;
    }
    if (action === 'dayoff.cancel') {
      const date = data.payload.date!;
      await cancelDayOff({ userId: actor.userId, date }, actor);
      reply = t('dayoff.cancelled', u.locale, { date });
    } else {
      const fn = botActions.get(action);
      if (!fn) {
        await answer(t('bot.expired', u.locale));
        return;
      }
      reply = await fn(actor, data.payload);
    }
    await answer(t('bot.done', u.locale));
    if (reply) await sendStaffMessage(chatId, reply);
  } catch (err) {
    await answer(errorText(err, u.locale));
  }
}
