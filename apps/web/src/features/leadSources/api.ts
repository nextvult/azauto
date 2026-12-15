import {
  leadSourceCreateBody,
  leadSourcePatchBody,
  settingsPatchBody,
  type LeadSourceCreateBody,
  type LeadSourcePatchBody,
  type Segment,
} from '@azauto/shared';
import { api } from '@/api/client';
import {
  leadSourceList,
  leadSourceSchema,
  ownerPage,
  settingRows,
  type LeadSource,
  type Owner,
} from './schemas';

// F.3: sof API funksiyalari. Yo'llar: apps/api/src/modules/leads/leads.routes.ts (1.11.2).
// Tana yuborishdan oldin shared sxema bilan `parse` qilinadi (F.4.6).

export const LEAD_SOURCES_PATH = '/lead-sources';

export async function listLeadSources(signal?: AbortSignal): Promise<LeadSource[]> {
  const res = await api.get(LEAD_SOURCES_PATH, { signal, schema: leadSourceList });
  return res.items;
}

export function createLeadSource(input: LeadSourceCreateBody): Promise<LeadSource> {
  return api.post(LEAD_SOURCES_PATH, {
    body: leadSourceCreateBody.parse(input),
    schema: leadSourceSchema,
  });
}

export function updateLeadSource(id: string, patch: LeadSourcePatchBody): Promise<LeadSource> {
  return api.patch(`${LEAD_SOURCES_PATH}/${id}`, {
    body: leadSourcePatchBody.parse(patch),
    schema: leadSourceSchema,
  });
}

/** Yumshoq o'chirish (204). Kelgan arizalar o'chmaydi (1.11.2). */
export function deleteLeadSource(id: string): Promise<void> {
  return api.delete<void>(`${LEAD_SOURCES_PATH}/${id}`);
}

const OWNERS_PAGE_SIZE = 100;
const OWNERS_MAX_PAGES = 20;

/** Faol xodimlar (mas'ul tanlovi). Backend max 100 ta beradi — kursor bo'yicha hammasi. */
export async function listOwners(signal?: AbortSignal): Promise<Owner[]> {
  const out: Owner[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < OWNERS_MAX_PAGES; i++) {
    const page = await api.get('/users', {
      query: { isActive: true, limit: OWNERS_PAGE_SIZE, cursor },
      signal,
      schema: ownerPage,
    });
    out.push(...page.items);
    if (!page.nextCursor) break;
    cursor = page.nextCursor;
  }
  return out;
}

/** Manba 4.9 «Umumiy tumblerlar» (1.11.4): segmentli kalitlar. */
export const LEAD_SETTING_KEYS = ['leads.unsortedEnabled', 'leads.duplicateControl'] as const;
export type LeadSettingKey = (typeof LEAD_SETTING_KEYS)[number];
export type LeadSettingValue = { value: boolean; version: number };
export type LeadSettings = Record<LeadSettingKey, LeadSettingValue>;

/** `GET /settings` (joriy segment bo'yicha, `settings.read`) dan `leads.*` qiymatlari. */
export async function getLeadSettings(signal?: AbortSignal): Promise<LeadSettings> {
  const res = await api.get('/settings', { signal, schema: settingRows });
  const pick = (key: LeadSettingKey): LeadSettingValue => {
    const row = res.items.find((i) => i.key === key);
    // Registr standarti `true` (1.11.4); qator kelmasa ham sahifa ishlaydi.
    return {
      value: typeof row?.value === 'boolean' ? row.value : true,
      version: row?.version ?? 0,
    };
  };
  return {
    'leads.unsortedEnabled': pick('leads.unsortedEnabled'),
    'leads.duplicateControl': pick('leads.duplicateControl'),
  };
}

/** `PATCH /settings`: segmentli kalit `scope` = segment, `version` bilan (A.5.4, 409 `CONFLICT`). */
export async function patchLeadSetting(input: {
  key: LeadSettingKey;
  value: boolean;
  version: number;
  segment: Segment;
}): Promise<void> {
  await api.patch('/settings', {
    body: settingsPatchBody.parse({
      items: [{ key: input.key, scope: input.segment, value: input.value, version: input.version }],
    }),
  });
}
