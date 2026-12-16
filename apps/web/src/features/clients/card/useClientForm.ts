import type { ClientPatchBody } from '@azauto/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef } from 'react';
import type { CustomField } from '@/app/bootQueries';
import { clientKeys } from '../keys';
import { formatPhone } from '../list/format';
import type { ClientCard } from '../types';
import { cardApi } from './api';
import { refetchClientCard } from './queries';
import { WHOLESALE_FIELDS, type ClientFormValues } from './types';
import { useAutosaveForm } from './useAutosaveForm';
import { cleanPhones, validateClientPatch } from './validation';

/** Avtosaqlash navbatidagi nom (F.11.4: sessiya tugaganda shu nom bilan `sessionStorage` ga). */
export const CLIENT_ENTITY = 'client';

/** Kartadagi qo'shimcha maydonlar: o'chirilmaganlari va mijoz segmentiga tegishlilari (1.10.1). */
export function visibleCustomFields(
  defs: readonly CustomField[] | undefined,
  card: ClientCard,
): CustomField[] {
  return (defs ?? [])
    .filter((d) => d.segment === null || d.segment === card.segment)
    .sort((a, b) => a.position - b.position);
}

/** Server kartasi → forma qiymatlari. */
export function clientFormValues(card: ClientCard, defs: readonly CustomField[]): ClientFormValues {
  const out: ClientFormValues = {
    name: card.name,
    telegramUsername: card.telegramUsername ?? '',
    region: card.region ?? '',
    sourceCode: card.sourceCode ?? '',
    locale: card.locale,
    isBlocked: card.isBlocked,
    phones: card.phones.map((p) => formatPhone(p.e164)),
  };
  for (const def of defs) out[`cf.${def.id}`] = card.customFields[def.id] ?? null;
  for (const f of WHOLESALE_FIELDS) out[`wp.${f}`] = card.wholesaleProfile?.[f] ?? '';
  return out;
}

const NULLABLE_TEXT = new Set(['telegramUsername', 'region', 'sourceCode']);

/** Forma o'zgarishlari → `PATCH /clients/:id` tanasi (1.14.2): `customFields` qisman, `null` — tozalash. */
export function toClientPatch(patch: Partial<ClientFormValues>): Omit<ClientPatchBody, 'version'> {
  const body: Record<string, unknown> = {};
  const custom: Record<string, unknown> = {};
  const wholesale: Record<string, string | null> = {};
  for (const [field, value] of Object.entries(patch)) {
    if (field.startsWith('cf.')) custom[field.slice(3)] = value === '' ? null : (value ?? null);
    else if (field.startsWith('wp.'))
      wholesale[field.slice(3)] = value === '' ? null : String(value);
    else if (NULLABLE_TEXT.has(field)) body[field] = value === '' ? null : value;
    else body[field] = value;
  }
  if (Object.keys(custom).length) body.customFields = custom;
  if (Object.keys(wholesale).length) body.wholesaleProfile = wholesale;
  return body;
}

const NUMBER_RE = /^-?\d+(\.\d+)?$/;

/**
 * Input qiymati (satr) → server turi: bo'sh telefon qatorlari tashlanadi; qo'shimcha maydonda
 * `''` — `null` (tozalash, 1.10.3), `NUMBER` — son. Noto'g'ri son satr qoladi va validatsiyada to'xtaydi.
 */
export function normalizeClientField(
  field: keyof ClientFormValues,
  value: unknown,
  defs: ReadonlyMap<string, CustomField>,
): unknown {
  if (field === 'phones' && Array.isArray(value)) return cleanPhones(value as string[]);
  if (typeof field === 'string' && field.startsWith('cf.') && typeof value === 'string') {
    const v = value.trim();
    if (v === '') return null;
    if (defs.get(field.slice(3))?.type === 'NUMBER') return NUMBER_RE.test(v) ? Number(v) : v;
    return value;
  }
  return value;
}

/** Forma kaliti → `client.updated.fields` dagi nom (`cf.*` → `customFields`, `wp.*` → `wholesaleProfile`). */
export function serverFieldOf(field: string): string {
  if (field.startsWith('cf.')) return 'customFields';
  if (field.startsWith('wp.')) return 'wholesaleProfile';
  return field;
}

/** O'z saqlashimizning socket aks-sadosi shu vaqt ichida keladi deb hisoblanadi (F.6.2.2). */
const ECHO_WINDOW_MS = 5_000;

/** Mijoz kartasi maydonlari — avtosaqlash bilan (F.8.3, F.11). */
export function useClientForm(card: ClientCard, defs: readonly CustomField[]) {
  const qc = useQueryClient();
  const values = useMemo(() => clientFormValues(card, defs), [card, defs]);
  const defsById = useMemo(() => new Map(defs.map((d) => [d.id, d])), [defs]);
  const normalize = useCallback(
    (field: keyof ClientFormValues, value: unknown) => normalizeClientField(field, value, defsById),
    [defsById],
  );
  // Yo'ldagi va yaqinda tugagan saqlashlar. Socket aks-sadosi ko'pincha PATCH javobidan OLDIN keladi
  // (server tranzaksiya ichida e'lon qiladi), shuning uchun maydonlar so'rov yuborilishidan oldin
  // yoziladi; `at` — javob kelgan vaqt (yo'lda bo'lsa `null`).
  const recentSaves = useRef<Array<{ fields: Set<string>; at: number | null }>>([]);

  const form = useAutosaveForm<ClientFormValues>({
    entity: CLIENT_ENTITY,
    id: card.id,
    version: card.version,
    values,
    normalize,
    validate: (patch) => validateClientPatch(patch, defsById),
    save: async (patch, version, o) => {
      const entry = {
        fields: new Set(Object.keys(patch).map(serverFieldOf)),
        at: null as number | null,
      };
      recentSaves.current.push(entry);
      let next: ClientCard;
      try {
        next = await cardApi.patch(card.id, { ...toClientPatch(patch), version }, o);
      } catch (err) {
        // Muvaffaqiyatsiz saqlashning aks-sadosi bo'lmaydi.
        recentSaves.current = recentSaves.current.filter((e) => e !== entry);
        throw err;
      }
      entry.at = Date.now();
      qc.setQueryData(clientKeys.detail(card.id), next);
      // Ro'yxat qatori (ism, telefon…) ham eskirdi; faol bo'lmasa faqat belgilanadi (F.5.2.1).
      void qc.invalidateQueries({ queryKey: clientKeys.all(next.segment) });
      return { version: next.version, values: clientFormValues(next, defs) };
    },
    refetch: async () => {
      const next = await refetchClientCard(qc, card.id);
      return { version: next.version, values: clientFormValues(next, defs) };
    },
  });

  /** `client.updated` hodisasi o'zimiz hozir saqlagan maydonlar haqidami (F.6.2.2)? Hodisa ushlagichida chaqiriladi. */
  const isOwnEcho = useCallback((fields: readonly string[]) => {
    const now = Date.now();
    const live = recentSaves.current.filter((e) => e.at === null || now - e.at <= ECHO_WINDOW_MS);
    recentSaves.current = live;
    return fields.length > 0 && fields.every((f) => live.some((e) => e.fields.has(f)));
  }, []);

  return { form, isOwnEcho };
}
