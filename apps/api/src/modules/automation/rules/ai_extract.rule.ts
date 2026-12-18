import type { SettingValue } from '@azauto/shared';
import { z } from 'zod';
import { getAiProvider } from '../../../lib/ai.js';
import { prisma } from '../../../lib/prisma.js';
import { getConversationContext } from '../../conversations/state.service.js';
import { saveSystemMessage } from '../../conversations/system.service.js';
import { getSetting } from '../../settings/settings.service.js';
import { scheduleRuleJob } from '../engine/queues.js';
import { listen, type RuleDefinition } from '../engine/registry.js';
import { exclusionOf, loadSubject } from '../engine/subject.js';
import { applyExtractedClientInfo, isPlaceholderName } from '../extract.service.js';
import { base } from './_base.js';

/**
 * 6.6.13 `ai_extract`: suhbatdan ism, mashina, telefon, viloyatni AI bilan ajratish (vaqt qismi).
 * `message.received` → job `ai_extract.{clientId}` (`coalesce`: ketma-ket xabarlar bitta
 * chaqiruvga birlashadi). Chastota: oxirgi ajratishdan `intervalMinutes` (mashina yo'q — 10,
 * bor — 60) o'tgan bo'lsa darhol, aks holda o'sha muddat tugashiga. Dedupe
 * `{clientId}.{oxirgiKiruvchiXabarId}`. AI xatolari (`AI_PROVIDER_UNAVAILABLE`,
 * `AI_QUOTA_EXHAUSTED`) job'dan chiqadi — runner qayta uradi va 6.4.10 bo'yicha to'xtatadi.
 */

type P = SettingValue<'automation.aiExtract'>;
const KEY = 'ai_extract';
const TASK = 'EXTRACT_CLIENT_INFO' as const;

const resultSchema = z
  .object({
    name: z.string().trim().max(200).nullish(),
    phone: z.string().trim().max(50).nullish(),
    region: z.string().trim().max(100).nullish(),
    vehicle: z
      .object({
        model: z.string().trim().min(1).max(200),
        year: z.number().int().nullish(),
        fuel: z.string().trim().max(50).nullish(),
      })
      .nullish(),
  })
  .partial();

/** Oxirgi ajratish vaqti — shu mijoz uchun oxirgi bajarilgan firing. */
async function lastExtractAt(clientId: string): Promise<Date | null> {
  const f = await prisma.ruleFiring.findFirst({
    where: { ruleKey: KEY, clientId, status: { in: ['DONE', 'DRY_RUN'] } },
    orderBy: { firedAt: 'desc' },
    select: { firedAt: true },
  });
  return f?.firedAt ?? null;
}

export const rule: RuleDefinition<P> = {
  ...base(KEY),
  loadParams: () => getSetting('automation.aiExtract'),
  listens: [
    listen<'message.received', P>('message.received', async (e, ctx) => {
      // AI ulanmagan → qoida `INACTIVE` (6.15): job qo'yilmaydi, hech narsa yozilmaydi.
      if (e.segment !== 'RETAIL' || !getAiProvider()) return;
      const hasVehicle =
        (await prisma.clientVehicle.count({ where: { clientId: e.clientId } })) > 0;
      const interval =
        (hasVehicle ? ctx.params.intervalMinutes : ctx.params.intervalUnknownVehicleMinutes) *
        60_000;
      const last = await lastExtractAt(e.clientId);
      const at =
        last && last.getTime() + interval > ctx.now.getTime()
          ? new Date(last.getTime() + interval)
          : ctx.now;
      await scheduleRuleJob(KEY, e.clientId, at, { clientId: e.clientId }, { coalesce: true });
    }),
  ],
  async onJob(job, ctx) {
    const clientId = String(job.data.clientId);
    const s = await loadSubject(clientId);
    const msgId = s?.state?.lastInboundMessageId;
    if (!s || !msgId) return;
    const spec = {
      dedupeKey: `${clientId}.${msgId}`,
      action: 'EXTRACT' as const,
      clientId,
      dealId: s.deal?.id ?? null,
    };
    const done = await prisma.ruleFiring.findFirst({
      where: { ruleKey: KEY, dedupeKey: { in: [spec.dedupeKey, `dry.${spec.dedupeKey}`] } },
      select: { id: true },
    });
    if (done) return;
    // Chastota cheklovi job ichida ham: birlashtirilgan job qayta ishga tushsa (bajarilayotganda
    // yangi xabar kelgan), AI oxirgi ajratishdan `intervalMinutes` o'tmaguncha chaqirilmaydi.
    const interval =
      (s.vehicles.length ? ctx.params.intervalMinutes : ctx.params.intervalUnknownVehicleMinutes) *
      60_000;
    const last = await lastExtractAt(clientId);
    if (last && last.getTime() + interval > ctx.now.getTime()) {
      return { rescheduleAt: new Date(last.getTime() + interval) };
    }
    const ex = exclusionOf(s);
    if (ex) {
      await ctx.skip(spec, ex);
      return;
    }
    if (s.client.segment !== 'RETAIL') {
      await ctx.skip(spec, 'WHOLESALE');
      return;
    }
    // Kartada mashina, telefon yoki viloyatdan biri bo'sh (ism — qo'shimcha, 6.6.13).
    const card = await prisma.client.findUniqueOrThrow({
      where: { id: clientId },
      select: { region: true },
    });
    if (s.vehicles.length && s.phones.length && card.region) {
      await ctx.skip(spec, 'NOT_APPLICABLE');
      return;
    }
    // Mijoz mazmunli yozgan: murojaat ochilgandan beri kiruvchi matn (murojaatni ochgan xabar
    // `occurredAt` bo'yicha murojaatdan biroz oldin bo'lishi mumkin — `dealId` bilan ham olinadi).
    const since = s.deal?.createdAt ?? new Date(0);
    const inbound = await prisma.message.findMany({
      where: {
        clientId,
        direction: 'IN',
        text: { not: null },
        OR: [{ occurredAt: { gte: since } }, ...(s.deal ? [{ dealId: s.deal.id }] : [])],
      },
      select: { text: true },
      take: 200,
    });
    const chars = inbound.reduce((n, m) => n + (m.text?.trim().length ?? 0), 0);
    if (chars <= ctx.params.minChars && inbound.length < ctx.params.minMessages) {
      ctx.countSkip('NOT_MEANINGFUL');
      return;
    }
    const ai = getAiProvider();
    if (!ai || !(await ai.isEnabled(TASK))) {
      ctx.countSkip('AI_NOT_CONNECTED');
      return;
    }
    // AI chaqiruvi tranzaksiyadan tashqarida (uzoq); natija qulf ichida yoziladi.
    const messages = await getConversationContext(clientId, { limit: 30 });
    const out = await ai.run(
      TASK,
      {
        messages: messages.map((m) => ({
          at: m.at,
          direction: m.direction,
          authorType: m.authorType,
          text: m.text ?? m.transcript ?? null,
        })),
        card: {
          name: isPlaceholderName(s.client.name) ? null : s.client.name,
          region: card.region,
          phones: s.phones,
          vehicles: s.vehicles.map((v) => v.model),
        },
        regions: await getSetting('clients.regions'),
      },
      { actor: { type: 'AI', ruleKey: KEY }, clientId, segment: 'RETAIL', priority: 'BACKGROUND' },
    );
    const parsed = resultSchema.safeParse(out.data ?? {});
    const extracted = parsed.success ? parsed.data : {};
    await ctx.fire({ ...spec, data: { usageId: out.usageId, model: out.model } }, async (tx) => {
      const r = await applyExtractedClientInfo(
        clientId,
        {
          ...(extracted.name ? { name: extracted.name } : {}),
          ...(extracted.phone ? { phone: extracted.phone } : {}),
          ...(extracted.region ? { region: extracted.region } : {}),
          ...(extracted.vehicle
            ? {
                vehicle: {
                  model: extracted.vehicle.model,
                  year: extracted.vehicle.year ?? null,
                  fuel: extracted.vehicle.fuel ?? null,
                },
              }
            : {}),
        },
        { type: 'AI', ruleKey: KEY },
        { tx },
      );
      if (r.applied.length && ctx.params.chatNote) {
        await saveSystemMessage(
          {
            clientId,
            ...(s.deal ? { dealId: s.deal.id } : {}),
            type: 'NOTE',
            code: 'automation.ai_extract_note',
            params: { applied: r.applied, ...extracted },
            authorType: 'AI',
            idempotencyKey: `${KEY}.${spec.dedupeKey}`,
          },
          { tx },
        );
      }
      return { data: { applied: r.applied } };
    });
  },
};
