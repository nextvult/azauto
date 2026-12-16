import { normalizePhone, normalizeTelegramUsername } from '@azauto/shared';
import { z } from 'zod';
import type { ServiceActor } from '../../lib/actor.js';
import { transaction } from '../../lib/prisma.js';
import { DataRowError, registerDataEntity, type ImportRowResult } from '../../lib/registries.js';
import { getSetting } from '../settings/settings.service.js';
import { findPhoneHolder, lockKeys, phoneLockKey, refreshSearchText } from './clientData.js';
import { addVehicleTx, bumpVersion, insertPhones, roleCanOwn } from './clients.service.js';
import { exportClientRows } from './clients.list.js';
import { publish, writeClientEvent } from './crm.events.js';
import type { Segment } from '@azauto/shared';

/** CSV import (7.9.3): 1-modul `CLIENTS` handler'i. Murojaat ochilmaydi. */

export const importOptions = z.object({
  onExisting: z.enum(['SKIP', 'FILL_EMPTY']).default('FILL_EMPTY'),
});
export type ImportOptions = z.infer<typeof importOptions>;

export async function importClient(
  row: Record<string, string>,
  ctx: {
    segment: Segment;
    actor: ServiceActor;
    opts: ImportOptions;
    dryRun: boolean;
    jobId?: string;
  },
): Promise<ImportRowResult> {
  const name = (row.name ?? '').trim();
  if (!name || name.length > 150) throw new DataRowError('IMPORT_ROW_NAME_INVALID', 'name');
  const phones = (row.phone ?? '')
    .split(';')
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => normalizePhone(p));
  if (!phones.length || phones.some((p) => !p)) {
    throw new DataRowError('IMPORT_ROW_PHONE_INVALID', 'phone');
  }
  const list = phones.filter(
    (p, i, a): p is NonNullable<typeof p> => a.findIndex((x) => x?.key === p!.key) === i,
  );
  const region = row.region?.trim() || null;
  if (region && !(await getSetting('clients.regions')).includes(region)) {
    throw new DataRowError('IMPORT_ROW_REGION_UNKNOWN', 'region');
  }
  const source = row.source?.trim() || null;
  if (source && !(await getSetting('clients.sources')).some((s) => s.code === source)) {
    throw new DataRowError('IMPORT_ROW_SOURCE_UNKNOWN', 'source');
  }
  const telegram = row.telegram?.trim() ? normalizeTelegramUsername(row.telegram) : null;
  if (row.telegram?.trim() && !telegram)
    throw new DataRowError('IMPORT_ROW_TELEGRAM_INVALID', 'telegram');
  const model = row.vehicle_model?.trim() || null;
  const year = row.vehicle_year?.trim() ? Number(row.vehicle_year) : null;
  if (
    year !== null &&
    (!Number.isInteger(year) || year < 1950 || year > new Date().getFullYear() + 1)
  ) {
    throw new DataRowError('IMPORT_ROW_VEHICLE_YEAR_INVALID', 'vehicle_year');
  }

  return transaction(async (tx) => {
    let ownerId: string | null = null;
    if (row.owner?.trim()) {
      const u = await tx.user.findFirst({
        where: { login: row.owner.trim().toLowerCase(), deletedAt: null, isActive: true },
        select: { id: true, role: true },
      });
      if (!u || !roleCanOwn(u.role, ctx.segment))
        throw new DataRowError('IMPORT_ROW_OWNER_INVALID', 'owner');
      ownerId = u.id;
    }
    await lockKeys(
      tx,
      list.map((p) => phoneLockKey(ctx.segment, p.key)),
    );
    let existingId: string | null = null;
    for (const p of list) {
      const h = await findPhoneHolder(tx, ctx.segment, p.key);
      if (h) {
        existingId = h.clientId;
        break;
      }
    }
    if (existingId) {
      if (ctx.opts.onExisting === 'SKIP') return 'SKIPPED';
      if (ctx.dryRun) return 'UPDATED';
      const c = await tx.client.findUniqueOrThrow({
        where: { id: existingId },
        include: { phones: true, vehicles: true },
      });
      const data: Record<string, unknown> = {};
      if (!c.region && region) data.region = region;
      if (!c.sourceCode && source) data.sourceCode = source;
      if (!c.ownerId && ownerId) data.ownerId = ownerId;
      if (!c.telegramUsername && telegram) data.telegramUsername = telegram;
      const own = new Set(c.phones.map((p) => p.key));
      const add = [];
      for (const p of list) {
        if (own.has(p.key) || (await findPhoneHolder(tx, ctx.segment, p.key, c.id))) continue;
        add.push(p);
      }
      await insertPhones(tx, c.id, ctx.segment, add, { hasPrimary: own.size > 0 });
      if (model && !c.vehicles.some((v) => v.model.toLowerCase() === model.toLowerCase())) {
        await addVehicleTx(tx, c, { model, year }, ctx.actor);
      }
      await bumpVersion(tx, c.id, data);
      await refreshSearchText(tx, c.id);
      await writeClientEvent(tx, {
        clientId: c.id,
        actor: ctx.actor,
        type: 'client.imported',
        data: { importJobId: ctx.jobId ?? null, mode: 'FILL_EMPTY' },
      });
      return 'UPDATED';
    }
    if (ctx.dryRun) return 'CREATED';
    const c = await tx.client.create({
      data: {
        segment: ctx.segment,
        name,
        region,
        sourceCode: source,
        ownerId,
        telegramUsername: telegram,
      },
    });
    await insertPhones(tx, c.id, ctx.segment, list, { hasPrimary: false });
    if (model) await addVehicleTx(tx, c, { model, year }, ctx.actor);
    await refreshSearchText(tx, c.id);
    await writeClientEvent(tx, {
      clientId: c.id,
      actor: { type: 'SYSTEM' },
      type: 'client.created',
      data: { via: 'IMPORT', importJobId: ctx.jobId ?? null },
    });
    // `bulk: true` — socket yuborilmaydi (7.13).
    await publish(tx, 'client.created', { clientId: c.id, segment: ctx.segment, bulk: true });
    return 'CREATED';
  });
}

let registered = false;
export function registerClientsDataEntity(): void {
  if (registered) return;
  registered = true;
  registerDataEntity<ImportOptions>({
    entity: 'CLIENTS',
    importPermission: 'clients.import',
    exportPermission: 'clients.export',
    columns: [
      // 7-modul (7.9.8): `sample` — `template.csv` namuna qatori.
      {
        key: 'name',
        aliases: ['ism', 'имя', 'name'],
        required: true,
        description: '1–150',
        sample: 'Ali Valiyev',
      },
      {
        key: 'phone',
        aliases: ['telefon', 'телефон', 'phone'],
        required: true,
        description: "';' bilan",
        sample: '+998901234567',
      },
      {
        key: 'region',
        aliases: ['viloyat', 'регион', 'region'],
        required: false,
        description: 'clients.regions',
      },
      {
        key: 'source',
        aliases: ['manba', 'источник', 'source'],
        required: false,
        description: 'clients.sources',
      },
      {
        key: 'owner',
        aliases: ["mas'ul", 'ответственный', 'owner'],
        required: false,
        description: 'login',
      },
      {
        key: 'telegram',
        aliases: ['telegram'],
        required: false,
        description: '@username',
        sample: '@username',
      },
      {
        key: 'vehicle_model',
        aliases: ['mashina', 'авто', 'vehicle_model'],
        required: false,
        description: '',
      },
      {
        key: 'vehicle_year',
        aliases: ['yil', 'год', 'vehicle_year'],
        required: false,
        description: '',
      },
    ],
    optionsSchema: importOptions,
    exportRows: exportClientRows,
    importRow: importClient,
  });
}
