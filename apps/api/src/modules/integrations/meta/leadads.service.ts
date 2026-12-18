import { normalizePhone, type Segment } from '@azauto/shared';
import { SYSTEM_ACTOR } from '../../../lib/actor.js';
import { domainEvents } from '../../../lib/domainEvents.js';
import { AppError } from '../../../lib/errors.js';
import { logger } from '../../../lib/logger.js';
import { prisma, transaction } from '../../../lib/prisma.js';
import { redis } from '../../../lib/redis.js';
import { addClientPhone } from '../../clients/clients.service.js';
import { mergeClients } from '../../clients/merge.service.js';
import { findClientsByPhoneInMessages } from '../../conversations/state.service.js';
import { ingestLead } from '../../deals/ingest.service.js';
import { createLeadSource, recordExternalFormSubmission } from '../../leads/leads.service.js';
import { externalAllowed } from '../core/http.js';
import type { IntegrationRow } from '../core/integrations.service.js';
import type { InboxItem } from '../core/registry.js';
import { graphCtxOf } from './app.service.js';
import { asObj, str, tsOf } from './common.js';
import { graph } from './graph.js';

/** Meta Lead Ads (9.15): webhook + har daqiqalik sinxron, forma → manba, kiritish, birlashtirish. */

const HOUR = 3_600_000;
export const MERGE_WINDOW_MS = 3 * HOUR;
export const LEAD_FIELDS = 'field_data,created_time,ad_id,ad_name,campaign_name,form_id,platform';

export type FieldTarget =
  'client.name' | 'client.phone' | 'client.region' | 'client.vehicle' | 'deal.note' | 'ignore';
export const FIELD_TARGETS: FieldTarget[] = [
  'client.name',
  'client.phone',
  'client.region',
  'client.vehicle',
  'deal.note',
  'ignore',
];

export interface MetaLeadData {
  id: string;
  form_id: string;
  created_time: string | number;
  field_data: Array<{ name: string; values: string[] }>;
  ad_id?: string;
  ad_name?: string;
  campaign_name?: string;
  platform?: string;
}

/** Maydon nomidan avtomatik moslash (9.15.2). */
export function autoTarget(name: string): FieldTarget {
  const n = name.toLowerCase();
  if (/^(full_name|first_name|last_name|name)$|ism|имя|фио/.test(n)) return 'client.name';
  if (/phone|telefon|raqam|номер|телефон/.test(n)) return 'client.phone';
  if (/^city$|city|viloyat|shahar|region|город|област/.test(n)) return 'client.region';
  if (/avto|mashina|car|model|машин|авто/.test(n)) return 'client.vehicle';
  return 'deal.note';
}

export function autoFieldMap(names: string[]): Record<string, FieldTarget> {
  return Object.fromEntries(names.map((n) => [n, autoTarget(n)]));
}

async function pageSegment(page: IntegrationRow): Promise<Segment> {
  const acc = await prisma.channelAccount.findFirst({
    where: { channel: 'MESSENGER', externalAccountId: page.externalId ?? '', deletedAt: null },
    select: { leadSourceId: true },
  });
  const ls = acc?.leadSourceId
    ? await prisma.leadSource.findUnique({
        where: { id: acc.leadSourceId },
        select: { segment: true },
      })
    : null;
  return ls?.segment ?? 'RETAIL';
}

/** Forma birinchi ko'ringanda: `MetaLeadForm` + `LeadSource(LEAD_ADS)`. */
export async function ensureForm(
  page: IntegrationRow,
  formId: string,
  o: { name?: string | null; status?: string | null; fieldNames?: string[] } = {},
) {
  const found = await prisma.metaLeadForm.findUnique({ where: { formId } });
  if (found) return found;
  let name = o.name ?? null;
  let status = o.status ?? null;
  if (!name && externalAllowed()) {
    try {
      const { ctx } = await graphCtxOf(page.id);
      const f = await graph<{ name?: string; status?: string }>('GET', formId, ctx, {
        query: { fields: 'name,status' },
      });
      name = f.name ?? null;
      status = f.status ?? null;
    } catch {
      /* nomsiz qoladi */
    }
  }
  const segment = await pageSegment(page);
  return transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`metaform:${formId}`}))`;
    const again = await tx.metaLeadForm.findUnique({ where: { formId } });
    if (again) return again;
    const ls = await createLeadSource(
      {
        type: 'LEAD_ADS',
        segment,
        name: (name ?? `Lead Ads ${formId}`).slice(0, 100),
        targetStage: 'DEFAULT',
      },
      SYSTEM_ACTOR,
      { tx },
    );
    return tx.metaLeadForm.create({
      data: {
        formId,
        integrationId: page.id,
        name: name ?? formId,
        status: status ?? 'ACTIVE',
        leadSourceId: ls.id,
        fieldMap: autoFieldMap(o.fieldNames ?? []),
      },
    });
  });
}

function mapFields(lead: MetaLeadData, fieldMap: Record<string, FieldTarget>) {
  const phones: string[] = [];
  const names: string[] = [];
  const notes: string[] = [];
  let region: string | null = null;
  let vehicle: string | null = null;
  for (const f of lead.field_data) {
    const value = (f.values ?? []).join(', ').trim();
    if (!value) continue;
    const target = fieldMap[f.name] ?? autoTarget(f.name);
    if (target === 'client.phone') phones.push(...f.values.filter(Boolean));
    else if (target === 'client.name') names.push(value);
    else if (target === 'client.region') region ??= value;
    else if (target === 'client.vehicle') vehicle ??= value;
    else if (target === 'deal.note') notes.push(`${f.name}: ${value}`);
  }
  return {
    phones,
    name: names.join(' ').trim() || null,
    region,
    vehicle,
    note: notes.join('\n') || null,
  };
}

/**
 * Lidni kiritish (9.15.3). Webhook va sinxron ikkalasi shu yerga keladi; `MetaLead.leadgenId`
 * noyob, shuning uchun bitta lid bir marta kiritiladi. Xato bo'lsa tranzaksiya qaytadi va
 * qayta urinishda yana kiritiladi.
 */
export async function ingestMetaLead(
  page: IntegrationRow,
  lead: MetaLeadData,
): Promise<{ duplicate: boolean; clientId?: string; dealId?: string | null }> {
  if (await prisma.metaLead.findUnique({ where: { leadgenId: lead.id }, select: { id: true } })) {
    return { duplicate: true };
  }
  const form = await ensureForm(page, lead.form_id, {
    fieldNames: lead.field_data.map((f) => f.name),
  });
  const ls = await prisma.leadSource.findUnique({ where: { id: form.leadSourceId } });
  if (!ls) throw new AppError('LEAD_SOURCE_NOT_FOUND');
  const fieldMap = (form.fieldMap ?? {}) as Record<string, FieldTarget>;
  const m = mapFields(lead, fieldMap);
  const createdTime = tsOf(lead.created_time);

  // To'g'ri yo'nalish: telefon oxirgi 3 soatda Instagram/Messenger xabarida bo'lsa — o'sha kartaga.
  const primary = m.phones.map((p) => normalizePhone(p)).find((p) => !!p);
  if (primary) {
    const target = (
      await chatClientsWithPhone(primary.key, new Date(Date.now() - MERGE_WINDOW_MS))
    )[0];
    if (target) {
      await addClientPhone(target, primary.e164, { source: 'LEAD' }, SYSTEM_ACTOR).catch(
        (err: unknown) =>
          logger.warn(
            { err, leadgenId: lead.id },
            "Lead Ads telefoni Instagram kartasiga qo'shilmadi",
          ),
      );
    }
  }

  return transaction(async (tx) => {
    const ins = await tx.metaLead.createManyAndReturn({
      data: [
        {
          leadgenId: lead.id,
          formId: lead.form_id,
          pageId: page.externalId ?? '',
          adId: lead.ad_id ?? null,
          adName: lead.ad_name ?? null,
          campaignName: lead.campaign_name ?? null,
          platform: lead.platform ?? null,
          createdTime,
          fields: lead.field_data,
          status: 'RECEIVED',
        },
      ],
      skipDuplicates: true,
      select: { id: true },
    });
    if (!ins.length) return { duplicate: true };
    const ing = await ingestLead(
      {
        segment: ls.segment,
        leadSourceId: ls.id,
        channel: 'FORM',
        phones: m.phones,
        name: m.name,
        region: m.region,
        vehicle: m.vehicle ? { model: m.vehicle } : null,
        note: m.note,
        defaultOwnerId: ls.defaultOwnerId,
        targetStage: ls.targetStage === 'DEFAULT' ? null : ls.targetStage,
        sourceName: form.name,
        actor: SYSTEM_ACTOR,
      },
      { tx },
    );
    await recordExternalFormSubmission(
      {
        leadSourceId: ls.id,
        kind: 'LEAD_ADS',
        externalId: lead.id,
        submittedAt: createdTime,
        fields: lead.field_data.map((f) => ({ label: f.name, value: (f.values ?? []).join(', ') })),
        clientId: ing.client.id,
        dealId: ing.deal?.id ?? null,
      },
      { tx },
    );
    await tx.metaLead.update({
      where: { id: ins[0]!.id },
      data: { clientId: ing.client.id, dealId: ing.deal?.id ?? null, status: 'INGESTED' },
    });
    await tx.$executeRaw`
      UPDATE "MetaLeadForm" SET "lastLeadTime" = GREATEST(COALESCE("lastLeadTime", ${createdTime}), ${createdTime}),
        "updatedAt" = now()
      WHERE "formId" = ${lead.form_id}`;
    return { duplicate: false, clientId: ing.client.id, dealId: ing.deal?.id ?? null };
  });
}

/**
 * Telefon kaliti oxirgi 3 soatda Instagram/Messenger xabarida (manzilda yoki matnda) uchragan
 * mijozlar. 2-modul `findClientsByPhoneInMessages` faqat `address` bo'yicha qidiradi, Instagram'da
 * esa raqam mijoz matnida bo'ladi — shuning uchun matn ham tekshiriladi.
 */
export async function chatClientsWithPhone(key: string, since: Date): Promise<string[]> {
  const byAddress = await findClientsByPhoneInMessages(key, since, ['INSTAGRAM', 'MESSENGER']);
  const byText = await prisma.$queryRaw<Array<{ clientId: string }>>`
    SELECT DISTINCT "clientId" FROM "Message"
    WHERE "createdAt" >= ${since} AND direction = 'IN'
      AND channel::text IN ('INSTAGRAM', 'MESSENGER') AND text IS NOT NULL
      AND regexp_replace(text, '\\D', '', 'g') LIKE ${`%${key}%`}
    LIMIT 20`;
  return [...new Set([...byAddress, ...byText.map((r) => r.clientId)])];
}

async function pageOf(pageId: string | undefined) {
  if (!pageId) return null;
  return prisma.integration.findFirst({
    where: { kind: 'FACEBOOK_PAGE', externalId: pageId, deletedAt: null },
  });
}

/** `meta-leadgen` inbox ishlovchisi: `leadgen_id` → `GET /{leadgen_id}` → kiritish. */
export async function handleLeadgenInbox(item: InboxItem): Promise<void | 'SKIPPED'> {
  const p = asObj(item.payload);
  const v = asObj(p.value);
  const leadgenId = str(v.leadgen_id);
  if (!leadgenId) return 'SKIPPED';
  if (await prisma.metaLead.findUnique({ where: { leadgenId }, select: { id: true } }))
    return 'SKIPPED';
  const page = await pageOf(str(p.pageId) ?? str(v.page_id));
  if (!page) return 'SKIPPED';
  let lead: MetaLeadData;
  if (Array.isArray(v.field_data)) {
    // Simulyatsiya (sandbox): tana ichida.
    lead = {
      id: leadgenId,
      form_id: str(v.form_id) ?? '',
      created_time: str(v.created_time) ?? Date.now(),
      field_data: v.field_data as MetaLeadData['field_data'],
      ...(str(v.ad_id) ? { ad_id: str(v.ad_id)! } : {}),
    };
  } else {
    const { ctx } = await graphCtxOf(page.id);
    const r = await graph<Partial<MetaLeadData>>('GET', leadgenId, ctx, {
      query: { fields: LEAD_FIELDS },
    });
    lead = {
      id: leadgenId,
      form_id: r.form_id ?? str(v.form_id) ?? '',
      created_time: r.created_time ?? str(v.created_time) ?? Date.now(),
      field_data: r.field_data ?? [],
      ...(r.ad_id ? { ad_id: r.ad_id } : {}),
      ...(r.ad_name ? { ad_name: r.ad_name } : {}),
      ...(r.campaign_name ? { campaign_name: r.campaign_name } : {}),
      ...(r.platform ? { platform: r.platform } : {}),
    };
  }
  if (!lead.form_id) return 'SKIPPED';
  const r = await ingestMetaLead(page, lead);
  return r.duplicate ? 'SKIPPED' : undefined;
}

// --- Har daqiqalik sinxron (`leadads.sync`) ---

const failKey = (pageId: string) => `leadads-fail-${pageId}`;

export async function syncLeadAds(): Promise<{ pages: number; ingested: number; failed: number }> {
  if (!externalAllowed()) return { pages: 0, ingested: 0, failed: 0 };
  const lock = await redis.set('lock-leadads-sync', '1', 'EX', 300, 'NX');
  if (!lock) return { pages: 0, ingested: 0, failed: 0 };
  let ingested = 0;
  let failed = 0;
  try {
    const pages = await prisma.integration.findMany({
      where: { kind: 'FACEBOOK_PAGE', deletedAt: null, status: { not: 'DISABLED' } },
    });
    for (const page of pages) {
      try {
        const { ctx } = await graphCtxOf(page.id);
        const ck = `leadads-forms-${page.id}`;
        let forms = JSON.parse((await redis.get(ck)) ?? 'null') as Array<{
          id: string;
          name?: string;
          status?: string;
        }> | null;
        if (!forms) {
          const r = await graph<{ data?: Array<{ id: string; name?: string; status?: string }> }>(
            'GET',
            `${page.externalId}/leadgen_forms`,
            ctx,
            { query: { fields: 'id,name,status', limit: 100 } },
          );
          forms = r.data ?? [];
          await redis.set(ck, JSON.stringify(forms), 'EX', 900);
        }
        for (const f of forms.filter((x) => (x.status ?? 'ACTIVE') === 'ACTIVE')) {
          const form = await ensureForm(page, f.id, {
            name: f.name ?? null,
            status: f.status ?? null,
          });
          const since =
            Math.floor((form.lastLeadTime?.getTime() ?? Date.now() - HOUR) / 1000) - 300;
          const r = await graph<{ data?: Array<Partial<MetaLeadData> & { id: string }> }>(
            'GET',
            `${f.id}/leads`,
            ctx,
            {
              query: {
                fields: LEAD_FIELDS,
                limit: 100,
                filtering: JSON.stringify([
                  { field: 'time_created', operator: 'GREATER_THAN', value: since },
                ]),
              },
            },
          );
          for (const l of r.data ?? []) {
            const res = await ingestMetaLead(page, {
              id: l.id,
              form_id: l.form_id ?? f.id,
              created_time: l.created_time ?? Date.now(),
              field_data: l.field_data ?? [],
              ...(l.ad_id ? { ad_id: l.ad_id } : {}),
              ...(l.ad_name ? { ad_name: l.ad_name } : {}),
              ...(l.campaign_name ? { campaign_name: l.campaign_name } : {}),
              ...(l.platform ? { platform: l.platform } : {}),
            });
            if (!res.duplicate) ingested++;
          }
        }
        await redis.del(failKey(page.id));
      } catch (err) {
        failed++;
        await redis.incr(failKey(page.id));
        await redis.expire(failKey(page.id), 86_400);
        logger.warn({ err, integrationId: page.id }, 'Lead Ads sinxroni xato');
      }
    }
    return { pages: pages.length, ingested, failed };
  } finally {
    await redis.del('lock-leadads-sync');
  }
}

export async function leadAdsFailures(): Promise<Array<{ pageId: string; fails: number }>> {
  const pages = await prisma.integration.findMany({
    where: { kind: 'FACEBOOK_PAGE', deletedAt: null },
    select: { id: true },
  });
  const out = [];
  for (const p of pages)
    out.push({ pageId: p.id, fails: Number((await redis.get(failKey(p.id))) ?? 0) });
  return out;
}

// --- Teskari yo'nalish (9.15.3-5) ---

const PHONE_RE = /(?:\+?\d[\d\s\-()]{7,18}\d)/g;

export function phonesInText(text: string | null | undefined): string[] {
  if (!text) return [];
  return [...text.matchAll(PHONE_RE)].map((m) => m[0]).filter((p) => !!normalizePhone(p));
}

/**
 * Instagram/Messenger xabaridagi telefon oxirgi 3 soatda Lead Ads orqali yaratilgan,
 * Instagram/Messenger profili yo'q kartaga tegishli bo'lsa — birlashtiriladi
 * (asosiy — Instagram kartasi).
 */
export async function mergeFormIntoChat(
  messageId: string,
  clientId: string,
  segment: Segment,
): Promise<string | null> {
  const msg = await prisma.message.findUnique({ where: { id: messageId }, select: { text: true } });
  for (const raw of phonesInText(msg?.text)) {
    const p = normalizePhone(raw)!;
    const holder = await prisma.clientPhone.findFirst({
      where: { key: p.key, segment, isActive: true, clientId: { not: clientId } },
      select: { clientId: true },
    });
    if (!holder) continue;
    const recentLead = await prisma.metaLead.findFirst({
      where: {
        clientId: holder.clientId,
        receivedAt: { gte: new Date(Date.now() - MERGE_WINDOW_MS) },
      },
      select: { id: true },
    });
    if (!recentLead) continue;
    const hasChat = await prisma.clientIdentity.count({
      where: { clientId: holder.clientId, channel: { in: ['INSTAGRAM', 'MESSENGER'] } },
    });
    if (hasChat) continue;
    await mergeClients(clientId, holder.clientId, SYSTEM_ACTOR);
    return holder.clientId;
  }
  return null;
}

export function registerLeadAdsListeners(): void {
  domainEvents.on(
    'message.received',
    async (e) => {
      if (e.kind !== 'MESSAGE' || (e.channel !== 'INSTAGRAM' && e.channel !== 'MESSENGER')) return;
      if (!phonesInText(e.textPreview).length) return;
      try {
        await mergeFormIntoChat(e.messageId, e.clientId, e.segment);
      } catch (err) {
        logger.warn({ err, messageId: e.messageId }, 'Lead Ads kartasi birlashtirilmadi');
      }
    },
    { id: 'meta.leadads.reverse-merge', mode: 'async' },
  );
}

export const leadFormsView = async () =>
  (await prisma.metaLeadForm.findMany({ orderBy: { updatedAt: 'desc' } })).map((f) => ({
    ...f,
    fieldMap: (f.fieldMap ?? {}) as Record<string, FieldTarget>,
  }));

export async function patchLeadForm(
  formId: string,
  body: { fieldMap?: Record<string, FieldTarget> | undefined; leadSourceId?: string | undefined },
) {
  const form = await prisma.metaLeadForm.findUnique({ where: { formId } });
  if (!form) throw new AppError('NOT_FOUND');
  if (body.leadSourceId) {
    const ls = await prisma.leadSource.findFirst({
      where: { id: body.leadSourceId, deletedAt: null },
    });
    if (!ls) throw new AppError('LEAD_SOURCE_NOT_FOUND');
  }
  return prisma.metaLeadForm.update({
    where: { formId },
    data: {
      ...(body.fieldMap
        ? {
            fieldMap: {
              ...((form.fieldMap ?? {}) as Record<string, FieldTarget>),
              ...body.fieldMap,
            },
          }
        : {}),
      ...(body.leadSourceId ? { leadSourceId: body.leadSourceId } : {}),
    },
  });
}
