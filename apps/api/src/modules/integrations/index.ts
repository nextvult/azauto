import { integrationsMode } from '../../config/env.js';
import { prisma } from '../../lib/prisma.js';
import { cleanupReport, registerCleanupJob, registerHealthCheck } from '../../lib/registries.js';
import { registerAi } from './ai/index.js';
import { registerCoach } from './coach/index.js';
import { registerIntegrationsMergeHook } from './core/merge.js';
import { installSandboxHook } from './core/sandbox.js';
import { inboxHealth } from './core/webhook.js';
import { getSimulator, registerSimulator } from './core/registry.js';
import { simulateInboundBody } from '@azauto/shared';
import { AppError } from '../../lib/errors.js';
import { fromZod } from '../../lib/errors.js';
import './integrations.events.js';
import { registerMeta } from './meta/index.js';
import { registerOnec } from './onec/index.js';
import { registerPayments } from './payments/index.js';
import { registerSms } from './sms/index.js';
import { registerTelegram } from './telegram/index.js';
import { registerTelephony } from './telephony/index.js';
import { registerIntegrationsExtra } from './extra.js'; // --- 9-modul (qo'shimcha) ---

/**
 * 9-modul ishga tushishi (api va worker): registrlarga amalga oshirishlar (S.3.10), holat
 * tekshiruvlari va tozalash ishlari (9.21). `INTEGRATIONS_MODE = off` bo'lsa kanal adapterlari
 * ro'yxatdan o'tmaydi (9.2.7) — buni har bo'lim o'zi `integrationsMode()` bilan tekshiradi.
 */

const DAY = 86_400_000;

export const CLEANUP_KEYS = {
  webhookInbox: '9.webhookInbox',
  coachReports: '9.coachReports',
  metaPermissionChecks: '9.metaPermissionChecks',
  sandboxOutbox: '9.sandboxOutbox',
} as const;

let registered = false;

export function registerIntegrations(): void {
  if (registered) return;
  registered = true;
  installSandboxHook();
  registerIntegrationsMergeHook();

  registerHealthCheck({
    key: 'integrations.inbox',
    group: 'integrations',
    external: false,
    ignorable: false,
    async run({ now }) {
      const s = await inboxHealth(now);
      const params = { failed: s.failed, pending: s.pending, oldestMin: Math.round(s.oldestMin) };
      if (s.pending > 500 || s.oldestMin > 10)
        return { status: 'CRIT', code: 'INBOX_STUCK', params };
      if (s.failed > 0) return { status: 'WARN', code: 'INBOX_FAILED', params };
      return { status: 'OK', code: 'OK', params };
    },
  });

  registerCleanupJob({
    key: CLEANUP_KEYS.webhookInbox,
    module: 9,
    everyHours: 24,
    description: 'WebhookInbox: DONE 14 kun, FAILED 30 kun',
  });
  registerCleanupJob({
    key: CLEANUP_KEYS.coachReports,
    module: 9,
    everyHours: 24,
    description: 'CoachDailyReport 60 kun',
  });
  registerCleanupJob({
    key: CLEANUP_KEYS.metaPermissionChecks,
    module: 9,
    everyHours: 24,
    description: "MetaPermissionCheck: har ruxsat bo'yicha oxirgi 30 ta",
  });
  registerCleanupJob({
    key: CLEANUP_KEYS.sandboxOutbox,
    module: 9,
    everyHours: 24,
    description: 'SandboxOutbox 7 kun',
  });

  // 9.2.7: `inbound-message` kanal bo'yicha `inbound-message:{CHANNEL}` simulyatoriga o'tadi
  // (har kanal o'z webhook tanasini yasaydi va `WebhookInbox` orqali o'tkazadi).
  registerSimulator('inbound-message', async (body, actor) => {
    const parsed = simulateInboundBody.safeParse(body);
    if (!parsed.success) throw fromZod(parsed.error);
    const sim = getSimulator(`inbound-message:${parsed.data.channel}`);
    if (!sim)
      throw new AppError('INTEGRATION_NOT_CONNECTED', {
        details: { channel: parsed.data.channel },
      });
    return sim(parsed.data, actor);
  });

  registerTelegram();
  registerSms();
  registerPayments();
  registerMeta();
  registerAi();
  registerTelephony();
  registerOnec();
  registerCoach();
  registerIntegrationsExtra(); // --- 9-modul (qo'shimcha) --- MTProto, Meta ruxsat/CAPI, SMS simulyatori
}

export const integrationsEnabled = () => integrationsMode() !== 'off';

async function step(key: string, fn: () => Promise<number>): Promise<number> {
  try {
    const deleted = await fn();
    await cleanupReport(key, { deleted });
    return deleted;
  } catch (err) {
    await cleanupReport(key, { deleted: 0, error: String(err) });
    return 0;
  }
}

/** Tozalash (9.21): har 24 soatda. */
export async function runIntegrationsCleanup(now = new Date()) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  return {
    webhookInbox: await step(CLEANUP_KEYS.webhookInbox, async () => {
      const a = await prisma.webhookInbox.deleteMany({
        where: { status: { in: ['DONE', 'SKIPPED'] }, receivedAt: { lt: ago(14) } },
      });
      const b = await prisma.webhookInbox.deleteMany({
        where: { status: 'FAILED', receivedAt: { lt: ago(30) } },
      });
      return a.count + b.count;
    }),
    coachReports: await step(
      CLEANUP_KEYS.coachReports,
      async () =>
        (await prisma.coachDailyReport.deleteMany({ where: { date: { lt: ago(60) } } })).count,
    ),
    metaPermissionChecks: await step(
      CLEANUP_KEYS.metaPermissionChecks,
      async () =>
        prisma.$executeRaw`
        DELETE FROM "MetaPermissionCheck" m USING (
          SELECT id, row_number() OVER (PARTITION BY permission ORDER BY "checkedAt" DESC) AS rn
          FROM "MetaPermissionCheck") r
        WHERE m.id = r.id AND r.rn > 30`,
    ),
    sandboxOutbox: await step(
      CLEANUP_KEYS.sandboxOutbox,
      async () =>
        (await prisma.sandboxOutbox.deleteMany({ where: { createdAt: { lt: ago(7) } } })).count,
    ),
  };
}
