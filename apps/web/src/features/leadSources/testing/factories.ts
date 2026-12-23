import { DEFAULT_LEAD_FORM } from '@azauto/shared';
import { http, HttpResponse } from 'msw';
import { uuid } from '@/lib/uuid';
import { leadSourceList, leadSourceSchema, type LeadSource, type Owner } from '../schemas';

// `@/test` ni bu yerdan import qilib bo'lmaydi (boundaries: testing/ — ishlab chiqish kodi sanaladi).
const API = '/api/v1';

let n = 0;

/** `GET /lead-sources` qatori — javob sxemasi bilan tekshiriladi (backend shakli o'zgarsa test yiqiladi). */
export function makeLeadSource(over: Partial<LeadSource> = {}): LeadSource {
  n += 1;
  return leadSourceSchema.parse({
    id: uuid(),
    type: 'FORM',
    channel: null,
    segment: 'RETAIL',
    name: `Forma ${n}`,
    kind: null,
    slug: `slug${String(n).padStart(6, '0')}`,
    isActive: true,
    targetStage: 'DEFAULT',
    defaultOwnerId: null,
    form: structuredClone(DEFAULT_LEAD_FORM),
    submissionsCount: 0,
    lastSubmissionAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    version: 1,
    ...over,
  });
}

export function makeOwner(over: Partial<Owner> = {}): Owner {
  n += 1;
  return { id: uuid(), name: `Xodim ${n}`, role: 'OPERATOR', isActive: true, ...over };
}

/** Ro'yxat + xodimlar handlerlari; `seen` — kelgan so'rovlar (tana va sarlavhalar). */
export function leadSourcesHandlers(items: LeadSource[], owners: Owner[] = []) {
  return [
    http.get(`${API}/lead-sources`, () => HttpResponse.json(leadSourceList.parse({ items }))),
    http.get(`${API}/users`, () => HttpResponse.json({ items: owners, nextCursor: null })),
    http.get(`${API}/settings`, () =>
      HttpResponse.json({
        items: [
          { key: 'leads.unsortedEnabled', value: true, version: 3 },
          { key: 'leads.duplicateControl', value: false, version: 1 },
        ],
      }),
    ),
  ];
}
