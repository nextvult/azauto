import { beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';
import { lead, seedCrm, stagesOf } from '../../../test/crm.js';
import { prisma } from '../../lib/prisma.js';
import { ensureDefaultStages, getStageByRole } from './pipeline.service.js';

beforeEach(seedCrm);

describe('voronka bosqichlari (1.3)', () => {
  it('seed: ikkala segmentda standart bosqichlar (role bilan); takror ishga tushirish xavfsiz', async () => {
    await ensureDefaultStages();
    const retail = await stagesOf('RETAIL');
    expect(retail.map((s) => s.role)).toEqual([
      'NEW',
      'VEHICLE',
      'INTERESTED',
      'PRICE_GIVEN',
      'FOLLOW_UP',
    ]);
    expect(await stagesOf('WHOLESALE')).toHaveLength(4);
    expect((await getStageByRole('RETAIL', 'PRICE_GIVEN'))!.nameUz).toBe('Narx berildi');
  });

  it("GET hamma CRM rollariga; PUT faqat settings.manage; tartib massiv bo'yicha", async () => {
    const op = await createAndLogin('OPERATOR');
    const admin = await createAndLogin('ADMIN');
    const get = await api().get('/api/v1/pipeline/stages').set(bearer(op.accessToken));
    expect(get.status).toBe(200);
    expect(get.body.items).toHaveLength(5);
    const [a, b, ...rest] = get.body.items as Array<{
      id: string;
      nameUz: string;
      role: string | null;
    }>;
    const body = {
      stages: [
        { id: b!.id, nameUz: b!.nameUz, color: '#111111', role: b!.role },
        { id: a!.id, nameUz: 'Yangi', nameRu: '', color: '#222222', role: a!.role },
        ...rest.map((s) => ({ id: s.id, nameUz: s.nameUz, role: s.role })),
        { nameUz: 'Kutilmoqda', color: '#333333' },
      ],
    };
    expect(
      (await api().put('/api/v1/pipeline/stages').set(bearer(op.accessToken)).send(body)).status,
    ).toBe(403);
    const put = await api()
      .put('/api/v1/pipeline/stages')
      .set(bearer(admin.accessToken))
      .send(body);
    expect(put.status).toBe(200);
    expect(put.body.items.map((s: { nameUz: string }) => s.nameUz)).toEqual([
      b!.nameUz,
      'Yangi',
      ...rest.map((s) => s.nameUz),
      'Kutilmoqda',
    ]);
    expect(put.body.items[1].nameRu).toBeNull();
    // 1-bosqich endi `b`.
    expect((await getStageByRole('RETAIL'))!.id).toBe(b!.id);
  });

  it("ichida murojaat bor bosqichni o'chirish → 409 STAGE_NOT_EMPTY; bo'shini o'chirish mumkin", async () => {
    const admin = await createAndLogin('ADMIN');
    const stages = await stagesOf();
    const r = await lead({ defaultOwnerId: admin.userId });
    expect(r.deal!.stageId).toBe(stages[0]!.id);
    const withoutFirst = {
      stages: stages.slice(1).map((s) => ({ id: s.id, nameUz: s.nameUz, role: s.role })),
    };
    const res = await api()
      .put('/api/v1/pipeline/stages')
      .set(bearer(admin.accessToken))
      .send(withoutFirst);
    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({
      code: 'STAGE_NOT_EMPTY',
      details: { stageId: stages[0]!.id, count: 1 },
    });
    const withoutLast = {
      stages: stages.slice(0, -1).map((s) => ({ id: s.id, nameUz: s.nameUz, role: s.role })),
    };
    const ok = await api()
      .put('/api/v1/pipeline/stages')
      .set(bearer(admin.accessToken))
      .send(withoutLast);
    expect(ok.status).toBe(200);
    // Yumshoq o'chirish: tarix uchun qoladi.
    const deleted = await prisma.pipelineStage.findUniqueOrThrow({
      where: { id: stages.at(-1)!.id },
    });
    expect(deleted).toMatchObject({ isDeleted: true, role: null });
  });

  it("validatsiya: bo'sh ro'yxat, takroriy role, uzun nom → 400; begona id → STAGE_INVALID", async () => {
    const admin = await createAndLogin('ADMIN');
    const put = (body: object) =>
      api().put('/api/v1/pipeline/stages').set(bearer(admin.accessToken)).send(body);
    expect((await put({ stages: [] })).status).toBe(400);
    expect(
      (
        await put({
          stages: [
            { nameUz: 'A', role: 'NEW' },
            { nameUz: 'B', role: 'NEW' },
          ],
        })
      ).status,
    ).toBe(400);
    expect((await put({ stages: [{ nameUz: 'x'.repeat(51) }] })).status).toBe(400);
    const wholesale = await stagesOf('WHOLESALE');
    const foreign = await put({ stages: [{ id: wholesale[0]!.id, nameUz: 'A' }] });
    expect(foreign.body.error.code).toBe('STAGE_INVALID');
  });
});
