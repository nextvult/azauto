import { toSearchText } from '@azauto/shared';
import type { ServiceActor } from '../../lib/actor.js';
import { AppError } from '../../lib/errors.js';
import { prisma, type Tx } from '../../lib/prisma.js';
import { addClientPhone, addClientVehicle, updateClient } from '../clients/clients.service.js';
import { getSetting } from '../settings/settings.service.js';

/**
 * `applyExtractedClientInfo` (6.6.13, S.3.7): AI ajratgan ma'lumotni kartaga yozish. Faqat
 * bo'sh maydonlar to'ldiriladi, mavjud ma'lumot almashtirilmaydi; yozish 1-modul servislari
 * orqali (tarix, hodisalar, qidiruv matni ular ichida). Chaqiruvchilar: `ai_extract` qoidasi va
 * 9-modul (🔎 tugma).
 */

export interface ExtractedClientInfo {
  name?: string | null;
  phone?: string | null;
  region?: string | null;
  vehicle?: { model: string; year?: number | null; fuel?: string | null } | null;
}

/** Karta ismi «bo'sh»: yo'q yoki faqat raqam/telefon belgilaridan iborat (lid nomi raqam bo'ladi). */
export const isPlaceholderName = (name: string | null | undefined) =>
  !name || !name.trim() || /^[\d\s+()\-.]+$/.test(name.trim());

/** Modelni solishtirish uchun normallash (registr, bo'shliq va belgilar e'tiborsiz). */
const modelKey = (s: string) => toSearchText(s).replace(/[^\p{L}\p{N}]+/gu, '');

/** Shunga o'xshash mashina: normallangan model teng yoki biri ikkinchisini o'z ichiga oladi. */
function similarModel(a: string, b: string): boolean {
  const x = modelKey(a);
  const y = modelKey(b);
  if (!x || !y) return false;
  return x === y || x.includes(y) || y.includes(x);
}

const SKIP_PHONE_ERRORS = new Set([
  'CLIENT_PHONE_TAKEN',
  'CLIENT_PHONE_INVALID',
  'VALIDATION_ERROR',
]);

export async function applyExtractedClientInfo(
  clientId: string,
  extracted: ExtractedClientInfo,
  actor: ServiceActor,
  opts: { tx?: Tx } = {},
): Promise<{ applied: string[] }> {
  const db = opts.tx ?? prisma;
  const o = opts.tx ? { tx: opts.tx } : {};
  const client = await db.client.findUnique({
    where: { id: clientId },
    select: {
      name: true,
      region: true,
      deletedAt: true,
      vehicles: { select: { model: true } },
    },
  });
  if (!client || client.deletedAt) return { applied: [] };
  const applied: string[] = [];

  // Ism va viloyat — bitta `updateClient` (bo'sh bo'lsa).
  const patch: { name?: string; region?: string } = {};
  const name = extracted.name?.trim();
  if (name && !isPlaceholderName(name) && isPlaceholderName(client.name)) patch.name = name;
  const region = extracted.region?.trim();
  if (region && !client.region) {
    const list = await getSetting('clients.regions');
    const hit = list.find((r) => r.toLocaleLowerCase() === region.toLocaleLowerCase());
    if (hit) patch.region = hit;
  }
  if (patch.name || patch.region) {
    const r = await updateClient(clientId, patch, actor, o);
    applied.push(...r.fields.filter((f) => f === 'name' || f === 'region'));
  }

  // Mashina: kartada o'xshashi bo'lmasa. Yoqilg'i turi kartada maydon emas — yozilmaydi.
  const v = extracted.vehicle;
  const model = v?.model?.trim();
  if (model && !client.vehicles.some((x) => similarModel(x.model, model))) {
    const year = v?.year && Number.isInteger(v.year) ? v.year : null;
    await addClientVehicle(clientId, { model, ...(year ? { year } : {}) }, actor, o);
    applied.push('vehicle');
  }

  // Telefon: yangi va to'g'ri bo'lsa; boshqa kartada bo'lsa qo'shilmaydi (birlashtirilmaydi).
  const phone = extracted.phone?.trim();
  if (phone) {
    try {
      const r = await addClientPhone(clientId, phone, { source: 'AI_EXTRACT' }, actor, o);
      if (r.added) applied.push('phone');
    } catch (err) {
      if (!(err instanceof AppError && SKIP_PHONE_ERRORS.has(err.code))) throw err;
    }
  }
  return { applied };
}
