import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isApiError } from '@/api/errors';
import { useAutosave, type AutosaveConflict, type AutosaveStatus } from '@/lib/autosave';
import { isSameValue } from '@/lib/conflict';

// Avtosaqlash (F.11) ustidagi forma holati: `useAutosave` navbatni boshqaradi, bu hook esa
// foydalanuvchi kiritgan qiymatlarni (`draft`) saqlaydi. Ko'rinadigan qiymat: tahrirlangan maydon —
// `draft`dan, qolgani — serverdan (kesh). Shuning uchun socket kesh'ni yangilasa ham tahrirlanayotgan
// maydon ustidan yozilmaydi (F.6.2.6), tahrirlanmagan maydonlar esa darhol yangilanadi.

export type AutosaveFormOptions<T extends object> = {
  /** Navbat kaliti (`entity:id`). Sessiya tugaganda shu nom bilan saqlanadi (F.11.4). */
  entity: string;
  id: string;
  version: number;
  /** Joriy server qiymatlari (kesh). 409 da uch tomonlama solishtirish asosi (F.11.5.4). */
  values: T;
  /**
   * `values` — saqlangandan keyingi server qiymatlari (berilsa): `draft` faqat server aynan biz
   * yuborgan qiymatni saqlagan bo'lsa tozalanadi (masalan server bo'shliqni kesgan bo'lsa, xodim
   * yozayotgan matn ko'z oldida o'zgarib qolmaydi).
   */
  save: (
    patch: Partial<T>,
    version: number,
    o: { keepalive?: boolean },
  ) => Promise<{ version: number; values?: T }>;
  refetch: () => Promise<{ version: number; values: T }>;
  /** Xato matni — i18n kaliti. Xato bo'lgan maydon yuborilmaydi (F.11.2). */
  validate?: (patch: Partial<T>) => Partial<Record<keyof T, string>> | null;
  /** Yuborishdan oldin qiymatni toraytirish (masalan bo'sh telefon qatorlari tashlanadi). */
  normalize?: (field: keyof T, value: unknown) => unknown;
};

export type AutosaveForm<T extends object> = {
  value: <K extends keyof T>(field: K) => T[K];
  /**
   * `local` — faqat ko'rinishda (masalan yangi bo'sh telefon qatori): navbatga qo'yilmaydi.
   * `send` — navbatga `normalize(value)` o'rniga aynan shu qiymat (ko'rinish ≠ yuboriladigan).
   */
  set: <K extends keyof T>(
    field: K,
    value: T[K],
    opts?: { immediate?: boolean; local?: boolean; send?: T[K] },
  ) => void;
  /** Ko'p maydonni birdan (F.11.4 «Qo'llash»): navbat orqali darhol yuboriladi. */
  apply: (fields: Partial<T>) => void;
  isEdited: (field: keyof T) => boolean;
  status: AutosaveStatus;
  fieldErrors: Partial<Record<keyof T, string>>;
  conflicts: Array<AutosaveConflict<T>>;
  resolveConflict: (field: keyof T, choice: 'mine' | 'theirs') => void;
  flush: () => Promise<void>;
  /** Mahalliy tahrir bor (yuborilmagan, yo'lda yoki xato bilan qolgan). */
  isDirty: boolean;
  /** «Yangilash» (F.6.2.6): navbat yuboriladi, mahalliy qiymatlar tashlanib server holati ko'rsatiladi. */
  discardDraft: () => Promise<void>;
  /** Oxirgi saqlash xatosi (`ApiError`); muvaffaqiyatli saqlashda tozalanadi. */
  serverError: unknown;
};

const identity = (_field: unknown, value: unknown) => value;

type Confirmed<T> = Partial<Record<keyof T, { raw: unknown; sent: unknown }>>;

/**
 * Ko'rinadigan `draft`: server aynan biz yuborgan qiymatni saqlagan va kesh ham shuni ko'rsatayotgan
 * maydon olib tashlanadi. Kesh yangilanishi (TanStack xabarnomasi) keyingi tick'da keladi, shuning
 * uchun `draft` darhol o'chirilmaydi — aks holda bir kadr eski qiymat ko'rinib qoladi.
 */
function effectiveDraft<T extends object>(
  draft: Partial<T>,
  confirmed: Confirmed<T>,
  values: T,
  normalize: (field: keyof T, value: unknown) => unknown,
): Partial<T> {
  let changed = false;
  const next = { ...draft };
  for (const field of Object.keys(draft) as Array<keyof T>) {
    const c = confirmed[field];
    if (!c || !isSameValue(draft[field], c.raw)) continue;
    if (!isSameValue(normalize(field, values[field]), c.sent)) continue;
    delete next[field];
    changed = true;
  }
  return changed ? next : draft;
}

export function useAutosaveForm<T extends object>(o: AutosaveFormOptions<T>): AutosaveForm<T> {
  const [draft, setDraft] = useState<Partial<T>>({});
  const [confirmed, setConfirmed] = useState<Confirmed<T>>({});
  const [serverError, setServerError] = useState<unknown>(null);
  const normalize = o.normalize ?? identity;
  // `save` asinxron: javob kelganda joriy `draft` kerak (yuborilgandan keyin yozilgan matn ham).
  const draftRef = useRef(draft);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const autosave = useAutosave<T>({
    entity: o.entity,
    id: o.id,
    version: o.version,
    values: o.values,
    validate: o.validate,
    refetch: o.refetch,
    save: async (patch, version, opts) => {
      try {
        const result = await o.save(patch, version, opts);
        setServerError(null);
        const done: Confirmed<T> = {};
        for (const field of Object.keys(patch) as Array<keyof T>) {
          const sent = patch[field];
          // Server qiymatni o'zgartirgan bo'lsa (masalan bo'shliqni kesgan) — `draft` qoladi.
          if (result.values && !isSameValue(normalize(field, result.values[field]), sent)) continue;
          const raw = draftRef.current[field];
          if (isSameValue(normalize(field, raw), sent)) done[field] = { raw, sent };
        }
        setConfirmed((c) => ({ ...c, ...done }));
        return { version: result.version };
      } catch (err) {
        // 409 CONFLICT ni navbat o'zi hal qiladi (tanlov) — umumiy xato sifatida ko'rsatilmaydi.
        if (!(isApiError(err) && err.code === 'CONFLICT')) setServerError(err);
        throw err;
      }
    },
  });
  const { setField, resolveConflict: resolveRaw, flush } = autosave;

  const set = useCallback(
    <K extends keyof T>(
      field: K,
      value: T[K],
      opts?: { immediate?: boolean; local?: boolean; send?: T[K] },
    ) => {
      setDraft((d) => ({ ...d, [field]: value }));
      if (opts?.local) return;
      const queued = opts && 'send' in opts ? opts.send : normalize(field, value);
      setField(field, queued as T[K], { immediate: opts?.immediate ?? false });
    },
    [setField, normalize],
  );

  const apply = useCallback(
    (fields: Partial<T>) => {
      setDraft((d) => ({ ...d, ...fields }));
      for (const field of Object.keys(fields) as Array<keyof T>) {
        setField(field, normalize(field, fields[field]) as T[keyof T], { immediate: true });
      }
    },
    [setField, normalize],
  );

  const resolveConflict = useCallback(
    (field: keyof T, choice: 'mine' | 'theirs') => {
      if (choice === 'theirs') {
        // «Serverdagi»: mahalliy qiymat tashlanadi, forma server qiymatini ko'rsatadi (F.11.5.3).
        setDraft((d) => {
          const next = { ...d };
          delete next[field];
          return next;
        });
        setConfirmed((c) => {
          const next = { ...c };
          delete next[field];
          return next;
        });
      }
      resolveRaw(field, choice);
    },
    [resolveRaw],
  );

  const values = o.values;
  const visible = useMemo(
    () => effectiveDraft(draft, confirmed, values, normalize),
    [draft, confirmed, values, normalize],
  );
  // Kesh tasdiqlagan maydon `draft`dan butunlay olib tashlanadi. Aks holda keyinroq boshqa xodim
  // shu maydonni o'zgartirsa (socket → kesh), `effectiveDraft` endi mos kelmay eski qiymatimiz
  // yana ko'rinib qolardi (F.6.2.6: faqat hozir tahrirlanayotgan maydon himoyalanadi).
  // Render paytidagi holat moslashtirish (React «adjusting state on prop change» naqshi).
  if (visible !== draft) {
    setDraft(visible);
    setConfirmed((c) => {
      const next = { ...c };
      for (const field of Object.keys(c) as Array<keyof T>) {
        if (!Object.hasOwn(visible, field)) delete next[field];
      }
      return next;
    });
  }

  const value = useCallback(
    <K extends keyof T>(field: K): T[K] =>
      Object.hasOwn(visible, field) ? (visible[field] as T[K]) : values[field],
    [visible, values],
  );
  const isEdited = useCallback((field: keyof T) => Object.hasOwn(visible, field), [visible]);

  const discardDraft = useCallback(async () => {
    await flush();
    setDraft({});
    setConfirmed({});
  }, [flush]);

  const hasDraft = Object.keys(visible).length > 0;
  return useMemo(
    () => ({
      value,
      set,
      apply,
      isEdited,
      status: autosave.status,
      fieldErrors: autosave.fieldErrors,
      conflicts: autosave.conflicts,
      resolveConflict,
      flush,
      isDirty: hasDraft || autosave.isDirty,
      discardDraft,
      serverError,
    }),
    [
      value,
      set,
      apply,
      isEdited,
      autosave,
      resolveConflict,
      flush,
      hasDraft,
      discardDraft,
      serverError,
    ],
  );
}
