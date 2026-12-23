// Avtomatik saqlash navbati (F.11; manba 3.8: ~0,4 s).
//
// Holat modul darajasidagi registrda (`entity:id` → yozuv), komponentda emas: komponent yopilsa
// ham navbat yo'qolmaydi (unmount → darhol yuboriladi), sahifa yopilayotganda hamma navbatni bir
// joydan yuborish mumkin (F.11.3), sessiya tugaganda esa tozalanadi (F.11.4).
//
// Qatlam: `lib` eng pastki qatlam, shuning uchun `@/api` va `@/auth` import qilinmaydi (SHARTNOMA):
// xato tuzilma bo'yicha (`status`/`code`) aniqlanadi, sessiya tugashi esa `handleAutosaveSessionEnd`
// orqali yuqoridan (app qatlami) ulanadi.
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { i18n, loadNamespaces } from '@/i18n';
import { sessionStore, type PendingChange } from '@/lib/storage';
import { toast } from '@/ui';
import { diffConflicts, type FieldConflict } from './conflict';

export type AutosaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';

export type AutosaveOptions<T extends object> = {
  /** Navbat kaliti: bir yozuv (`entity + id`) uchun bir vaqtda bitta so'rov. */
  entity: string;
  id: string;
  /** Boshlang'ich `version`; har muvaffaqiyatdan keyin navbat o'zi yangilaydi (F.11.2). */
  version: number;
  save: (
    patch: Partial<T>,
    version: number,
    o: { keepalive?: boolean },
  ) => Promise<{ version: number }>;
  /** 409 da yozuvni serverdan qayta olish (F.11.5.2). */
  refetch: () => Promise<{ version: number; values: T }>;
  /** Xato bo'lsa maydon yuborilmaydi va navbatda qolmaydi (F.11.2). */
  validate?: (patch: Partial<T>) => Partial<Record<keyof T, string>> | null;
  debounceMs?: number;
  /**
   * Joriy server qiymatlari (shartnomaga qo'shimcha, ixtiyoriy). Maydon tahrirlana boshlanganda
   * shu qiymat «asos» sifatida eslab qolinadi va 409 da uch tomonlama solishtiriladi (F.11.5.4).
   * Berilmasa, server qiymati biznikidan farq qilgan har maydon ziddiyat deb ko'rsatiladi.
   */
  values?: T;
};

export type AutosaveConflict<T extends object> = FieldConflict<T>;

export type AutosaveResult<T extends object> = {
  status: AutosaveStatus;
  setField: <K extends keyof T>(key: K, value: T[K], opts?: { immediate?: boolean }) => void;
  fieldErrors: Partial<Record<keyof T, string>>;
  conflicts: Array<AutosaveConflict<T>>;
  resolveConflict: (field: keyof T, choice: 'mine' | 'theirs') => void;
  flush: () => Promise<void>;
  isDirty: boolean;
};

export const AUTOSAVE_DEBOUNCE_MS = 400; // F.11.2
export const AUTOSAVE_RETRY_MS = 5_000; // F.11.4

type Fields = Record<string, unknown>;
type Conflict = { field: string; mine: unknown; theirs: unknown };
type Snapshot = {
  status: AutosaveStatus;
  fieldErrors: Record<string, string>;
  conflicts: Conflict[];
  isDirty: boolean;
};
type EntryOptions = {
  save(patch: Fields, version: number, o: { keepalive?: boolean }): Promise<{ version: number }>;
  refetch(): Promise<{ version: number; values: Fields }>;
  validate?(patch: Fields): Record<string, string | undefined> | null;
  debounceMs?: number;
  values?: Fields;
};

type Entry = {
  key: string;
  entity: string;
  id: string;
  version: number;
  opts: EntryOptions;
  /** Hali yuborilmagan o'zgarishlar (keyingi so'rov). */
  pending: Fields;
  /** Hozir yo'lda bo'lgan so'rov tanasi. */
  inflight: Fields | null;
  refetching: boolean;
  /** Maydon tahrirlana boshlagandagi server qiymati (409 dagi uch tomonlama solishtirish uchun). */
  base: Fields;
  conflicts: Conflict[];
  fieldErrors: Record<string, string>;
  /** Avtomatik yuborish to'xtatilgan: `network` — 5 s taymer kutadi, `error` — foydalanuvchi harakatini. */
  blocked: 'network' | 'error' | null;
  networkFailed: boolean;
  autoMerged: boolean;
  saved: boolean;
  keepalive: boolean;
  debounceTimer: ReturnType<typeof setTimeout> | null;
  retryTimer: ReturnType<typeof setTimeout> | null;
  /** `clearAutosaveQueue` dan keyin kelgan eski javoblar e'tiborsiz qoladi. */
  generation: number;
  mounts: number;
  waiters: Array<() => void>;
  listeners: Set<() => void>;
  snapshot: Snapshot;
};

/** Asos qiymati noma'lum maydon: 409 da server qiymati biznikidan farq qilsa — ziddiyat. */
const UNKNOWN_BASE: unique symbol = Symbol('autosave.unknownBase');

const entries = new Map<string, Entry>();
let mountedHooks = 0;

const keyOf = (entity: string, id: string): string => `${entity}:${id}`;
const isEmpty = (f: Fields): boolean => Object.keys(f).length === 0;

function deriveStatus(e: Entry): AutosaveStatus {
  if (e.conflicts.length) return 'conflict';
  if (e.inflight || e.refetching) return 'saving';
  if (e.blocked) return 'error';
  if (!isEmpty(e.pending)) return 'dirty';
  if (!isEmpty(e.fieldErrors)) return 'error';
  return e.saved ? 'saved' : 'idle';
}

function isEntryDirty(e: Entry): boolean {
  return !isEmpty(e.pending) || e.inflight !== null || e.refetching || e.conflicts.length > 0;
}

function notify(e: Entry): void {
  e.snapshot = {
    status: deriveStatus(e),
    fieldErrors: { ...e.fieldErrors },
    conflicts: [...e.conflicts],
    isDirty: isEntryDirty(e),
  };
  for (const l of [...e.listeners]) l();
  // So'rov yo'lda bo'lmasa `flush()` kutuvchilari bo'shatiladi (navbat tugadi yoki to'xtadi).
  if (!e.inflight && !e.refetching && e.waiters.length) {
    const ws = e.waiters.splice(0);
    for (const w of ws) w();
  }
}

function createEntry(entity: string, id: string, version: number, opts: EntryOptions): Entry {
  const e: Entry = {
    key: keyOf(entity, id),
    entity,
    id,
    version,
    opts,
    pending: {},
    inflight: null,
    refetching: false,
    base: {},
    conflicts: [],
    fieldErrors: {},
    blocked: null,
    networkFailed: false,
    autoMerged: false,
    saved: false,
    keepalive: false,
    debounceTimer: null,
    retryTimer: null,
    generation: 0,
    mounts: 0,
    waiters: [],
    listeners: new Set(),
    snapshot: { status: 'idle', fieldErrors: {}, conflicts: [], isDirty: false },
  };
  entries.set(e.key, e);
  return e;
}

function clearDebounce(e: Entry): void {
  if (e.debounceTimer !== null) clearTimeout(e.debounceTimer);
  e.debounceTimer = null;
}

function clearRetry(e: Entry): void {
  if (e.retryTimer !== null) clearTimeout(e.retryTimer);
  e.retryTimer = null;
}

type FailureKind = 'network' | 'conflict' | 'other';

/**
 * Ko'rsatish uchun xato turi (avtosaqlash holat matni): `offline` — tarmoq/vaqt tugashi (aloqa yo'q),
 * `server` — 5xx (aloqa BOR, server xato berdi; navbat baribir 5 s da qayta uradi), `rejected` — 4xx
 * (validatsiya/ruxsat; avtomatik qayta urinilmaydi), `null` — xato emas. «Aloqa yo'q» faqat `offline` da.
 */
export function autosaveFailureKind(err: unknown): 'offline' | 'server' | 'rejected' | null {
  if (typeof err !== 'object' || err === null) return null;
  const { status, code } = err as { status?: unknown; code?: unknown };
  if (code === 'NETWORK' || code === 'TIMEOUT' || status === 0) return 'offline';
  if (typeof status === 'number' && status >= 500) return 'server';
  if (typeof status === 'number' && status >= 400) return 'rejected';
  return null;
}

/** `ApiError` tuzilmasi bo'yicha (F.4.1): `NETWORK`/`TIMEOUT`/5xx — aloqa yo'q (F.11.4). */
function classify(err: unknown): FailureKind {
  if (typeof err === 'object' && err !== null) {
    const { status, code } = err as { status?: unknown; code?: unknown };
    if (code === 'NETWORK' || code === 'TIMEOUT') return 'network';
    if (typeof status === 'number' && (status === 0 || status >= 500)) return 'network';
    if (status === 409 && code === 'CONFLICT') return 'conflict';
  }
  return 'other';
}

/** Navbatni yurgizadi: so'rov yo'lda bo'lmasa, yig'ilgan o'zgarishlarni bitta so'rov bilan yuboradi. */
function pump(e: Entry): void {
  if (e.inflight || e.refetching || e.conflicts.length || e.blocked) return;
  if (isEmpty(e.pending)) return;

  const patch = { ...e.pending };
  e.pending = {};
  // F.11.2: validatsiya xatosi bo'lgan maydon yuborilmaydi va navbatda qolmaydi.
  const errors = e.opts.validate?.({ ...patch }) ?? null;
  if (errors) {
    for (const [field, message] of Object.entries(errors)) {
      if (!message) continue;
      e.fieldErrors[field] = message;
      delete patch[field];
      delete e.base[field];
    }
  }
  if (isEmpty(patch)) {
    notify(e);
    return;
  }
  void send(e, patch);
}

async function send(e: Entry, patch: Fields): Promise<void> {
  const gen = e.generation;
  const keepalive = e.keepalive;
  e.keepalive = false;
  e.inflight = patch;
  notify(e);

  let result: { version: number };
  try {
    result = await e.opts.save(patch, e.version, keepalive ? { keepalive: true } : {});
  } catch (err) {
    if (gen !== e.generation) return;
    e.inflight = null;
    // Qiymat tashlanmaydi: yangiroq o'zgarish (pending) eskisidan ustun.
    e.pending = { ...patch, ...e.pending };
    await handleFailure(e, err, gen);
    return;
  }
  if (gen !== e.generation) return;

  e.inflight = null;
  e.version = result.version; // aks holda o'z keyingi PATCH'imiz 409 beradi (F.11.2)
  e.autoMerged = false;
  e.saved = true;
  for (const field of Object.keys(patch)) {
    // Endi serverda biz yuborgan qiymat turibdi: hali navbatda bo'lsa, asosi shu qiymat.
    if (Object.hasOwn(e.pending, field)) e.base[field] = patch[field];
    else delete e.base[field];
  }
  if (e.networkFailed) {
    e.networkFailed = false;
    toast.success(i18n.t('autosave:restored'));
  }
  pump(e); // navbatda turgan keyingi o'zgarish (tartib saqlanadi)
  notify(e);
}

async function handleFailure(e: Entry, err: unknown, gen: number): Promise<void> {
  const kind = classify(err);
  if (kind === 'network') {
    // F.11.4: xotirada qoladi, 5 s da qayta urinadi. Banner API qatlamidagi holatdan chiqadi.
    e.networkFailed = true;
    e.blocked = 'network';
    clearRetry(e);
    e.retryTimer = setTimeout(() => {
      e.retryTimer = null;
      if (e.blocked === 'network') e.blocked = null;
      pump(e);
      notify(e);
    }, AUTOSAVE_RETRY_MS);
    notify(e);
    return;
  }
  if (kind === 'conflict') {
    await handleConflict(e, gen);
    return;
  }
  // Boshqa 4xx: holat `error`, qiymat navbatda qoladi; keyingi o'zgarish yoki `flush()` qayta yuboradi.
  e.blocked = 'error';
  notify(e);
}

/** F.11.5: forma yopilmaydi, yozuv qayta olinadi, farq bo'lsa tanlov, bo'lmasa avtomatik birlashtirish. */
async function handleConflict(e: Entry, gen: number): Promise<void> {
  e.refetching = true;
  notify(e);
  let server: { version: number; values: Fields };
  try {
    server = await e.opts.refetch();
  } catch {
    if (gen !== e.generation) return;
    e.refetching = false;
    e.blocked = 'error';
    notify(e);
    return;
  }
  if (gen !== e.generation) return;
  e.refetching = false;
  e.version = server.version;

  const dirty = e.pending;
  const base: Fields = {};
  for (const field of Object.keys(dirty)) {
    base[field] = Object.hasOwn(e.base, field) ? e.base[field] : UNKNOWN_BASE;
    // Keyingi solishtirish yangi server holatiga nisbatan bo'ladi.
    e.base[field] = server.values[field];
  }
  const conflicts = diffConflicts<Fields>(dirty, base, server.values);
  if (conflicts.length) {
    e.conflicts = conflicts.map((c) => ({
      field: String(c.field),
      mine: c.mine,
      theirs: c.theirs,
    }));
    notify(e);
    return;
  }
  if (e.autoMerged) {
    // Avtomatik birlashtirish faqat 1 marta (F.11.5.4): yana 409 — to'xtaymiz, qiymat saqlanadi.
    e.blocked = 'error';
    notify(e);
    return;
  }
  e.autoMerged = true;
  pump(e);
  notify(e);
}

function setEntryField(e: Entry, field: string, value: unknown, immediate: boolean): void {
  if (!Object.hasOwn(e.base, field)) {
    e.base[field] = e.opts.values ? e.opts.values[field] : UNKNOWN_BASE;
  }
  // Ziddiyatdagi maydonni qayta yozish — «Sizniki» tanlovi, yangi qiymat bilan.
  e.conflicts = e.conflicts.filter((c) => c.field !== field);
  delete e.fieldErrors[field];
  e.pending[field] = value;
  e.saved = false;
  if (e.blocked === 'error') e.blocked = null;

  clearDebounce(e);
  if (immediate) {
    // select/checkbox/date: debounce 0, lekin baribir navbat orqali (F.11.2).
    pump(e);
  } else {
    e.debounceTimer = setTimeout(() => {
      e.debounceTimer = null;
      pump(e);
      notify(e);
    }, e.opts.debounceMs ?? AUTOSAVE_DEBOUNCE_MS);
  }
  notify(e);
}

function resolveEntryConflict(e: Entry, field: string, choice: 'mine' | 'theirs'): void {
  if (!e.conflicts.some((c) => c.field === field)) return;
  e.conflicts = e.conflicts.filter((c) => c.field !== field);
  if (choice === 'theirs') {
    // Mahalliy o'zgarish tashlanadi; forma serverdagi qiymatni ko'rsatadi.
    delete e.pending[field];
    delete e.base[field];
  }
  if (!e.conflicts.length) {
    // «Sizniki» qolgan maydonlar yangi `version` bilan qayta yuboriladi.
    e.autoMerged = false;
    pump(e);
  }
  notify(e);
}

function flushEntry(e: Entry, keepalive: boolean): Promise<void> {
  clearDebounce(e);
  clearRetry(e);
  if (keepalive) e.keepalive = true;
  // Foydalanuvchi so'radi («Qayta urinish», yangi versiya, sahifa yopilishi): to'xtatilgan navbat ham yuboriladi.
  e.blocked = null;
  pump(e);
  const done =
    e.inflight || e.refetching
      ? new Promise<void>((resolve) => e.waiters.push(resolve))
      : Promise.resolve();
  notify(e);
  return done;
}

// --- Oyna yopilishi (F.11.3) ----------------------------------------------------------------

function onPageHide(): void {
  void flushAllAutosaves({ keepalive: true });
}

function onVisibilityChange(): void {
  if (document.visibilityState === 'hidden') void flushAllAutosaves({ keepalive: true });
}

function onBeforeUnload(ev: BeforeUnloadEvent): void {
  if (!hasUnsavedChanges()) return;
  // Brauzerning standart «saqlanmagan o'zgarishlar» ogohlantirishi (matnni brauzer o'zi beradi).
  ev.preventDefault();
  ev.returnValue = '';
}

function attachWindowListeners(): void {
  // «Aloqa tiklandi — saqlandi» matni komponentdan tashqarida olinadi: namespace oldindan yuklanadi.
  if (i18n.isInitialized) void loadNamespaces('autosave').catch(() => undefined);
  window.addEventListener('pagehide', onPageHide);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('beforeunload', onBeforeUnload);
}

function detachWindowListeners(): void {
  window.removeEventListener('pagehide', onPageHide);
  document.removeEventListener('visibilitychange', onVisibilityChange);
  window.removeEventListener('beforeunload', onBeforeUnload);
}

// --- Hook ------------------------------------------------------------------------------------

// Hook yozuvni faqat kalit (`entity:id`) orqali, modul funksiyalari bilan o'zgartiradi:
// render paytida yozuv obyekti o'zgartirilmaydi (React Compiler qoidasi).

const EMPTY_SNAPSHOT: Snapshot = { status: 'idle', fieldErrors: {}, conflicts: [], isDirty: false };

function ensureEntry(o: AutosaveOptions<object>): string {
  const key = keyOf(o.entity, o.id);
  if (!entries.has(key)) createEntry(o.entity, o.id, o.version, o as unknown as EntryOptions);
  return key;
}

/** Eng oxirgi `save`/`refetch`/`validate`/`values` ishlatiladi. */
function syncOptions(key: string, o: AutosaveOptions<object>): void {
  const e = entries.get(key);
  if (!e) return;
  e.opts = o as unknown as EntryOptions;
  // Yozuv toza bo'lsa, keshdagi yangiroq `version` qabul qilinadi (ortiqcha 409 bo'lmasin).
  // Tahrir paytida qabul qilinmaydi: aks holda boshqa xodimning o'zgarishi jim ustiga yozilardi.
  if (!isEntryDirty(e) && o.version > e.version) e.version = o.version;
}

function mountHook(key: string): () => void {
  const e = entries.get(key);
  if (!e) return () => undefined;
  e.mounts += 1;
  mountedHooks += 1;
  if (mountedHooks === 1) attachWindowListeners();
  return () => {
    e.mounts -= 1;
    mountedHooks -= 1;
    if (mountedHooks === 0) detachWindowListeners();
    // Komponent yopildi: debounce kutayotgan o'zgarish yo'qolmasin — darhol yuboriladi.
    if (e.debounceTimer !== null) {
      clearDebounce(e);
      pump(e);
      notify(e);
    }
  };
}

function subscribeEntry(key: string, cb: () => void): () => void {
  const e = entries.get(key);
  if (!e) return () => undefined;
  e.listeners.add(cb);
  return () => {
    e.listeners.delete(cb);
  };
}

function withEntry(key: string, fn: (e: Entry) => void): void {
  const e = entries.get(key);
  if (e) fn(e);
}

export function useAutosave<T extends object>(o: AutosaveOptions<T>): AutosaveResult<T> {
  const key = ensureEntry(o);

  useEffect(() => syncOptions(key, o));
  useEffect(() => mountHook(key), [key]);

  const subscribe = useCallback((cb: () => void) => subscribeEntry(key, cb), [key]);
  const getSnapshot = useCallback(() => entries.get(key)?.snapshot ?? EMPTY_SNAPSHOT, [key]);
  const snap = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const setField = useCallback(
    <K extends keyof T>(field: K, value: T[K], opts?: { immediate?: boolean }) =>
      withEntry(key, (e) => setEntryField(e, String(field), value, opts?.immediate ?? false)),
    [key],
  );
  const resolveConflict = useCallback(
    (field: keyof T, choice: 'mine' | 'theirs') =>
      withEntry(key, (e) => resolveEntryConflict(e, String(field), choice)),
    [key],
  );
  const flush = useCallback(() => {
    const e = entries.get(key);
    return e ? flushEntry(e, false) : Promise.resolve();
  }, [key]);

  return useMemo(
    () => ({
      status: snap.status,
      setField,
      fieldErrors: snap.fieldErrors as Partial<Record<keyof T, string>>,
      conflicts: snap.conflicts as Array<AutosaveConflict<T>>,
      resolveConflict,
      flush,
      isDirty: snap.isDirty,
    }),
    [snap, setField, resolveConflict, flush],
  );
}

// --- Global yordamchilar -----------------------------------------------------------------------

/** Hamma navbatni darhol yuboradi: `pagehide`, yangi versiya, «Qayta urinish» (F.10, F.11.3, F.13.4). */
export function flushAllAutosaves(o?: { keepalive?: boolean }): Promise<void> {
  const keepalive = o?.keepalive ?? false;
  return Promise.all([...entries.values()].map((e) => flushEntry(e, keepalive))).then(
    () => undefined,
  );
}

export function hasUnsavedChanges(): boolean {
  for (const e of entries.values()) if (isEntryDirty(e)) return true;
  return false;
}

/** Navbatni to'liq tozalaydi (logout, F.4.5). Yo'ldagi so'rov javobi e'tiborsiz qoladi. */
export function clearAutosaveQueue(): void {
  for (const e of [...entries.values()]) {
    e.generation += 1;
    clearDebounce(e);
    clearRetry(e);
    e.pending = {};
    e.inflight = null;
    e.refetching = false;
    e.base = {};
    e.conflicts = [];
    e.fieldErrors = {};
    e.blocked = null;
    e.networkFailed = false;
    e.autoMerged = false;
    e.saved = false;
    e.keepalive = false;
    notify(e);
    if (e.mounts === 0) entries.delete(e.key);
  }
}

function collectPendingChanges(): PendingChange[] {
  const out: PendingChange[] = [];
  for (const e of entries.values()) {
    const fields: Fields = { ...(e.inflight ?? {}), ...e.pending };
    if (!isEmpty(fields)) out.push({ entity: e.entity, id: e.id, fields });
  }
  return out;
}

/**
 * Sessiya tugaganda (F.11.4). `force` (server sessiyani yopdi): saqlanmagan o'zgarishlar
 * `sessionStorage` ga faqat `{ entity, id, fields }` ko'rinishida yoziladi — token/parol yo'q;
 * qayta kirgach «Qo'llash | Bekor qilish» taklif qilinadi. `logout` (xodim o'zi chiqdi): yozilmaydi.
 * Ulanishi: app qatlamida `onSessionEnd(handleAutosaveSessionEnd)`.
 *
 * Xavfsizlik (T5): yozuvlar egasi (`pendingOwner`) bilan saqlanadi — shu tabda BOSHQA xodim kirsa,
 * avvalgisining maydon qiymatlari unga ko'rsatilmaydi va uning nomidan qo'llanmaydi
 * (`setAutosaveUser`). Xodim o'zi chiqsa (`logout`) qolgan yozuvlar ham o'chadi.
 */
export function handleAutosaveSessionEnd(kind: 'logout' | 'force'): void {
  if (kind === 'force') {
    const changes = collectPendingChanges();
    if (changes.length) {
      const fresh = new Set(changes.map((c) => keyOf(c.entity, c.id)));
      const kept = sessionStore
        .getPendingChanges()
        .filter((c) => !fresh.has(keyOf(c.entity, c.id)));
      sessionStore.setPendingChanges([...kept, ...changes]);
      if (lastUserId) sessionStore.setPendingOwner(lastUserId);
    }
  } else {
    sessionStore.clearPendingChanges();
  }
  clearAutosaveQueue();
}

/** Oxirgi kirgan xodim (sessiya tugagach ham eslab qolinadi — `force` yozuvi shu xodimniki). */
let lastUserId: string | null = null;

/**
 * App qatlami auth holati o'zgarganda chaqiradi (lib `auth` ni bilmaydi). Kirgan xodim yozuvlar
 * egasidan farq qilsa — yozuvlar o'chiriladi. `null` (sessiya tugadi) — oxirgi xodim eslab qolinadi.
 */
export function setAutosaveUser(userId: string | null): void {
  if (!userId) return;
  lastUserId = userId;
  const owner = sessionStore.getPendingOwner();
  if (owner && owner !== userId) sessionStore.clearPendingChanges();
}

/** Test muhiti (`resetAppState` har modulda chaqiradi). */
export function resetForTests(): void {
  lastUserId = null;
}

/** Qayta kirgandan keyin shu yozuv uchun kiritilmay qolgan o'zgarishlar (F.11.4), bo'lmasa `null`. */
export function getPendingChangesFor(entity: string, id: string): Record<string, unknown> | null {
  const found = sessionStore.getPendingChanges().find((c) => c.entity === entity && c.id === id);
  return found ? { ...found.fields } : null;
}

/** «Bekor qilish» yoki «Qo'llash» dan keyin yozuvni `sessionStorage` dan olib tashlaydi. */
export function discardPendingChanges(entity: string, id: string): void {
  const rest = sessionStore
    .getPendingChanges()
    .filter((c) => !(c.entity === entity && c.id === id));
  if (rest.length) sessionStore.setPendingChanges(rest);
  else sessionStore.clearPendingChanges();
}
