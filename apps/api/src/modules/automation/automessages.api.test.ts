import { randomUUID } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { SYSTEM_ACTOR } from '../../lib/actor.js';
import { prisma } from '../../lib/prisma.js';
import { bufferStream, createFileFromStream } from '../files/files.service.js';
import { stagesOf } from '../../../test/crm.js';
import { seedAutomation } from '../../../test/automation.js';
import { api, bearer, createAndLogin } from '../../../test/helpers.js';

/** 6.6.14 avtoxabar CRUD API (`automation.manage`). 6.15: `409`, `400` (3 MB), `403`. */

const URL = '/api/v1/automation/auto-messages';

beforeEach(async () => {
  await seedAutomation();
});

async function file(userId: string, bytes: number) {
  return createFileFromStream({
    stream: bufferStream(Buffer.alloc(bytes, 'a')),
    name: 'rasm.txt',
    purpose: 'AUTO_MESSAGE',
    maxBytes: 8 * 1024 * 1024,
    actor: { ...SYSTEM_ACTOR, userId },
  });
}

describe('auto-messages API (6.6.14)', () => {
  it("GET: o'chirilmagan bosqichlar (position tartibida) + WON + LOST, qoida yoki null", async () => {
    const admin = await createAndLogin('ADMIN');
    const stages = await stagesOf('RETAIL');
    const res = await api().get(URL).set(bearer(admin.accessToken));
    expect(res.status).toBe(200);
    const items = res.body.items as Array<{ target: Record<string, unknown>; rule: unknown }>;
    expect(items.map((i) => i.target.stageId ?? i.target.dealStatus)).toEqual([
      ...stages.map((s) => s.id),
      'WON',
      'LOST',
    ]);
    expect(items.every((i) => i.rule === null)).toBe(true);
  });

  it('POST 201 + audit; bir bosqichga ikkinchi qoida → 409; PATCH version bilan; DELETE 204', async () => {
    const admin = await createAndLogin('ADMIN');
    const [st] = await stagesOf('RETAIL');
    const body = { stageId: st!.id, enabled: true, textUz: 'Salom', delayHours: 6 };
    const res = await api().post(URL).set(bearer(admin.accessToken)).send(body);
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      stageId: st!.id,
      dealStatus: null,
      enabled: true,
      delayHours: 6,
      maxPerDeal: 1,
      sendFrom: '09:00',
      sendTo: '19:00',
      version: 0,
    });
    const id = res.body.id as string;
    expect(
      await prisma.auditLog.count({ where: { action: 'auto_message.create', entityId: id } }),
    ).toBe(1);

    const dup = await api().post(URL).set(bearer(admin.accessToken)).send(body);
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('AUTO_MESSAGE_EXISTS');

    const won = await api()
      .post(URL)
      .set(bearer(admin.accessToken))
      .send({ dealStatus: 'WON', textRu: 'Спасибо' });
    expect(won.status).toBe(201);

    const list = await api().get(URL).set(bearer(admin.accessToken));
    const rules = (list.body.items as Array<{ rule: { id: string } | null }>).filter((i) => i.rule);
    expect(rules.map((i) => i.rule!.id).sort()).toEqual([id, won.body.id].sort());

    const p = await api()
      .patch(`${URL}/${id}`)
      .set(bearer(admin.accessToken))
      .send({ maxPerDeal: 3, version: 0 });
    expect(p.status).toBe(200);
    expect(p.body).toMatchObject({ maxPerDeal: 3, version: 1 });
    const stale = await api()
      .patch(`${URL}/${id}`)
      .set(bearer(admin.accessToken))
      .send({ maxPerDeal: 2, version: 0 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    expect(
      await prisma.auditLog.count({ where: { action: 'auto_message.update', entityId: id } }),
    ).toBe(1);

    const del = await api().delete(`${URL}/${id}`).set(bearer(admin.accessToken));
    expect(del.status).toBe(204);
    expect(await prisma.autoMessageRule.count({ where: { id } })).toBe(0);
    expect(
      await prisma.auditLog.count({ where: { action: 'auto_message.delete', entityId: id } }),
    ).toBe(1);
    const again = await api().delete(`${URL}/${id}`).set(bearer(admin.accessToken));
    expect(again.status).toBe(404);
    expect(again.body.error.code).toBe('AUTO_MESSAGE_NOT_FOUND');
  });

  it('ikki parallel POST bir bosqichga → bittasi 201, ikkinchisi 409', async () => {
    const admin = await createAndLogin('ADMIN');
    const [st] = await stagesOf('RETAIL');
    const body = { stageId: st!.id, textUz: 'x' };
    const rs = await Promise.all([
      api().post(URL).set(bearer(admin.accessToken)).send(body),
      api().post(URL).set(bearer(admin.accessToken)).send(body),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(await prisma.autoMessageRule.count()).toBe(1);
  });

  it('fayl: 3 MB → 400 AUTO_MESSAGE_FILE_INVALID; topilmasa → 400; 1 MB → 201', async () => {
    const admin = await createAndLogin('ADMIN');
    const [st, st2] = await stagesOf('RETAIL');
    const big = await file(admin.userId, 3 * 1024 * 1024);
    const r1 = await api()
      .post(URL)
      .set(bearer(admin.accessToken))
      .send({ stageId: st!.id, attachmentFileId: big.id });
    expect(r1.status).toBe(400);
    expect(r1.body.error.code).toBe('AUTO_MESSAGE_FILE_INVALID');
    const r2 = await api()
      .post(URL)
      .set(bearer(admin.accessToken))
      .send({ stageId: st!.id, attachmentFileId: randomUUID() });
    expect(r2.body.error.code).toBe('AUTO_MESSAGE_FILE_INVALID');

    const ok = await file(admin.userId, 1024 * 1024);
    const r3 = await api()
      .post(URL)
      .set(bearer(admin.accessToken))
      .send({ stageId: st!.id, enabled: true, attachmentFileId: ok.id });
    expect(r3.status).toBe(201);
    expect(r3.body.attachment).toMatchObject({ id: ok.id, size: 1024 * 1024 });
    // PATCH bilan katta faylga almashtirish ham rad.
    const r4 = await api()
      .patch(`${URL}/${r3.body.id}`)
      .set(bearer(admin.accessToken))
      .send({ attachmentFileId: big.id, version: 0 });
    expect(r4.body.error.code).toBe('AUTO_MESSAGE_FILE_INVALID');
    expect(st2).toBeDefined();
  });

  it("400: bosqich boshqa segmentniki yoki o'chirilgan; yoqilgan qoidada matn ham fayl ham yo'q; sxema xatosi", async () => {
    const admin = await createAndLogin('ADMIN');
    const [wh] = await stagesOf('WHOLESALE');
    const [st, st2] = await stagesOf('RETAIL');
    const other = await api().post(URL).set(bearer(admin.accessToken)).send({ stageId: wh!.id });
    expect(other.status).toBe(400);
    expect(other.body.error.code).toBe('AUTO_MESSAGE_TARGET_INVALID');
    await prisma.pipelineStage.update({ where: { id: st2!.id }, data: { isDeleted: true } });
    const deleted = await api().post(URL).set(bearer(admin.accessToken)).send({ stageId: st2!.id });
    expect(deleted.body.error.code).toBe('AUTO_MESSAGE_TARGET_INVALID');

    const empty = await api()
      .post(URL)
      .set(bearer(admin.accessToken))
      .send({ stageId: st!.id, enabled: true, textUz: '  ' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('AUTO_MESSAGE_TEXT_REQUIRED');

    const off = await api().post(URL).set(bearer(admin.accessToken)).send({ stageId: st!.id });
    expect(off.status).toBe(201);
    const on = await api()
      .patch(`${URL}/${off.body.id}`)
      .set(bearer(admin.accessToken))
      .send({ enabled: true, version: 0 });
    expect(on.body.error.code).toBe('AUTO_MESSAGE_TEXT_REQUIRED');

    for (const bad of [
      {},
      { stageId: st!.id, dealStatus: 'WON' },
      { dealStatus: 'SPAM' },
      { stageId: st!.id, sendFrom: '10:00', sendTo: '10:00' },
      { stageId: st!.id, delayHours: 721 },
      { stageId: st!.id, maxPerDeal: 0 },
    ]) {
      const r = await api().post(URL).set(bearer(admin.accessToken)).send(bad);
      expect(r.status).toBe(400);
      expect(r.body.error.code).toBe('VALIDATION_ERROR');
    }
    const same = await api()
      .patch(`${URL}/${off.body.id}`)
      .set(bearer(admin.accessToken))
      .send({ sendFrom: '19:00', version: 0 });
    expect(same.status).toBe(400);
    expect(same.body.error.code).toBe('VALIDATION_ERROR');
  });

  it("operator → 403 (hamma yo'llar)", async () => {
    const op = await createAndLogin('OPERATOR');
    const [st] = await stagesOf('RETAIL');
    const id = randomUUID();
    const rs = await Promise.all([
      api().get(URL).set(bearer(op.accessToken)),
      api().post(URL).set(bearer(op.accessToken)).send({ stageId: st!.id }),
      api().patch(`${URL}/${id}`).set(bearer(op.accessToken)).send({ version: 0 }),
      api().delete(`${URL}/${id}`).set(bearer(op.accessToken)),
    ]);
    expect(rs.map((r) => r.status)).toEqual([403, 403, 403, 403]);
    expect(await prisma.autoMessageRule.count()).toBe(0);
  });
});
