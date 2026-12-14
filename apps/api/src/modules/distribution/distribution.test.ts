import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api, bearer, createAndLogin, createUser } from '../../../test/helpers.js';
import { lead, seedCrm, stagesOf } from '../../../test/crm.js';
import { prisma } from '../../lib/prisma.js';
import { redis } from '../../lib/redis.js';
import { registerShiftProvider, resetShiftProvider } from '../../lib/shift.js';
import {
  getDistributionMembers,
  lockKey,
  runRoundRobin,
  syncMemberForUser,
} from './distribution.service.js';

beforeEach(seedCrm);
afterEach(resetShiftProvider);

/** Smenada bo'lmagan xodimlar ro'yxati bilan sinov provayderi. */
function offShift(ids: string[]) {
  const off = new Set(ids);
  registerShiftProvider({
    isOnShift: (u) => Promise.resolve(!off.has(u)),
    filterOnShift: (us) => Promise.resolve(us.filter((u) => !off.has(u))),
    getUpcomingDaysOff: () => Promise.resolve({}),
  });
}

async function setMode(mode: 'ROUND_ROBIN' | 'FIRST_REPLY') {
  await prisma.distributionConfig.upsert({
    where: { segment: 'RETAIL' },
    create: { segment: 'RETAIL', mode },
    update: { mode },
  });
}

describe('navbat bilan taqsimlash (1.9.5)', () => {
  it("ROUND_ROBIN: 3 operator, 6 lid → har biriga 2 tadan, navbat bilan; smenada yo'qqa berilmaydi", async () => {
    offShift([]);
    await setMode('ROUND_ROBIN');
    const ops = await Promise.all([createUser(), createUser(), createUser()]);
    const off = await createUser();
    offShift([off.id]);
    const leads = [];
    for (let i = 0; i < 6; i++) {
      const r = await lead();
      // Eng eskisi birinchi bo'lishi uchun vaqtlar ketma-ket.
      await prisma.deal.update({
        where: { id: r.deal!.id },
        data: { lastActivityAt: new Date(Date.now() - (10 - i) * 60_000) },
      });
      leads.push(r);
    }
    const res = await runRoundRobin('RETAIL');
    const counts = Object.fromEntries(Object.entries(res.assigned).map(([k, v]) => [k, v.length]));
    const sorted = ops.map((o) => o.id).sort();
    expect(counts).toEqual(Object.fromEntries(sorted.map((id) => [id, 2])));
    expect(counts[off.id]).toBeUndefined();
    // Navbat: userId tartibida aylanadi.
    const owners = [];
    for (const l of leads) {
      owners.push((await prisma.client.findUniqueOrThrow({ where: { id: l.client.id } })).ownerId);
    }
    expect(owners).toEqual([...sorted, ...sorted]);
    const first = (await stagesOf())[0]!;
    const deals = await prisma.deal.findMany();
    expect(deals.every((d) => d.status === 'OPEN' && d.stageId === first.id)).toBe(true);
    const ev = await prisma.clientEvent.findFirstOrThrow({
      where: { type: 'client.owner_changed' },
    });
    expect(ev).toMatchObject({ actorType: 'SYSTEM', data: { via: 'ROUND_ROBIN' } });
    // Keyingi o'tishda davom etadi (lastAssignedUserId).
    const next = await lead();
    await runRoundRobin('RETAIL');
    expect((await prisma.client.findUniqueOrThrow({ where: { id: next.client.id } })).ownerId).toBe(
      sorted[0],
    );
  });

  it('3 kundan eski navbatdagi lid avtomatik berilmaydi', async () => {
    offShift([]);
    await setMode('ROUND_ROBIN');
    await createUser();
    const old = await lead();
    await prisma.deal.update({
      where: { id: old.deal!.id },
      data: { lastActivityAt: new Date(Date.now() - 4 * 86_400_000) },
    });
    const res = await runRoundRobin('RETAIL');
    expect(res.assigned).toEqual({});
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: old.client.id } })).ownerId,
    ).toBeNull();
  });

  it("FIRST_REPLY rejimida ishlamaydi; nomzod yo'q bo'lsa to'xtaydi; qulf bo'lsa o'tkazib yuboradi", async () => {
    offShift([]);
    await lead();
    expect((await runRoundRobin('RETAIL')).skipped).toBe('MODE');
    await setMode('ROUND_ROBIN');
    expect((await runRoundRobin('RETAIL')).skipped).toBe('NO_CANDIDATES');
    await createUser();
    await redis.set(lockKey('RETAIL'), 'other', 'PX', 90_000);
    expect((await runRoundRobin('RETAIL')).skipped).toBe('LOCKED');
  });

  it("standart smena: company.workHours bo'yicha", async () => {
    await setMode('ROUND_ROBIN');
    await createUser();
    const admin = await createAndLogin('ADMIN');
    // Ish vaqti 00:00–00:01 — amalda hozir smena yo'q.
    await api()
      .patch('/api/v1/settings')
      .set(bearer(admin.accessToken))
      .send({ items: [{ key: 'company.workHours', value: { start: '00:00', end: '00:01' } }] })
      .expect(200);
    await lead();
    const r = await runRoundRobin('RETAIL', new Date('2026-12-14T12:00:00+05:00'));
    expect(r.skipped).toBe('NO_CANDIDATES');
  });
});

describe('taqsimlash sozlamasi (1.9.4)', () => {
  it("a'zolar: yangi operator avtomatik, faolsizlantirilgan chiqadi; GET onShiftNow bilan", async () => {
    offShift([]);
    const admin = await createAndLogin('ADMIN');
    const a = await createUser();
    const b = await createUser();
    await createUser({ role: 'WHOLESALE_MANAGER' });
    expect((await getDistributionMembers('RETAIL')).map((m) => m.userId).sort()).toEqual(
      [a.id, b.id].sort(),
    );
    const put = await api()
      .put('/api/v1/distribution')
      .set(bearer(admin.accessToken))
      .send({ mode: 'ROUND_ROBIN', members: [{ userId: a.id, receivesLeads: false }] });
    expect(put.status).toBe(200);
    expect(put.body.mode).toBe('ROUND_ROBIN');
    const ma = put.body.members.find((m: { userId: string }) => m.userId === a.id);
    expect(ma).toMatchObject({ receivesLeads: false, onShiftNow: true });

    await prisma.user.update({ where: { id: b.id }, data: { isActive: false } });
    await syncMemberForUser(b.id);
    const get = await api().get('/api/v1/distribution').set(bearer(admin.accessToken));
    expect(get.body.members.map((m: { userId: string }) => m.userId)).toEqual([a.id]);

    const bad = await api()
      .put('/api/v1/distribution')
      .set(bearer(admin.accessToken))
      .send({ mode: 'ROUND_ROBIN', members: [{ userId: admin.userId, receivesLeads: true }] });
    expect(bad.status).toBe(400);
    const op = await createAndLogin('OPERATOR');
    expect((await api().get('/api/v1/distribution').set(bearer(op.accessToken))).status).toBe(403);
  });
});
