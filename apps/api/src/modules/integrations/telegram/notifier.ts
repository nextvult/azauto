import { env } from '../../../config/env.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { logger } from '../../../lib/logger.js';
import { prisma } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { enqueueIntegrationJob } from '../../../jobs/integrations.js';
import '../../analytics/analytics.events.js';
import {
  notifyUserExternal,
  notifyUsersExternal,
  registerExternalNotifier,
  type ExternalMessage,
  type ExternalNotifier,
  type ExternalResult,
} from '../../notifications/external.js';
import '../../staff/staff.events.js';
import { listActiveWithPermission } from '../../users/users.service.js';
import { registerIntegrationJob } from '../core/registry.js';
import { getBot } from './botApi.js';
import { getStaffUser, invalidateStaffUser, makeCallback, sendStaffMessage } from './staff.js';
import { t } from './texts.js';

/**
 * 3-modul tashqi bildirishnoma transporti (9.14.2): Telegram xodimlar boti.
 * Matn xodim tilida `code` + `params` bo'yicha; `dedupeKey` Redis'da 24 soat.
 */

export const TG_STAFF_OUT_JOB = 'tg.staff.out';
const DEDUPE_TTL_SEC = 86_400;
const ddKey = (k: string) => `tg:dd:${k}`;

function absoluteUrl(url: string): string {
  return /^https?:\/\//.test(url) ? url : `${env.PUBLIC_BASE_URL.replace(/\/$/, '')}${url}`;
}

async function render(userId: string, locale: string, msg: ExternalMessage) {
  let text = t(msg.code, locale, msg.params ?? {});
  if (msg.url) text += `\n${absoluteUrl(msg.url)}`;
  const extra: Record<string, unknown> = {};
  if (msg.buttons?.length) {
    const rows: Array<Array<{ text: string; callback_data: string }>> = [];
    for (const row of msg.buttons) {
      const r: Array<{ text: string; callback_data: string }> = [];
      for (const b of row) {
        r.push({
          text: t(b.labelCode, locale),
          callback_data: await makeCallback(userId, b.action, b.payload),
        });
      }
      rows.push(r);
    }
    extra.reply_markup = { inline_keyboard: rows };
  }
  return { text, extra };
}

export const telegramNotifier: ExternalNotifier = {
  async send(userId, msg, o): Promise<ExternalResult> {
    const u = await getStaffUser(userId);
    if (!u || u.deleted || !u.isActive) return 'USER_INACTIVE';
    if (!(await getBot())) return 'NOT_CONNECTED';
    const link = await prisma.telegramStaffLink.findUnique({ where: { userId } });
    if (!link) return 'NOT_CONNECTED';
    if (link.isBlocked) return 'BLOCKED';
    if (o.dedupeKey) {
      const ok = await redis.set(ddKey(o.dedupeKey), '1', 'EX', DEDUPE_TTL_SEC, 'NX');
      if (!ok) return 'DUPLICATE';
    }
    const { text, extra } = await render(userId, u.locale, msg);
    if (o.silent) extra.disable_notification = true;
    const r = await sendStaffMessage(link.chatId, text, extra);
    if (r === 'SENT') return 'SENT';
    if (r === 'BLOCKED') return 'BLOCKED';
    if (r === 'RETRY') {
      await enqueueIntegrationJob(
        TG_STAFF_OUT_JOB,
        { chatId: link.chatId, text, extra },
        { delay: 2_000 },
      );
      return 'QUEUED';
    }
    // Doimiy xato: dedupe kaliti qaytariladi (keyingi urinish o'tsin).
    if (o.dedupeKey) await redis.del(ddKey(o.dedupeKey));
    return 'NOT_CONNECTED';
  },
  async isConnected(userId) {
    const u = await getStaffUser(userId);
    if (!u || u.deleted || !u.isActive) return false;
    if (!(await getBot())) return false;
    const link = await prisma.telegramStaffLink.findUnique({ where: { userId } });
    return !!link && !link.isBlocked;
  },
};

/** Navbatdagi qayta urinish (`tg.staff.out`). */
async function staffOutJob(data: Record<string, unknown>): Promise<unknown> {
  const chatId = String(data.chatId);
  const r = await sendStaffMessage(
    chatId,
    String(data.text),
    (data.extra as Record<string, unknown>) ?? {},
  );
  if (r === 'RETRY') throw new Error('telegram: qayta urinish');
  return { result: r };
}

export function registerTelegramNotifier(): void {
  registerExternalNotifier(telegramNotifier);
  registerIntegrationJob({ name: TG_STAFF_OUT_JOB, handler: staffOutJob, attempts: 5 });

  domainEvents.on(
    'payroll.closed',
    async (p) => {
      await notifyUserExternal(
        p.userId,
        { code: 'PAYROLL_CLOSED', params: { month: p.month, version: p.version } },
        { dedupeKey: `payroll-${p.closureId}` },
      );
    },
    { mode: 'async', id: '9.telegram.payroll_closed' },
  );
  domainEvents.on(
    'monitor.alert_raised',
    async (p) => {
      // 7-modul o'zi CRM ichida xabar beradi; Telegram — zaxira nusxa guruhi uchun (9.24).
      if (p.group !== 'backup') return;
      const admins = (await listActiveWithPermission('monitor.read')).map((u) => u.id);
      if (!admins.length) return;
      const hour = new Date().toISOString().slice(0, 13);
      await notifyUsersExternal(
        admins,
        {
          code: 'MONITOR_ALERT',
          params: { checkKey: p.checkKey, subject: p.subject, code: p.code },
        },
        { dedupeKey: `monitor-${p.checkKey}-${p.subject}-${hour}` },
      );
    },
    { mode: 'async', id: '9.telegram.monitor_alert' },
  );
  for (const ev of ['user.updated', 'user.deleted'] as const) {
    domainEvents.on(
      ev,
      (p) => {
        invalidateStaffUser(p.userId);
      },
      { mode: 'afterCommit', id: `9.telegram.user_cache.${ev}` },
    );
  }
  logger.debug('telegram: tashqi bildirishnoma transporti ulandi');
}
