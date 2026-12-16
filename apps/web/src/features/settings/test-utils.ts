/**
 * Sozlamalar testlari uchun MSW handlerlari (F.15.0.2): `GET/PATCH /settings`, `DELETE /settings/:key`.
 * Javob registrdan yasaladi (backend `describe` shakli) va `settingsListResponse` bilan tekshiriladi.
 */
import {
  SETTINGS_REGISTRY,
  settingDefault,
  type SettingKey,
  type SettingsPatchBody,
} from '@azauto/shared';
import { http, HttpResponse } from 'msw';
import { settingsListResponse } from './schemas';

// `@/test` ni import qilib bo'lmaydi (azauto/boundaries: faqat `*.test.*` fayllar) — yo'l shu yerda.
const API = '/api/v1';

export type SettingOverrides = Partial<Record<SettingKey, unknown>>;

function describeKey(key: SettingKey, over: SettingOverrides, versions: Map<string, number>) {
  const def = SETTINGS_REGISTRY[key];
  const changed = Object.hasOwn(over, key);
  return {
    key,
    scope: def.scope === 'GLOBAL' ? 'GLOBAL' : 'RETAIL',
    scopeType: def.scope,
    section: def.section,
    public: def.public,
    value: changed ? over[key] : settingDefault(key, def.scope === 'GLOBAL' ? undefined : 'RETAIL'),
    isDefault: !changed,
    version: versions.get(key) ?? (changed ? 1 : 0),
    updatedAt: changed ? '2026-12-01T10:00:00.000Z' : null,
    updatedById: null,
  };
}

/**
 * Holatli soxta backend: PATCH qiymatni saqlaydi va `version` ni oshiradi, DELETE standartga qaytaradi.
 * `patches`/`resets` — kelgan so'rovlar (tekshiruv uchun).
 */
export function createSettingsBackend(
  initial: SettingOverrides = {},
  opts: { strictVersions?: boolean } = {},
) {
  const state: SettingOverrides = { ...initial };
  const versions = new Map<string, number>();
  const patches: Array<SettingsPatchBody['items']> = [];
  const resets: Array<{ key: string; scope: string | null }> = [];
  let gets = 0;
  const list = () => ({
    items: (Object.keys(SETTINGS_REGISTRY) as SettingKey[]).map((k) =>
      describeKey(k, state, versions),
    ),
  });
  const handlers = [
    http.get(`${API}/settings`, () => {
      gets += 1;
      return HttpResponse.json(settingsListResponse.parse(list()));
    }),
    http.patch(`${API}/settings`, async ({ request }) => {
      const body = (await request.json()) as SettingsPatchBody;
      patches.push(body.items);
      // Haqiqiy backend kabi (A.5.4): eskirgan `version` → 409, hech narsa saqlanmaydi.
      const stale = body.items.find(
        (i) =>
          opts.strictVersions &&
          i.version !== undefined &&
          i.version !== (versions.get(i.key) ?? (Object.hasOwn(state, i.key) ? 1 : 0)),
      );
      if (stale) {
        return HttpResponse.json(
          { error: { code: 'CONFLICT', message: 'Conflict', details: { key: stale.key } } },
          { status: 409 },
        );
      }
      for (const item of body.items) {
        const key = item.key as SettingKey;
        state[key] = item.value;
        versions.set(key, (item.version ?? 0) + 1);
      }
      const items = list().items.filter((i) => body.items.some((b) => b.key === i.key));
      return HttpResponse.json(settingsListResponse.parse({ items }));
    }),
    http.delete(`${API}/settings/:key`, ({ params, request }) => {
      const key = String(params.key) as SettingKey;
      resets.push({ key, scope: new URL(request.url).searchParams.get('scope') });
      delete state[key];
      versions.delete(key);
      return new HttpResponse(null, { status: 204 });
    }),
  ];
  return {
    handlers,
    patches,
    /** Boshqa tab/xodim saqlagani (PATCH siz): qiymat va `version` server tomonida o'zgaradi. */
    external(key: SettingKey, value: unknown) {
      versions.set(key, (versions.get(key) ?? (Object.hasOwn(state, key) ? 1 : 0)) + 1);
      state[key] = value;
    },
    resets,
    get getCount() {
      return gets;
    },
  };
}
