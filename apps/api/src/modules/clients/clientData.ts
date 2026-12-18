import { normalizePhone, toSearchText, type NormalizedPhone, type Segment } from '@azauto/shared';
import { AppError } from '../../lib/errors.js';
import type { Db, Tx } from '../../lib/prisma.js';
import { getSetting } from '../settings/settings.service.js';

/**
 * Mijoz kartasining ichki yordamchilari: telefon kalitlari, qulflar, qidiruv matni.
 * Faqat 1-modul ichida ishlatiladi.
 */

/** Telefon/identity bo'yicha parallel yaratishni ketma-ket qilish (tranzaksiya oxirigacha). */
export async function lockKeys(tx: Tx, keys: string[]): Promise<void> {
  // Tartiblangan: ikki so'rov bir-birini kutib qolmasin (deadlock).
  for (const k of [...new Set(keys)].sort()) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${k}))`;
  }
}

export const phoneLockKey = (segment: Segment, key: string) => `crm:phone:${segment}:${key}`;
export const identityLockKey = (channel: string, accountId: string, externalId: string) =>
  `crm:identity:${channel}:${accountId}:${externalId}`;

/** 1.4.2: kompaniyaning o'z raqamlari mijozga qo'shilmaydi. */
export async function ownPhoneKeys(): Promise<Set<string>> {
  const list = await getSetting('company.ownPhones');
  return new Set(list.map((p) => normalizePhone(p)?.key).filter((k): k is string => !!k));
}

/** Telefonni normallashtirish; noto'g'ri bo'lsa `400 CLIENT_PHONE_INVALID`. */
export function parsePhone(raw: string, field = 'phone'): NormalizedPhone {
  const p = normalizePhone(raw);
  if (!p) throw new AppError('CLIENT_PHONE_INVALID', { details: { field, phone: raw } });
  return p;
}

/** Ro'yxatni normallashtirish: takrorlar birlashtiriladi, tartib saqlanadi, o'z raqamlar olinadi. */
export async function parsePhoneList(
  raws: string[],
  opts: { strict: boolean },
): Promise<NormalizedPhone[]> {
  const own = await ownPhoneKeys();
  const out: NormalizedPhone[] = [];
  const seen = new Set<string>();
  for (const [i, raw] of raws.entries()) {
    const p = opts.strict ? parsePhone(raw, `phones.${i}`) : normalizePhone(raw);
    if (!p || seen.has(p.key)) continue;
    if (own.has(p.key)) {
      if (opts.strict) {
        throw new AppError('CLIENT_PHONE_INVALID', {
          details: { field: `phones.${i}`, phone: raw, reason: 'OWN_PHONE' },
        });
      }
      continue;
    }
    seen.add(p.key);
    out.push(p);
  }
  return out;
}

/** Shu segmentda kalit band bo'lgan (o'chirilmagan) karta. */
export async function findPhoneHolder(
  db: Db,
  segment: Segment,
  key: string,
  exceptClientId?: string,
) {
  const row = await db.clientPhone.findFirst({
    where: {
      segment,
      key,
      isActive: true,
      ...(exceptClientId ? { clientId: { not: exceptClientId } } : {}),
    },
    select: { e164: true, client: { select: { id: true, name: true } } },
  });
  return row ? { clientId: row.client.id, clientName: row.client.name, e164: row.e164 } : null;
}

export function phoneTaken(holder: { clientId: string; clientName: string; e164: string }) {
  return new AppError('CLIENT_PHONE_TAKEN', {
    details: { phone: holder.e164, clientId: holder.clientId, clientName: holder.clientName },
  });
}

/** 1.13.2: mijoz, telefon, identity yoki mashina o'zgarganda qayta hisoblanadi. */
export async function refreshSearchText(tx: Db, clientId: string): Promise<void> {
  const c = await tx.client.findUnique({
    where: { id: clientId },
    select: {
      name: true,
      number: true,
      telegramUsername: true,
      phones: { select: { e164: true }, orderBy: { position: 'asc' } },
      identities: { select: { username: true, displayName: true } },
      vehicles: { select: { model: true, plateNumber: true, vin: true } },
    },
  });
  if (!c) return;
  const text = toSearchText(
    c.name,
    c.number,
    c.telegramUsername,
    ...c.phones.map((p) => p.e164.replace(/\D/g, '')),
    ...c.identities.flatMap((i) => [i.username, i.displayName]),
    ...c.vehicles.flatMap((v) => [v.model, v.plateNumber, v.vin]),
  );
  await tx.client.update({ where: { id: clientId }, data: { searchText: text } });
}

/** Qidiruv so'rovini normallashtirish. 2 belgidan qisqa bo'lsa `null` (filtrsiz). */
export function searchTerm(q: string | undefined): { text: string; digits: string | null } | null {
  if (!q) return null;
  const onlyDigits = q.replace(/[\s()+-]/g, '');
  // Telefon bo'lagi: bo'shliq/belgilarsiz raqamlar (`searchText`da raqamlar yopishiq saqlanadi).
  const text = /^\d{4,}$/.test(onlyDigits) ? onlyDigits : toSearchText(q);
  if (text.length < 2) return null;
  const digits = /^\d{4,}$/.test(onlyDigits) ? onlyDigits.slice(-9) : null;
  return { text, digits };
}
