import {
  isSettingKey,
  settingDefault,
  SETTINGS_REGISTRY,
  type Segment,
  type SettingKey,
  type SettingScope,
  type SettingsPatchBody,
  type SettingValue,
  type SettingDefinition,
} from '@azauto/shared';
import type { Redis } from 'ioredis';
import type { RequestMeta } from '../../lib/actor.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { AppError, validationError, zodFields } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import { afterCommit, Prisma, prisma, transaction } from '../../lib/prisma.js';
import { createRedis, redis } from '../../lib/redis.js';
import { emitAll } from '../../lib/socket.js';
import { DEFAULT_TIMEZONE } from '../../lib/time.js';
import { writeAudit } from '../audit/audit.service.js';

/**
 * Sozlamalar (0.7). Bazada faqat admin o'zgartirgan qiymat; o'qishda `standart ⊕ baza`.
 * Kesh: jarayon xotirasi (30 s) → Redis `settings:v{n}` → baza. O'zgarganda `n` oshadi va
 * Redis pub/sub orqali hamma API nusxalari xotira keshini tozalaydi (0.7.2).
 */
export const MEMORY_TTL_MS = 30_000;
const VERSION_KEY = 'settings:ver';
const SNAPSHOT_TTL_SECONDS = 86_400;
export const INVALIDATE_CHANNEL = 'settings:invalidate';

interface StoredRow {
  value: unknown;
  version: number;
  updatedAt: string;
  updatedById: string | null;
}
type Snapshot = Record<string, StoredRow>; // `${key}|${scope}`

const rowKey = (key: string, scope: SettingScope) => `${key}|${scope}`;

export class SettingsStore {
  private snapshot: Snapshot | null = null;
  private loadedAt = 0;
  private subscriber: Redis | null = null;

  constructor(private readonly ttlMs = MEMORY_TTL_MS) {}

  /** Redis pub/sub obunasi: boshqa nusxa o'zgartirsa xotira keshi darhol tozalanadi. */
  async subscribe(): Promise<void> {
    if (this.subscriber) return;
    this.subscriber = createRedis();
    this.subscriber.on('message', (channel) => {
      if (channel === INVALIDATE_CHANNEL) this.invalidateLocal();
    });
    await this.subscriber.subscribe(INVALIDATE_CHANNEL);
  }

  async unsubscribe(): Promise<void> {
    const s = this.subscriber;
    this.subscriber = null;
    if (s) await s.quit().catch(() => s.disconnect());
  }

  invalidateLocal(): void {
    this.snapshot = null;
    this.loadedAt = 0;
  }

  private async load(): Promise<Snapshot> {
    const ver = (await redis.get(VERSION_KEY)) ?? '0';
    const cacheKey = `settings:v${ver}`;
    const cached = await redis.get(cacheKey);
    if (cached) return JSON.parse(cached) as Snapshot;
    const rows = await prisma.setting.findMany();
    const snap: Snapshot = {};
    for (const r of rows) {
      snap[rowKey(r.key, r.scope)] = {
        value: r.value,
        version: r.version,
        updatedAt: r.updatedAt.toISOString(),
        updatedById: r.updatedById,
      };
    }
    await redis.set(cacheKey, JSON.stringify(snap), 'EX', SNAPSHOT_TTL_SECONDS, 'NX');
    return snap;
  }

  async rows(): Promise<Snapshot> {
    if (this.snapshot && Date.now() - this.loadedAt < this.ttlMs) return this.snapshot;
    const snap = await this.load();
    this.snapshot = snap;
    this.loadedAt = Date.now();
    return snap;
  }

  /** Kalit qiymati (standart ⊕ baza). Segmentga bog'liq kalit uchun `segment` kerak. */
  async get<K extends SettingKey>(key: K, segment?: Segment): Promise<SettingValue<K>> {
    const def = SETTINGS_REGISTRY[key];
    const scope = scopeFor(key, segment);
    const row = (await this.rows())[rowKey(key, scope)];
    if (!row) return settingDefault(key, segment);
    // Registr sxemasi o'zgargan bo'lsa (eski qiymat yaroqsiz) — standart qiymat.
    const parsed = def.schema.safeParse(row.value);
    if (!parsed.success) {
      logger.warn({ key, scope }, 'sozlama qiymati sxemaga mos emas, standart ishlatiladi');
      return settingDefault(key, segment);
    }
    return parsed.data as SettingValue<K>;
  }

  async describe(key: SettingKey, segment: Segment) {
    const def = SETTINGS_REGISTRY[key];
    const scope = scopeFor(key, segment);
    const row = (await this.rows())[rowKey(key, scope)];
    return {
      key,
      scope,
      scopeType: def.scope,
      section: def.section,
      public: def.public,
      value: await this.get(key, segment),
      isDefault: !row,
      version: row?.version ?? 0,
      updatedAt: row?.updatedAt ?? null,
      updatedById: row?.updatedById ?? null,
    };
  }
}

function scopeFor(key: SettingKey, segment?: Segment): SettingScope {
  if (SETTINGS_REGISTRY[key].scope === 'GLOBAL') return 'GLOBAL';
  if (!segment) throw new Error(`Sozlama "${key}" segmentga bog'liq: segment berilmagan`);
  return segment;
}

/** Jarayonning asosiy sozlama keshi. */
export const settingsStore = new SettingsStore();

export function getSetting<K extends SettingKey>(
  key: K,
  segment?: Segment,
): Promise<SettingValue<K>> {
  return settingsStore.get(key, segment);
}

export async function getCompanyTimezone(): Promise<string> {
  return (await getSetting('company.timezone')) || DEFAULT_TIMEZONE;
}

/** Sozlama o'zgargach: Redis versiyasi, pub/sub, socket (afterCommit ichida). */
async function invalidateAll(keys: string[]): Promise<void> {
  await redis.incr(VERSION_KEY);
  settingsStore.invalidateLocal();
  await redis.publish(INVALIDATE_CHANNEL, JSON.stringify({ keys }));
  emitAll('settings.updated', { keys });
}

// --- API servislari ---

export async function listSettings(segment: Segment) {
  const keys = Object.keys(SETTINGS_REGISTRY) as SettingKey[];
  return { items: await Promise.all(keys.map((k) => settingsStore.describe(k, segment))) };
}

export async function listPublicSettings(segment: Segment): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(SETTINGS_REGISTRY) as SettingKey[]) {
    if (SETTINGS_REGISTRY[key].public) out[key] = await settingsStore.get(key, segment);
  }
  return out;
}

function assertKey(key: string, index?: number): SettingKey {
  if (!isSettingKey(key)) {
    throw new AppError('SETTING_UNKNOWN', {
      details: { key, ...(index !== undefined ? { index } : {}) },
    });
  }
  return key;
}

function assertScope(key: SettingKey, scope: SettingScope, field: string): void {
  const kind = SETTINGS_REGISTRY[key].scope;
  const ok = kind === 'GLOBAL' ? scope === 'GLOBAL' : scope !== 'GLOBAL';
  if (!ok)
    throw validationError({
      [field]: [kind === 'GLOBAL' ? 'SCOPE_MUST_BE_GLOBAL' : 'SCOPE_MUST_BE_SEGMENT'],
    });
}

const toJson = (v: unknown) => (v === null ? Prisma.JsonNull : (v as Prisma.InputJsonValue));

/** PATCH: hammasi bitta tranzaksiyada; bittasi xato bo'lsa hech biri saqlanmaydi (0.7.4). */
export async function updateSettings(
  items: SettingsPatchBody['items'],
  meta: RequestMeta,
  // 7-modul (7.7.7): `apiWritable: false` kalitlarni faqat egasi modul (`internal`) yozadi.
  o: { internal?: boolean } = {},
) {
  // 1) Hammasi oldindan tekshiriladi.
  const parsed = items.map((item, i) => {
    const key = assertKey(item.key, i);
    if ((SETTINGS_REGISTRY[key] as SettingDefinition).apiWritable === false && !o.internal) {
      throw validationError({ [`items.${i}.key`]: ['NOT_WRITABLE'] });
    }
    assertScope(key, item.scope, `items.${i}.scope`);
    const result = SETTINGS_REGISTRY[key].schema.safeParse(item.value);
    if (!result.success) {
      const fields = Object.fromEntries(
        Object.entries(zodFields(result.error)).map(([k, v]) => [
          k === '_' ? `items.${i}.value` : `items.${i}.value.${k}`,
          v,
        ]),
      );
      throw validationError(fields);
    }
    return { key, scope: item.scope, value: result.data, version: item.version };
  });
  const seen = new Set<string>();
  for (const [i, p] of parsed.entries()) {
    const id = rowKey(p.key, p.scope);
    if (seen.has(id)) throw validationError({ [`items.${i}.key`]: ['DUPLICATE'] });
    seen.add(id);
  }

  // 2) Saqlash.
  const keys = parsed.map((p) => p.key);
  await transaction(async (tx) => {
    for (const p of parsed) {
      const existing = await tx.setting.findUnique({
        where: { key_scope: { key: p.key, scope: p.scope } },
      });
      const currentVersion = existing?.version ?? 0;
      if (p.version !== undefined && p.version !== currentVersion) {
        throw new AppError('CONFLICT', {
          details: { key: p.key, scope: p.scope, version: currentVersion },
        });
      }
      const before = existing
        ? existing.value
        : settingDefault(p.key, p.scope === 'GLOBAL' ? undefined : p.scope);
      if (existing) {
        const res = await tx.setting.updateMany({
          where: { key: p.key, scope: p.scope, version: currentVersion },
          data: { value: toJson(p.value), version: { increment: 1 }, updatedById: meta.actorId },
        });
        if (res.count !== 1)
          throw new AppError('CONFLICT', { details: { key: p.key, scope: p.scope } });
      } else {
        try {
          await tx.setting.create({
            data: {
              key: p.key,
              scope: p.scope,
              value: toJson(p.value),
              version: 1,
              updatedById: meta.actorId,
            },
          });
        } catch (err) {
          if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
            throw new AppError('CONFLICT', { details: { key: p.key, scope: p.scope } });
          }
          throw err;
        }
      }
      await writeAudit(tx, meta, {
        action: 'setting.update',
        entityType: 'Setting',
        entityId: rowKey(p.key, p.scope),
        before: { value: before },
        after: { value: p.value },
      });
    }
    await domainEvents.emit('settings.updated', { keys }, { tx });
    afterCommit(tx, () => invalidateAll(keys));
  });
  settingsStore.invalidateLocal();
  return {
    items: await Promise.all(
      parsed.map((p) => settingsStore.describe(p.key, p.scope === 'GLOBAL' ? 'RETAIL' : p.scope)),
    ),
  };
}

/** DELETE: standart qiymatga qaytarish. */
export async function resetSetting(key: string, scope: SettingScope, meta: RequestMeta) {
  const k = assertKey(key);
  // --- 7-modul (7.7.7): `apiWritable: false` kalit standartga ham API orqali qaytarilmaydi ---
  if ((SETTINGS_REGISTRY[k] as SettingDefinition).apiWritable === false) {
    throw validationError({ key: ['NOT_WRITABLE'] });
  }
  assertScope(k, scope, 'scope');
  await transaction(async (tx) => {
    const existing = await tx.setting.findUnique({ where: { key_scope: { key: k, scope } } });
    if (!existing) return;
    await tx.setting.delete({ where: { key_scope: { key: k, scope } } });
    await writeAudit(tx, meta, {
      action: 'setting.reset',
      entityType: 'Setting',
      entityId: rowKey(k, scope),
      before: { value: existing.value },
      after: { value: settingDefault(k, scope === 'GLOBAL' ? undefined : scope) },
    });
    await domainEvents.emit('settings.updated', { keys: [k] }, { tx });
    afterCommit(tx, () => invalidateAll([k]));
  });
  settingsStore.invalidateLocal();
}
