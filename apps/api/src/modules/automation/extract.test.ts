import type { Worker } from 'bullmq';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { registerAiProvider, type AiProvider } from '../../lib/ai.js';
import { prisma, transaction } from '../../lib/prisma.js';
import { addClientPhone, addClientVehicle } from '../clients/clients.service.js';
import { inbound } from '../../../test/conv.js';
import { clientWithDeal, staff } from '../../../test/tasks.js';
import {
  firings,
  installAi,
  jobOf,
  ruleDef,
  runJob,
  seedAutomation,
  settle,
  startAutomationTestWorkers,
} from '../../../test/automation.js';
import { processRuleJob } from './engine/runner.js';
import { applyExtractedClientInfo } from './extract.service.js';

/** 6.6.13 `ai_extract` va `applyExtractedClientInfo` (S.3.7). */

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

const AI_ACTOR = { type: 'AI' as const, ruleKey: 'ai_extract' };
const TEXT = 'Assalomu alaykum, Cobalt 2020 ga old kolodka kerak';

/** TEST kanalidan yozgan yangi mijoz (haqiqiy oqim: xabar, murojaat, domen hodisalari). */
async function writes(text = TEXT, o: { name?: string; externalId?: string } = {}) {
  const r = await inbound({
    text,
    from: {
      externalId: o.externalId ?? `ext-${Math.random()}`,
      displayName: o.name ?? '998901112233',
    },
  });
  await settle();
  return { clientId: r.clientId!, messageId: r.messageId! };
}

describe('ai_extract (6.6.13)', () => {
  it("AI ulanmagan → job yo'q, firing yo'q; qolgan qoidalar ishlaydi", async () => {
    const c = await writes();
    expect(await jobOf('ai_extract', c.clientId)).toBeNull();
    expect(await firings('ai_extract')).toHaveLength(0);
    expect(await jobOf('awaiting_reply_task', `${c.clientId}.${c.messageId}`)).not.toBeNull();
  });

  it('AI ajratdi → ism, viloyat, mashina, telefon; telefon → «raqamini berdi» vazifasi', async () => {
    const { user } = await staff();
    const calls: unknown[] = [];
    installAi((task, input) => {
      calls.push({ task, input });
      return {
        name: 'Sardor',
        region: 'toshkent shahri',
        phone: '+998 90 777 66 55',
        vehicle: { model: 'Cobalt', year: 2020, fuel: 'METAN' },
      };
    });
    const c = await writes();
    await prisma.client.update({ where: { id: c.clientId }, data: { ownerId: user.id } });
    expect(await jobOf('ai_extract', c.clientId)).not.toBeNull();
    await runJob('ai_extract', c.clientId);
    expect(calls).toHaveLength(1);
    expect((calls[0] as { task: string }).task).toBe('EXTRACT_CLIENT_INFO');
    const card = await prisma.client.findUniqueOrThrow({
      where: { id: c.clientId },
      include: { phones: true, vehicles: true },
    });
    expect(card.name).toBe('Sardor');
    expect(card.region).toBe('Toshkent shahri');
    expect(card.vehicles.map((v) => [v.model, v.year])).toEqual([['Cobalt', 2020]]);
    expect(card.phones.map((p) => p.e164)).toContain('+998907776655');
    const f = await firings('ai_extract');
    expect(f.map((x) => [x.status, x.dedupeKey])).toEqual([
      ['DONE', `${c.clientId}.${c.messageId}`],
    ]);
    expect((f[0]!.data as { applied: string[] }).applied.sort()).toEqual(
      ['name', 'phone', 'region', 'vehicle'].sort(),
    );
    await settle();
    const t = await prisma.task.findFirst({
      where: { clientId: c.clientId, autoKind: 'PHONE_GIVEN' },
    });
    expect(t).not.toBeNull();
  });

  it("chastota: oxirgi ajratishdan intervalMinutes (mashina bor — 60) o'tmaguncha kechiktiriladi", async () => {
    installAi(() => ({ vehicle: { model: 'Nexia 3' } }));
    const ext = 'freq-client';
    const c = await writes(TEXT, { externalId: ext });
    await runJob('ai_extract', c.clientId);
    const [f] = await firings('ai_extract');
    await inbound({ text: 'Narxi qancha bo‘ladi?', from: { externalId: ext, displayName: 'x' } });
    await settle();
    const j = await jobOf('ai_extract', c.clientId);
    expect(j).not.toBeNull();
    const expected = f!.firedAt.getTime() + 60 * 60_000;
    expect(Math.abs(j!.dueAt.getTime() - expected)).toBeLessThan(5000);
  });

  it("mazmunsiz yozish → AI chaqirilmaydi; boshqa kartadagi raqam qo'shilmaydi", async () => {
    let n = 0;
    const other = await clientWithDeal();
    await addClientPhone(other.clientId, '+998935554433', { source: 'USER' }, SYSTEM_ACTOR);
    installAi(() => {
      n += 1;
      return { phone: '+998935554433', vehicle: { model: 'Spark' } };
    });
    const short = await writes('Ok');
    await runJob('ai_extract', short.clientId);
    expect(n).toBe(0);
    expect(await firings('ai_extract')).toHaveLength(0);

    const c = await writes();
    await runJob('ai_extract', c.clientId);
    expect(n).toBe(1);
    const card = await prisma.client.findUniqueOrThrow({
      where: { id: c.clientId },
      include: { phones: true, vehicles: true },
    });
    expect(card.phones.map((p) => p.e164)).not.toContain('+998935554433');
    expect(card.vehicles.map((v) => v.model)).toEqual(['Spark']);
  });

  it('AI_PROVIDER_UNAVAILABLE 5 marta → qoida 15 daqiqaga to‘xtatiladi, keyin job suriladi', async () => {
    const p: AiProvider = {
      isEnabled: async () => true,
      run: async () => {
        throw Object.assign(new Error('down'), { code: 'AI_PROVIDER_UNAVAILABLE' });
      },
    };
    registerAiProvider(p);
    const c = await writes();
    const j = await jobOf('ai_extract', c.clientId);
    const def = ruleDef('ai_extract');
    for (let i = 0; i < 5; i++) {
      await expect(processRuleJob(def, j!.data, { attempt: i + 1, attempts: 10 })).rejects.toThrow(
        'down',
      );
    }
    const row = await prisma.automationRule.findUniqueOrThrow({ where: { key: 'ai_extract' } });
    expect(row.suspendedUntil).not.toBeNull();
    expect(row.suspendReason).toBe('AI_PROVIDER_UNAVAILABLE');
    const out = await processRuleJob(def, j!.data);
    expect(out).toEqual({ rescheduleAt: row.suspendedUntil });
    expect(await firings('ai_extract')).toHaveLength(0);
  });
});

describe('applyExtractedClientInfo (S.3.7)', () => {
  it("faqat bo'sh maydonlar: ism almashtirilmaydi, ro'yxatda yo'q viloyat va o'xshash mashina yozilmaydi", async () => {
    const c = await clientWithDeal({ name: 'Bahodir' });
    await addClientVehicle(c.clientId, { model: 'Chevrolet Cobalt' }, SYSTEM_ACTOR);
    const r = await applyExtractedClientInfo(
      c.clientId,
      { name: 'Sardor', region: 'Mars', vehicle: { model: 'cobalt' } },
      AI_ACTOR,
    );
    expect(r.applied).toEqual([]);
    const card = await prisma.client.findUniqueOrThrow({
      where: { id: c.clientId },
      include: { vehicles: true },
    });
    expect(card.name).toBe('Bahodir');
    expect(card.region).toBeNull();
    expect(card.vehicles).toHaveLength(1);
  });

  it("noto'g'ri raqam xato bermaydi; tranzaksiya ichida ishlaydi", async () => {
    const c = await clientWithDeal({ name: '+998 90 000 00 00' });
    const r = await transaction((tx) =>
      applyExtractedClientInfo(
        c.clientId,
        { name: 'Aziz', phone: '12', vehicle: { model: 'Gentra', year: 2019 } },
        AI_ACTOR,
        { tx },
      ),
    );
    expect(r.applied.sort()).toEqual(['name', 'vehicle']);
  });
});
