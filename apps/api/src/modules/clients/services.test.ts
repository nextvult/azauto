import { beforeEach, describe, expect, it } from 'vitest';
import { createUser } from '../../../test/helpers.js';
import { dealOf, lead, nextPhone, seedCrm } from '../../../test/crm.js';
import { prisma } from '../../lib/prisma.js';
import { DataRowError, getDataEntity } from '../../lib/registries.js';
import {
  ensureActiveDealForOrder,
  getLeadsDayStats,
  setDealPrimaryTask,
  winDealFromOrder,
} from '../deals/deals.service.js';
import { registerClientsDataEntity } from './clients.import.js';
import {
  addClientPhone,
  attachIdentity,
  findClientByPhone,
  findClientsByVin,
  getClientBrief,
  getHiddenNumberBucket,
  resolveVehicleModel,
  setClientPause,
  setPurchaseStats,
  touchClientMessageTimes,
  upsertVehicleModels,
} from './clients.service.js';
import { searchClientIds } from './clients.list.js';
import { resolvePendingProductRequests } from './requests.service.js';

beforeEach(seedCrm);
const SYSTEM = { type: 'SYSTEM' as const };

/** Boshqa modullarga beriladigan servislar (S.3.2). */
describe('1-modul servislari (S.3.2)', () => {
  it('getClientBrief, findClientByPhone, findClientsByVin, searchClientIds', async () => {
    const owner = await createUser({ name: 'Olim' });
    const phone = nextPhone();
    const r = await lead({ phones: [phone], name: 'Jasur', defaultOwnerId: owner.id });
    await prisma.clientVehicle.create({
      data: { clientId: r.client.id, model: 'Tracker', vin: 'XTA21099043576182' },
    });
    const brief = await getClientBrief(r.client.id);
    expect(brief).toMatchObject({
      name: 'Jasur',
      ownerName: 'Olim',
      phones: [{ e164: phone, isPrimary: true }],
    });
    expect((await findClientByPhone('RETAIL', phone.slice(-9)))!.id).toBe(r.client.id);
    expect(await findClientByPhone('WHOLESALE', phone)).toBeNull();
    expect((await findClientsByVin('xta21099043576182', 'RETAIL')).map((c) => c.id)).toEqual([
      r.client.id,
    ]);
    expect(await searchClientIds('jasur', 'RETAIL')).toEqual([r.client.id]);
  });

  it("addClientPhone: qo'shadi, o'zida bor → added=false, boshqada → CLIENT_PHONE_TAKEN", async () => {
    const a = await lead();
    const b = await lead();
    const p = nextPhone();
    expect(await addClientPhone(a.client.id, p, { source: 'AI_EXTRACT' }, SYSTEM)).toEqual({
      added: true,
      e164: p,
    });
    expect((await addClientPhone(a.client.id, p, { source: 'USER' }, SYSTEM)).added).toBe(false);
    await expect(addClientPhone(b.client.id, p, { source: 'USER' }, SYSTEM)).rejects.toMatchObject({
      code: 'CLIENT_PHONE_TAKEN',
    });
  });

  it("attachIdentity: savatdagi kartadagi profil yangi kartaga o'tadi", async () => {
    const identity = {
      channel: 'INSTAGRAM' as const,
      accountId: 'ig',
      externalId: '42',
      username: 'ali.uz',
    };
    const a = await lead({ identity, phones: [] });
    await prisma.client.update({ where: { id: a.client.id }, data: { deletedAt: new Date() } });
    const b = await lead({ phones: [nextPhone()] });
    await attachIdentity(b.client.id, identity);
    expect((await prisma.clientIdentity.findFirstOrThrow()).clientId).toBe(b.client.id);
  });

  it('getHiddenNumberBucket: segmentga bitta karta (parallelda ham)', async () => {
    const res = await Promise.all(Array.from({ length: 4 }, () => getHiddenNumberBucket('RETAIL')));
    expect(new Set(res.map((c) => c.id)).size).toBe(1);
    expect(res[0]!.isHiddenNumberBucket).toBe(true);
  });

  it('setClientPause, setPurchaseStats, touchClientMessageTimes', async () => {
    const r = await lead();
    const until = new Date(Date.now() + 86_400_000);
    await setClientPause(r.client.id, until, 'AGREED_DATE');
    await setPurchaseStats(r.client.id, { count: 3, sumUzs: '450000.00' });
    const at = new Date(Date.now() + 1000);
    await touchClientMessageTimes(r.client.id, {
      lastInboundAt: at,
      lastMessageAt: at,
      lastInboundPreview: 'x'.repeat(200),
      lastInboundChannel: 'TELEGRAM',
    });
    const c = await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } });
    expect(c).toMatchObject({
      pausedUntil: until,
      purchasesCount: 3,
      lastInboundChannel: 'TELEGRAM',
    });
    expect(c.purchasesSumUzs.toFixed(2)).toBe('450000.00');
    expect(c.lastInboundPreview).toHaveLength(120);
    expect((await dealOf(r.client.id)).lastActivityAt).toEqual(at);
  });

  it('ensureActiveDealForOrder va winDealFromOrder (4-modul)', async () => {
    const r = await lead();
    const { dealId } = await ensureActiveDealForOrder(r.client.id, { amount: '1000' }, SYSTEM);
    expect(dealId).toBe(r.deal!.id);
    expect((await dealOf(r.client.id)).status).toBe('OPEN');
    const won = await winDealFromOrder(dealId, { orderId: dealId, amount: '1000' }, SYSTEM);
    expect(won.status).toBe('WON');
    expect(
      (await winDealFromOrder(dealId, { orderId: dealId, amount: '1' }, SYSTEM)).wonAmount!.toFixed(
        0,
      ),
    ).toBe('1000');
    const again = await ensureActiveDealForOrder(r.client.id, {}, SYSTEM);
    expect(again.dealId).not.toBe(dealId);
  });

  it('setDealPrimaryTask (3-modul) va getLeadsDayStats (6-modul)', async () => {
    const r = await lead();
    const due = new Date(Date.now() + 3600_000);
    await setDealPrimaryTask(r.deal!.id, { taskId: r.deal!.id, dueAt: due });
    expect((await dealOf(r.client.id)).primaryTaskDueAt).toEqual(due);
    await setDealPrimaryTask(r.deal!.id, null);
    expect((await dealOf(r.client.id)).primaryTaskId).toBeNull();
    expect(await getLeadsDayStats({ segment: 'RETAIL' })).toEqual({
      newDeals: 1,
      wonToday: 0,
      unsortedNow: 1,
    });
  });

  it('resolvePendingProductRequests (FOUND): hammasi yopiladi, waitingForProduct=false', async () => {
    const r = await lead();
    for (const text of ['A', 'B']) {
      await prisma.productRequest.create({ data: { clientId: r.client.id, text } });
    }
    await prisma.client.update({ where: { id: r.client.id }, data: { waitingForProduct: true } });
    expect(
      await resolvePendingProductRequests(r.client.id, { resolution: 'FOUND', actor: SYSTEM }),
    ).toEqual({
      count: 2,
    });
    expect(
      (await prisma.client.findUniqueOrThrow({ where: { id: r.client.id } })).waitingForProduct,
    ).toBe(false);
  });

  it('VehicleModel: upsertVehicleModels va resolveVehicleModel', async () => {
    expect(await upsertVehicleModels([{ make: 'Chevrolet', model: 'Cobalt' }])).toEqual({
      created: 1,
      updated: 0,
    });
    expect(
      await upsertVehicleModels([{ make: 'chevrolet', model: 'COBALT', imageUrl: 'x' }]),
    ).toEqual({ created: 0, updated: 1 });
    expect(await resolveVehicleModel('Chevrolet  Cobalt', { create: false })).not.toBeNull();
    expect(await resolveVehicleModel('Lada Vesta', { create: false })).toBeNull();
    expect(await resolveVehicleModel('Lada Vesta', { create: true })).not.toBeNull();
    expect(await prisma.vehicleModel.count()).toBe(2);
  });
});

describe('CSV import handler (7.9.3, registerDataEntity)', () => {
  it('yangi mijoz (murojaatsiz), FILL_EMPTY, SKIP, xato kodlari', async () => {
    registerClientsDataEntity();
    const h = getDataEntity('CLIENTS')!;
    const owner = await createUser({ login: 'olim' });
    const ctx = {
      segment: 'RETAIL' as const,
      actor: SYSTEM,
      opts: { onExisting: 'FILL_EMPTY' },
      dryRun: false,
    };
    const phone = nextPhone();
    expect(
      await h.importRow(
        { name: 'Import', phone: `${phone};${nextPhone()}`, owner: 'olim', vehicle_model: 'Damas' },
        ctx,
      ),
    ).toBe('CREATED');
    const c = await prisma.client.findFirstOrThrow({ include: { phones: true, vehicles: true } });
    expect(c).toMatchObject({ ownerId: owner.id });
    expect(c.phones).toHaveLength(2);
    expect(await prisma.deal.count()).toBe(0);
    expect(await h.importRow({ name: 'X', phone, region: 'Andijon' }, ctx)).toBe('UPDATED');
    expect((await prisma.client.findUniqueOrThrow({ where: { id: c.id } })).region).toBe('Andijon');
    expect(await h.importRow({ name: 'X', phone }, { ...ctx, opts: { onExisting: 'SKIP' } })).toBe(
      'SKIPPED',
    );
    await expect(h.importRow({ name: 'X', phone: '12' }, ctx)).rejects.toBeInstanceOf(DataRowError);
    await expect(
      h.importRow({ name: 'X', phone: nextPhone(), region: 'Mars' }, ctx),
    ).rejects.toMatchObject({
      code: 'IMPORT_ROW_REGION_UNKNOWN',
    });
    // dryRun — hech narsa yozilmaydi.
    expect(await h.importRow({ name: 'D', phone: nextPhone() }, { ...ctx, dryRun: true })).toBe(
      'CREATED',
    );
    expect(await prisma.client.count()).toBe(1);
    // Eksport ham shu handler orqali.
    const batches = [];
    for await (const b of h.exportRows({ segment: 'RETAIL', actor: SYSTEM, filters: {} }))
      batches.push(b);
    expect(batches.flat()[0]).toMatchObject({
      name: 'Import',
      owner: 'olim',
      vehicle_model: 'Damas',
    });
  });
});
