import { randomBytes } from 'node:crypto';
import {
  DEFAULT_LEAD_FORM,
  leadFormSchema,
  leadSourceCreateBody,
  normalizePhone,
  type LeadForm,
  type LeadSourceCreateBody,
  type LeadSourcePatchBody,
  type Segment,
} from '@azauto/shared';
import { metaOfAny, type ServiceActor } from '../../lib/actor.js';
import { AppError, validationError } from '../../lib/errors.js';
import {
  isUniqueViolation,
  prisma,
  transaction,
  withTx,
  type Prisma,
  type Tx,
} from '../../lib/prisma.js';
import { writeAudit } from '../audit/audit.service.js';
import { assertOwnerValid } from '../clients/clients.service.js';
import { publish } from '../clients/crm.events.js';
import { ingestLead } from '../deals/ingest.service.js';
import { getSetting } from '../settings/settings.service.js';

/** Lid manbalari va o'z formamiz (1.11). */

type Opts = { tx?: Tx };

const SLUG_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
export function newSlug(): string {
  const bytes = randomBytes(10);
  let s = '';
  for (const b of bytes) s += SLUG_ALPHABET[b % SLUG_ALPHABET.length];
  return s;
}

const sourceSelect = {
  id: true,
  type: true,
  channel: true,
  segment: true,
  name: true,
  kind: true,
  slug: true,
  isActive: true,
  targetStage: true,
  defaultOwnerId: true,
  form: true,
  submissionsCount: true,
  lastSubmissionAt: true,
  createdAt: true,
  updatedAt: true,
  version: true,
} satisfies Prisma.LeadSourceSelect;

async function checkTarget(db: Tx, segment: Segment, target: string | undefined) {
  if (!target || target === 'DEFAULT' || target === 'UNSORTED') return;
  const s = await db.pipelineStage.findFirst({
    where: { id: target, segment, isDeleted: false },
    select: { id: true },
  });
  if (!s) throw new AppError('STAGE_INVALID', { details: { stageId: target } });
}

/** `createLeadSource` (S.3.2, 8 va 9-modullar ham chaqiradi). */
export async function createLeadSource(
  input: LeadSourceCreateBody,
  actor: ServiceActor,
  opts: Opts = {},
) {
  const body = leadSourceCreateBody.parse(input);
  if (body.type === 'CHANNEL' && !body.channel) throw validationError({ channel: ['REQUIRED'] });
  const form: LeadForm | null =
    body.form ?? (body.type === 'FORM' ? structuredClone(DEFAULT_LEAD_FORM) : null);
  return withTx(opts.tx, async (tx) => {
    await checkTarget(tx, body.segment, body.targetStage);
    if (body.defaultOwnerId) await assertOwnerValid(tx, body.defaultOwnerId, body.segment);
    for (let attempt = 0; ; attempt++) {
      try {
        const row = await tx.leadSource.create({
          data: {
            type: body.type,
            channel: body.channel ?? null,
            segment: body.segment,
            name: body.name,
            kind: body.kind ?? null,
            slug: newSlug(),
            isActive: body.isActive,
            targetStage: body.targetStage,
            defaultOwnerId: body.defaultOwnerId ?? null,
            form: form ?? undefined,
          },
          select: sourceSelect,
        });
        await writeAudit(tx, metaOfAny(actor), {
          action: 'leadSource.create',
          entityType: 'LeadSource',
          entityId: row.id,
          after: { name: row.name, type: row.type, segment: row.segment },
        });
        return row;
      } catch (err) {
        // Slug to'qnashuvi (36^10) amalda bo'lmaydi; bo'lsa yangisi olinadi.
        if (isUniqueViolation(err) && attempt < 3 && !opts.tx) continue;
        throw err;
      }
    }
  });
}

export async function listLeadSources(segment: Segment) {
  const items = await prisma.leadSource.findMany({
    where: { segment, deletedAt: null },
    orderBy: { createdAt: 'asc' },
    select: sourceSelect,
  });
  return { items };
}

async function requireSource(tx: Tx, id: string, segment: Segment) {
  const s = await tx.leadSource.findFirst({ where: { id, segment, deletedAt: null } });
  if (!s) throw new AppError('LEAD_SOURCE_NOT_FOUND');
  return s;
}

export async function updateLeadSource(
  id: string,
  patch: LeadSourcePatchBody,
  actor: ServiceActor & { segment: Segment },
) {
  return transaction(async (tx) => {
    const cur = await requireSource(tx, id, actor.segment);
    if (patch.version !== undefined && patch.version !== cur.version) {
      throw new AppError('CONFLICT', { details: { version: cur.version } });
    }
    await checkTarget(tx, cur.segment, patch.targetStage);
    if (patch.defaultOwnerId) await assertOwnerValid(tx, patch.defaultOwnerId, cur.segment);
    const data: Prisma.LeadSourceUpdateInput = { version: { increment: 1 } };
    if (patch.name !== undefined) data.name = patch.name;
    if (patch.kind !== undefined) data.kind = patch.kind;
    if (patch.isActive !== undefined) data.isActive = patch.isActive;
    if (patch.targetStage !== undefined) data.targetStage = patch.targetStage;
    if (patch.defaultOwnerId !== undefined) data.defaultOwnerId = patch.defaultOwnerId;
    if (patch.channel !== undefined) data.channel = patch.channel;
    if (patch.form !== undefined) data.form = patch.form;
    const row = await tx.leadSource.update({ where: { id }, data, select: sourceSelect });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'leadSource.update',
      entityType: 'LeadSource',
      entityId: id,
      before: { name: cur.name, isActive: cur.isActive, targetStage: cur.targetStage },
      after: { name: row.name, isActive: row.isActive, targetStage: row.targetStage },
    });
    return row;
  });
}

/** O'chirilganda kelgan arizalar o'chmaydi (1.11.2). */
export async function deleteLeadSource(id: string, actor: ServiceActor & { segment: Segment }) {
  await transaction(async (tx) => {
    const cur = await requireSource(tx, id, actor.segment);
    await tx.leadSource.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, version: { increment: 1 } },
    });
    await writeAudit(tx, metaOfAny(actor), {
      action: 'leadSource.delete',
      entityType: 'LeadSource',
      entityId: id,
      before: { name: cur.name },
    });
  });
}

// --- Ochiq forma (1.11.3) ---

async function activeForm(slug: string) {
  const s = await prisma.leadSource.findUnique({ where: { slug } });
  if (!s || s.deletedAt || !s.isActive || s.type !== 'FORM' || !s.form) {
    throw new AppError('FORM_NOT_FOUND');
  }
  const form = leadFormSchema.safeParse(s.form);
  if (!form.success) throw new AppError('FORM_NOT_FOUND');
  return { source: s, form: form.data };
}

export async function getPublicForm(slug: string) {
  const { form } = await activeForm(slug);
  return {
    title: form.title,
    description: form.description,
    buttonText: form.buttonText,
    fields: form.fields.map(({ key, label, type, required }) => ({ key, label, type, required })),
    logoUrl: await getSetting('company.logoUrl'),
    companyName: await getSetting('company.name'),
  };
}

export const HONEYPOT_FIELD = 'website';

/** `mapTo` bo'lmasa — nom bo'yicha taxmin (1.11.3, 2-qadam). */
function guessTarget(key: string, label: string): string {
  const t = `${key} ${label}`.toLowerCase();
  if (/(^|\b|_)(ism|name|имя|fio)/.test(t)) return 'client.name';
  if (/(phone|telefon|raqam|номер|телефон)/.test(t)) return 'client.phone';
  if (/(city|shahar|viloyat|region|город|регион)/.test(t)) return 'client.region';
  if (/(avto|mashina|car|model|авто|машин)/.test(t)) return 'client.vehicle';
  return 'deal.note';
}

const str = (v: unknown) =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';

export interface SubmitMeta {
  ip: string | null;
  userAgent: string | null;
}

export async function submitPublicForm(
  slug: string,
  body: Record<string, unknown>,
  meta: SubmitMeta,
): Promise<{ ok: true }> {
  const { source, form } = await activeForm(slug);
  // Honeypot: robotga muvaffaqiyat ko'rinadi, lekin hech narsa saqlanmaydi.
  if (str(body[HONEYPOT_FIELD])) return { ok: true };

  const errors: Record<string, string[]> = {};
  const names: string[] = [];
  const phones: string[] = [];
  const notes: string[] = [];
  const custom: Record<string, unknown> = {};
  let region: string | null = null;
  let vehicle: string | null = null;
  const fields: Array<{ label: string; value: string }> = [];
  for (const f of form.fields) {
    const value = str(body[f.key]).slice(0, f.type === 'TEXTAREA' ? 2000 : 300);
    if (!value) {
      if (f.required) errors[f.key] = ['REQUIRED'];
      continue;
    }
    fields.push({ label: f.label, value });
    const target = f.mapTo ?? (f.type === 'PHONE' ? 'client.phone' : guessTarget(f.key, f.label));
    if (target === 'client.phone' || f.type === 'PHONE') {
      if (!normalizePhone(value)) errors[f.key] = ['PHONE_INVALID'];
      else phones.push(value);
    } else if (target === 'client.name') names.push(value);
    else if (target === 'client.region') region ??= value;
    else if (target === 'client.vehicle') vehicle ??= value;
    else if (target.startsWith('custom:')) custom[target.slice(7)] = value;
    else if (target !== 'skip') notes.push(`${f.label}: ${value}`);
  }
  if (Object.keys(errors).length) throw validationError(errors);

  const payload = Object.fromEntries(
    Object.entries(body)
      .filter(([k]) => k !== HONEYPOT_FIELD)
      .slice(0, 50),
  );
  await transaction(async (tx) => {
    const submission = await tx.formSubmission.create({
      data: {
        leadSourceId: source.id,
        kind: 'FORM',
        payload: payload as Prisma.InputJsonValue,
        ip: meta.ip,
        userAgent: meta.userAgent?.slice(0, 500) ?? null,
      },
    });
    const target = source.targetStage === 'DEFAULT' ? undefined : source.targetStage;
    const res = await ingestLead(
      {
        segment: source.segment,
        leadSourceId: source.id,
        channel: 'FORM',
        phones,
        name: names.join(' ') || null,
        region,
        vehicle: vehicle ? { model: vehicle.slice(0, 100) } : null,
        customFields: custom,
        note: notes.join('\n') || null,
        defaultOwnerId: source.defaultOwnerId,
        targetStage: target ?? null,
        sourceName: source.name,
      },
      { tx },
    );
    const submittedAt = new Date();
    await tx.formSubmission.update({
      where: { id: submission.id },
      data: { clientId: res.client.id, dealId: res.deal?.id ?? null, submittedAt },
    });
    await tx.leadSource.update({
      where: { id: source.id },
      data: { submissionsCount: { increment: 1 }, lastSubmissionAt: submittedAt },
    });
    await publish(
      tx,
      'form.submitted',
      {
        submissionId: submission.id,
        leadSourceId: source.id,
        leadSourceName: source.name,
        leadSourceType: source.type,
        kind: 'FORM',
        clientId: res.client.id,
        dealId: res.deal?.id ?? null,
        submittedAt: submittedAt.toISOString(),
        fields,
      },
      { to: { segment: source.segment, ownerId: res.client.ownerId } },
    );
  });
  return { ok: true };
}

/**
 * `recordExternalFormSubmission` (S.3.2, 9-modul Lead Ads). Mijoz va murojaatni 9-modul
 * `ingestLead` bilan oldin yaratadi; bu yerda ariza yozuvi va `form.submitted`.
 * Bir xil `externalId` qayta kelsa — mavjud yozuv qaytadi (hodisa qayta chiqmaydi).
 */
export async function recordExternalFormSubmission(
  input: {
    leadSourceId: string;
    kind: 'LEAD_ADS';
    externalId: string;
    submittedAt: Date;
    fields: Array<{ label: string; value: string }>;
    clientId: string;
    dealId: string | null;
  },
  opts: Opts = {},
): Promise<{ submissionId: string }> {
  return withTx(opts.tx, async (tx) => {
    const source = await tx.leadSource.findUnique({ where: { id: input.leadSourceId } });
    if (!source) throw new AppError('LEAD_SOURCE_NOT_FOUND');
    const existing = await tx.formSubmission.findUnique({
      where: { leadSourceId_externalId: { leadSourceId: source.id, externalId: input.externalId } },
      select: { id: true },
    });
    if (existing) return { submissionId: existing.id };
    const sub = await tx.formSubmission.create({
      data: {
        leadSourceId: source.id,
        kind: 'LEAD_ADS',
        externalId: input.externalId,
        payload: input.fields,
        clientId: input.clientId,
        dealId: input.dealId,
        submittedAt: input.submittedAt,
      },
    });
    await tx.leadSource.update({
      where: { id: source.id },
      data: { submissionsCount: { increment: 1 }, lastSubmissionAt: input.submittedAt },
    });
    const owner = await tx.client.findUnique({
      where: { id: input.clientId },
      select: { ownerId: true },
    });
    await publish(
      tx,
      'form.submitted',
      {
        submissionId: sub.id,
        leadSourceId: source.id,
        leadSourceName: source.name,
        leadSourceType: source.type,
        kind: 'LEAD_ADS',
        clientId: input.clientId,
        dealId: input.dealId,
        submittedAt: input.submittedAt.toISOString(),
        fields: input.fields,
      },
      { to: { segment: source.segment, ownerId: owner?.ownerId ?? null } },
    );
    return { submissionId: sub.id };
  });
}
