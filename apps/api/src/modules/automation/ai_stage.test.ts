import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { prisma } from '../../lib/prisma.js';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { addClientVehicle } from '../clients/clients.service.js';
import { changeDealStage } from '../deals/deals.service.js';
import { listRulesPanel } from './automation.service.js';
import { processRuleJob } from './engine/runner.js';
import { lead, stagesOf } from '../../../test/crm.js';
import { clientWithDeal, staff } from '../../../test/tasks.js';
import {
  dispatch,
  firings,
  jobOf,
  ruleDef,
  runJob,
  runSweep,
  seedAutomation,
  settle,
  startAutomationTestWorkers,
} from '../../../test/automation.js';

let workers: Worker[] = [];
beforeAll(() => {
  workers = startAutomationTestWorkers();
});
afterAll(async () => {
  await Promise.all(workers.map((w) => w.close()));
});
beforeEach(async () => {
  await seedAutomation();
});

describe('ai_stage_advance (6.6.1)', () => {
  it("mashina qo'shilganda NEW → INTERESTED, tarixda actorType AI", async () => {
    const r = await lead({ targetStage: 'FIRST' });
    const deal = await prisma.deal.findFirstOrThrow({ where: { clientId: r.client.id } });
    await settle();
    await addClientVehicle(r.client.id, { model: 'Cobalt' }, SYSTEM_ACTOR);
    await settle();
    expect(await jobOf('ai_stage_advance', deal.id)).not.toBeNull();
    await runJob('ai_stage_advance', deal.id);
    const stages = await stagesOf('RETAIL');
    const after = await prisma.deal.findUniqueOrThrow({ where: { id: deal.id } });
    expect(after.stageId).toBe(stages.find((s) => s.role === 'INTERESTED')!.id);
    const f = await firings('ai_stage_advance');
    expect(f).toHaveLength(1);
    expect(f[0]!.status).toBe('DONE');
  });
});

// --- 6.15 «AI bosqich» ---

const KEY = 'ai_stage_advance';
const DAY = 86_400_000;

async function roleStage(role: string) {
  return (await stagesOf('RETAIL')).find((s) => s.role === role)!;
}

/** `OPEN` murojaat berilgan bosqichda (to'g'ridan bazada, hodisasiz). */
async function dealAt(role: string, o: { segment?: 'RETAIL' | 'WHOLESALE'; open?: boolean } = {}) {
  const c = await clientWithDeal({ segment: o.segment ?? 'RETAIL', open: o.open ?? true });
  if (o.open !== false && (o.segment ?? 'RETAIL') === 'RETAIL') {
    await prisma.deal.update({
      where: { id: c.dealId },
      data: { stageId: (await roleStage(role)).id, createdAt: new Date(Date.now() - 60_000) },
    });
  }
  await settle();
  // Yaratilish hodisalaridan qolgan job'lar tozalanadi — har test o'z hodisasini beradi.
  await (await jobOf(KEY, c.dealId))?.job.remove();
  return c;
}

/** Xodim yozgan xabar (baza + `message.sent`). */
async function staffSays(c: { clientId: string; dealId: string }, text: string) {
  const m = await prisma.message.create({
    data: {
      clientId: c.clientId,
      dealId: c.dealId,
      segment: 'RETAIL',
      direction: 'OUT',
      type: 'TEXT',
      authorType: 'USER',
      text,
      occurredAt: new Date(),
    },
  });
  await dispatch('message.sent', {
    messageId: m.id,
    clientId: c.clientId,
    dealId: c.dealId,
    segment: 'RETAIL',
    authorType: 'USER',
    userId: null,
    channel: null,
    accountId: null,
    at: m.occurredAt.toISOString(),
  });
}

async function check(dealId: string) {
  const j = await jobOf(KEY, dealId);
  if (j) await runJob(KEY, dealId);
  return prisma.deal.findUniqueOrThrow({ where: { id: dealId } });
}

describe('ai_stage_advance — 6.15 «AI bosqich»', () => {
  it("«450 000 so'm» → INTERESTED dan PRICE_GIVEN, tarixda actorType AI", async () => {
    const c = await dealAt('INTERESTED');
    await staffSays(c, "Bamper 450 000 so'm bo'ladi");
    const d = await check(c.dealId);
    expect(d.stageId).toBe((await roleStage('PRICE_GIVEN')).id);
    const ev = await prisma.clientEvent.findFirst({
      where: { dealId: c.dealId, type: 'deal.stage_changed' },
      orderBy: { id: 'desc' },
    });
    expect(ev).toMatchObject({ actorType: 'AI', data: { reason: 'ai.price_given' } });
    expect(d.stageChangedManuallyAt).toBeNull();
  });

  it('«2019 yil» va «+998 90 123 45 67» narx emas', async () => {
    const c = await dealAt('INTERESTED');
    await staffSays(c, 'Mashinangiz 2019 yil chiqarilganmi?');
    await staffSays(c, 'Raqamim +998 90 123 45 67');
    const d = await check(c.dealId);
    expect(d.stageId).toBe((await roleStage('INTERESTED')).id);
    expect(await firings(KEY)).toHaveLength(0);
  });

  it("PRICE_GIVEN orqaga qaytmaydi (mashina qo'shilsa ham)", async () => {
    const c = await dealAt('PRICE_GIVEN');
    await addClientVehicle(c.clientId, { model: 'Nexia' }, SYSTEM_ACTOR);
    await settle();
    const d = await check(c.dealId);
    expect(d.stageId).toBe((await roleStage('PRICE_GIVEN')).id);
    expect(await firings(KEY)).toHaveLength(0);
  });

  it("xodim 2 kun oldin o'zgartirgan → tegmaydi; 4 kun oldin → o'tkazadi", async () => {
    const c = await dealAt('NEW');
    await prisma.deal.update({
      where: { id: c.dealId },
      data: { stageChangedManuallyAt: new Date(Date.now() - 2 * DAY) },
    });
    await addClientVehicle(c.clientId, { model: 'Cobalt' }, SYSTEM_ACTOR);
    await settle();
    expect((await check(c.dealId)).stageId).toBe((await roleStage('NEW')).id);

    await prisma.deal.update({
      where: { id: c.dealId },
      data: { stageChangedManuallyAt: new Date(Date.now() - 4 * DAY) },
    });
    await dispatch('deal.reopened', { dealId: c.dealId, clientId: c.clientId });
    expect((await check(c.dealId)).stageId).toBe((await roleStage('INTERESTED')).id);
  });

  it("3 kun jimlik → FOLLOW_UP (SWEEP); FOLLOW_UP roli yo'q → ishlamaydi, panelda STAGE_ROLE_MISSING", async () => {
    const mk = async () => {
      const c = await dealAt('INTERESTED');
      const old = new Date(Date.now() - 4 * DAY);
      await prisma.deal.update({
        where: { id: c.dealId },
        data: { createdAt: new Date(old.getTime() - DAY) },
      });
      await prisma.automationClientState.update({
        where: { clientId: c.clientId },
        data: { lastMessageAt: old, lastMessageDirection: 'OUT', lastMessageFailed: false },
      });
      return c;
    };
    const a = await mk();
    await runSweep(KEY);
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: a.dealId } })).stageId).toBe(
      (await roleStage('FOLLOW_UP')).id,
    );

    const b = await mk();
    await prisma.pipelineStage.update({
      where: { id: (await roleStage('FOLLOW_UP')).id },
      data: { role: null },
    });
    await runSweep(KEY);
    expect((await prisma.deal.findUniqueOrThrow({ where: { id: b.dealId } })).stageId).toBe(
      (await roleStage('INTERESTED')).id,
    );
    const panel = (await listRulesPanel()) as {
      items: Array<{ key: string; warnings: Array<{ code: string; role?: string }> }>;
    };
    const row = panel.items.find((i) => i.key === KEY)!;
    expect(row.warnings).toContainEqual(
      expect.objectContaining({ code: 'STAGE_ROLE_MISSING', role: 'FOLLOW_UP' }),
    );
  });

  it("bosqich nomini o'zgartirish ta'sir qilmaydi (rol bo'yicha)", async () => {
    const st = await roleStage('PRICE_GIVEN');
    await prisma.pipelineStage.update({
      where: { id: st.id },
      data: { nameUz: 'Taklif yuborildi', nameRu: 'Предложение' },
    });
    const c = await dealAt('INTERESTED');
    await staffSays(c, 'Narxi: 350 000');
    expect((await check(c.dealId)).stageId).toBe(st.id);
  });

  it("Optom va Saralanmagan murojaatga tegmaydi; pauzada ishlaydi, bloklanganda yo'q", async () => {
    const w = await dealAt('NEW', { segment: 'WHOLESALE' });
    await addClientVehicle(w.clientId, { model: 'Cobalt' }, SYSTEM_ACTOR);
    const u = await dealAt('NEW', { open: false });
    await addClientVehicle(u.clientId, { model: 'Cobalt' }, SYSTEM_ACTOR);
    await settle();
    await dispatch('deal.created', {
      dealId: u.dealId,
      clientId: u.clientId,
      segment: 'RETAIL',
      status: 'UNSORTED',
    });
    await dispatch('deal.created', {
      dealId: w.dealId,
      clientId: w.clientId,
      segment: 'WHOLESALE',
      status: 'OPEN',
    });
    expect((await check(w.dealId)).status).toBe('OPEN');
    expect((await check(u.dealId)).status).toBe('UNSORTED');
    expect(await firings(KEY)).toHaveLength(0);

    const p = await dealAt('NEW');
    await prisma.client.update({
      where: { id: p.clientId },
      data: { pausedUntil: new Date(Date.now() + DAY) },
    });
    await addClientVehicle(p.clientId, { model: 'Spark' }, SYSTEM_ACTOR);
    await settle();
    expect((await check(p.dealId)).stageId).toBe((await roleStage('INTERESTED')).id);

    const b = await dealAt('NEW');
    await prisma.client.update({ where: { id: b.clientId }, data: { isBlocked: true } });
    await prisma.clientVehicle.create({ data: { clientId: b.clientId, model: 'Matiz' } });
    await dispatch('deal.reopened', { dealId: b.dealId, clientId: b.clientId });
    expect((await check(b.dealId)).stageId).toBe((await roleStage('NEW')).id);
  });

  it("idempotent: bir job parallel ikki marta → bitta firing; qo'lda o'zgarish ustidan yozmaydi", async () => {
    const c = await dealAt('NEW');
    await addClientVehicle(c.clientId, { model: 'Cobalt' }, SYSTEM_ACTOR);
    await settle();
    const j = await jobOf(KEY, c.dealId);
    await Promise.all([
      processRuleJob(ruleDef(KEY), j!.data),
      processRuleJob(ruleDef(KEY), j!.data),
    ]);
    const f = await firings(KEY);
    expect(f).toHaveLength(1);
    expect(f[0]!.status).toBe('DONE');

    // Job navbatda, xodim esa bosqichni qo'lda o'zgartirdi → AI tegmaydi.
    const m = await dealAt('NEW');
    await addClientVehicle(m.clientId, { model: 'Cobalt' }, SYSTEM_ACTOR);
    await settle();
    const { actor } = await staff('ADMIN');
    await changeDealStage(m.dealId, { stageId: (await roleStage('VEHICLE')).id }, actor);
    await settle();
    expect((await check(m.dealId)).stageId).toBe((await roleStage('VEHICLE')).id);
  });
});
