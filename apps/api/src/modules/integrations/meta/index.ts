import { randomUUID } from 'node:crypto';
import { simulateInboundBody } from '@azauto/shared';
import { z } from 'zod';
import { integrationsMode } from '../../../config/env.js';
import { AppError, fromZod } from '../../../lib/errors.js';
import { prisma } from '../../../lib/prisma.js';
import { registerHealthCheck } from '../../../lib/registries.js';
import { loadAccount, registerChannelAdapter } from '../../conversations/channels.js';
import { config, listByKind } from '../core/integrations.service.js';
import {
  registerInboxHandler,
  registerIntegrationJob,
  registerSimulator,
} from '../core/registry.js';
import { intake } from '../core/webhook.js';
import type { MetaChannelConfig } from './app.service.js';
import { refreshTokens, registerMetaConnectHooks } from './connect.service.js';
import { chunksOf, PROVIDERS } from './hooks.js';
import { handleInstagramInbox, instagramAdapter } from './instagram.js';
import {
  handleLeadgenInbox,
  leadAdsFailures,
  registerLeadAdsListeners,
  syncLeadAds,
} from './leadads.service.js';
import { messengerAdapter } from './messenger.js';
import { whatsappAdapter } from './whatsapp.js';

/**
 * Meta: Instagram, Messenger, WhatsApp, Lead Ads (9.6–9.8, 9.15).
 * - `metaHooksRouter` → `/api/hooks/meta` (`GET|POST /:id`, `GET /:id/media/:fileId`);
 * - `metaAdminRouter` → `/api/v1/integrations` (`/meta/*`, `/whatsapp*`).
 */
export { metaAdminRouter } from './admin.routes.js';
export { metaHooksRouter } from './hooks.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Simulyatsiya (9.2.7): haqiqiy webhook tanasini yasab, imzosiz `WebhookInbox` orqali o'tkazadi. */
async function simulateInbound(raw: unknown) {
  const p = simulateInboundBody.safeParse(raw);
  if (!p.success) throw fromZod(p.error);
  const b = p.data;
  const acc = await loadAccount(b.accountId);
  if (!acc || acc.channel !== b.channel || !acc.externalAccountId) {
    throw new AppError('CHANNEL_ACCOUNT_NOT_FOUND', { details: { accountId: b.accountId } });
  }
  const mid = `sim-${randomUUID()}`;
  const ts = Date.now();
  let body: Record<string, unknown>;
  if (b.channel === 'WHATSAPP') {
    body = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: 'sim',
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: acc.externalAccountId },
                contacts: [
                  { wa_id: b.externalUserId, profile: { name: b.displayName ?? b.externalUserId } },
                ],
                messages: [
                  {
                    id: mid,
                    from: b.externalUserId,
                    timestamp: String(Math.floor(ts / 1000)),
                    type: 'text',
                    text: { body: b.text ?? '' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
  } else {
    body = {
      object: b.channel === 'INSTAGRAM' ? 'instagram' : 'page',
      entry: [
        {
          id: acc.externalAccountId,
          time: ts,
          messaging: [
            {
              sender: { id: b.externalUserId },
              recipient: { id: acc.externalAccountId },
              timestamp: ts,
              message: {
                mid,
                ...(b.text ? { text: b.text } : {}),
                ...(b.attachments?.length
                  ? {
                      attachments: b.attachments.map((a) => ({
                        type: (a.mime ?? 'image').split('/')[0],
                        payload: { url: a.url },
                      })),
                    }
                  : {}),
              },
            },
          ],
        },
      ],
    };
  }
  let inserted = 0;
  for (const g of await chunksOf(body))
    inserted += (await intake(g.provider, g.integrationId, g.chunks)).inserted.length;
  return { externalId: mid, inserted };
}

const leadAdsSimBody = z
  .object({
    pageId: z.string().regex(/^\d{3,30}$/),
    formId: z.string().regex(/^\d{3,30}$/),
    leadgenId: z
      .string()
      .regex(/^\d{3,30}$/)
      .optional(),
    fields: z.record(z.string().min(1).max(100), z.string().max(1000)),
    createdTime: z.iso.datetime().optional(),
  })
  .strict();

let registered = false;

export function registerMeta(): void {
  if (registered) return;
  registered = true;
  registerMetaConnectHooks();
  registerInboxHandler(PROVIDERS.instagram, handleInstagramInbox);
  registerInboxHandler(PROVIDERS.leadgen, handleLeadgenInbox);
  registerIntegrationJob({ name: 'leadads.sync', everyMs: 60_000, handler: () => syncLeadAds() });
  registerIntegrationJob({
    name: 'meta.tokens',
    everyMs: 6 * HOUR,
    handler: () => refreshTokens(),
  });
  registerLeadAdsListeners();

  registerSimulator('inbound-message:INSTAGRAM', simulateInbound);
  registerSimulator('inbound-message:MESSENGER', simulateInbound);
  registerSimulator('inbound-message:WHATSAPP', simulateInbound);
  registerSimulator('lead-ads', async (raw) => {
    const p = leadAdsSimBody.safeParse(raw);
    if (!p.success) throw fromZod(p.error);
    const leadgenId = p.data.leadgenId ?? String(Date.now());
    const page = await prisma.integration.findFirst({
      where: { kind: 'FACEBOOK_PAGE', externalId: p.data.pageId, deletedAt: null },
      select: { id: true },
    });
    if (!page) throw new AppError('INTEGRATION_NOT_FOUND');
    return intake(PROVIDERS.leadgen, page.id, [
      {
        dedupeKey: `leadgen-${leadgenId}`,
        payload: {
          pageId: p.data.pageId,
          value: {
            leadgen_id: leadgenId,
            form_id: p.data.formId,
            page_id: p.data.pageId,
            created_time: p.data.createdTime ?? new Date().toISOString(),
            field_data: Object.entries(p.data.fields).map(([name, v]) => ({ name, values: [v] })),
          },
        },
      },
    ]);
  });

  registerHealthCheck({
    key: 'channels.instagram',
    group: 'channels',
    external: true,
    ignorable: true,
    async run({ now }) {
      const rows = await listByKind('INSTAGRAM_ACCOUNT');
      if (!rows.length) return { status: 'OFF', code: 'NOT_CONNECTED' };
      return rows.map((r) => {
        const cfg = config<MetaChannelConfig>(r);
        const subject = cfg.username ? `@${cfg.username}` : r.name;
        if (r.status === 'ERROR' && r.lastErrorCode === 'META_TOKEN_INVALID')
          return { subject, status: 'CRIT' as const, code: 'TOKEN_INVALID' };
        const exp = cfg.tokenExpiresAt ? new Date(cfg.tokenExpiresAt).getTime() : null;
        if (exp && exp - now.getTime() < 7 * DAY)
          return {
            subject,
            status: 'WARN' as const,
            code: 'TOKEN_EXPIRING',
            params: { expiresAt: cfg.tokenExpiresAt },
          };
        if (!r.lastInboundAt || now.getTime() - r.lastInboundAt.getTime() > DAY)
          return { subject, status: 'WARN' as const, code: 'NO_MESSAGES_24H' };
        return { subject, status: 'OK' as const, code: 'OK' };
      });
    },
  });
  registerHealthCheck({
    key: 'channels.whatsapp',
    group: 'channels',
    external: true,
    ignorable: true,
    async run({ now }) {
      const rows = await listByKind('WHATSAPP');
      if (!rows.length) return { status: 'OFF', code: 'NOT_CONNECTED' };
      return rows.map((r) => {
        const cfg = config<
          MetaChannelConfig & { numberStatus?: string | null; qualityRating?: string | null }
        >(r);
        const subject = cfg.displayPhone ?? r.name;
        if (r.status === 'ERROR' && r.lastErrorCode === 'META_TOKEN_INVALID')
          return { subject, status: 'CRIT' as const, code: 'TOKEN_INVALID' };
        if (cfg.numberStatus && cfg.numberStatus !== 'CONNECTED')
          return {
            subject,
            status: 'CRIT' as const,
            code: 'NUMBER_NOT_CONNECTED',
            params: { status: cfg.numberStatus },
          };
        if (cfg.qualityRating === 'RED')
          return { subject, status: 'WARN' as const, code: 'QUALITY_RED' };
        if (!r.lastInboundAt || now.getTime() - r.lastInboundAt.getTime() > 2 * DAY)
          return { subject, status: 'WARN' as const, code: 'NO_MESSAGES_48H' };
        return { subject, status: 'OK' as const, code: 'OK' };
      });
    },
  });
  registerHealthCheck({
    key: 'meta.leadForms',
    group: 'integrations',
    external: true,
    ignorable: true,
    async run() {
      const f = await leadAdsFailures();
      if (!f.length) return { status: 'OFF', code: 'NOT_CONNECTED' };
      const bad = f.filter((x) => x.fails >= 3);
      return bad.length
        ? { status: 'WARN', code: 'LEADADS_SYNC_FAILING', params: { pages: bad.length } }
        : { status: 'OK', code: 'OK' };
    },
  });

  // 9.2.7: `off` — kanal adapterlari ro'yxatdan o'tmaydi.
  if (integrationsMode() === 'off') return;
  registerChannelAdapter(instagramAdapter);
  registerChannelAdapter(messengerAdapter);
  registerChannelAdapter(whatsappAdapter);
}
