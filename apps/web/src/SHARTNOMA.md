# Imzolar va ulash shartnomasi (F0 imzolari + F1–F6 ulash tartibi)

F0 (2026-12-15) 6 agent tomonidan parallel yozilgan va birlashtirilgan; F1–F6 ulanishi uchun «F1–F6 dan keyingi ulash tartibi» bo'limiga qarang (fayl oxirida). Bu fayl endi **haqiqiy kod bilan solishtirilgan** ma'lumotnoma: kod bilan farq bo'lsa, kod to'g'ri. Pastda «(+)» belgisi dastlabki shartnomaga keyin qo'shilgan imzolarni bildiradi. Tafsilot va xatti-harakat: `tz/12-frontend.md` (F.x bandlari). Imzoni o'zgartirish kerak bo'lsa, asosiy sessiya bilan kelishiladi (F1+ da agentlar parallel ishlaydi).

## Qatlamlar (import yo'nalishi faqat pastdan yuqoriga)

```
lib, ui, i18n  ←  api, auth  ←  realtime  ←  app (layout, guards, router)  ←  features
```

Yuqori qatlam pastkisini import qiladi, teskarisi taqiqlangan. Pastki qatlamga yuqoridan narsa kerak bo'lsa — **ro'yxatdan o'tkazish (inversiya)**: `setSegmentProvider`, `onSessionEnd`, `setNavigate` (pastda).

Import yo'llari: `@/…` = `apps/web/src/…` (tsconfig `paths` + vite `resolve.alias`). Qatlamlarni ESLint `azauto/boundaries` majburlaydi; yagona istisno `src/lib/infinite.ts` → `@/api/*` (F.5.4).

## Fayl egaligi (F0 davri; F1+ da feature papkalari alohida, pastga qarang)

| Agent           | Fayllar                                                                                                                                                                                                                                                                                                                                                                    |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Poydevorchi** | `package.json`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `index.html`, `.env.example`, `scripts/`, `src/vite-env.d.ts`, `src/ui/**`, `src/i18n/**`, `src/test/**` (`renderWithProviders.tsx` dan tashqari), `src/lib/{storage,debounce,format,useOnline,useIsMobile,hotkeys,uuid}.ts`, `README.md` |
| **API**         | `src/api/{client,errors,networkActivity,version}.ts`, `src/auth/{authStore,refresh,session,broadcast,jwt}.ts` + testlari                                                                                                                                                                                                                                                   |
| **Query**       | `src/api/{queryClient,keys}.ts`, `src/lib/{infinite,useDebouncedValue,useSearchQuery}.ts`, `src/app/bootQueries.ts` + testlari                                                                                                                                                                                                                                             |
| **Realtime**    | `src/realtime/**` + testlari                                                                                                                                                                                                                                                                                                                                               |
| **Avtosaqlash** | `src/lib/{autosave,conflict}.ts`, `src/app/layout/{Banners,useBanners,GlobalFetchIndicator}.tsx                                                                                                                                                                                                                                                                            | ts` + testlari                                                                                                                                                                                                          |
| **Shell**       | `src/main.tsx`, `src/app/{providers,router,segmentStore,preferences}.tsx                                                                                                                                                                                                                                                                                                   | ts`, `src/app/guards/**`, `src/app/layout/{Shell,Sidebar,TopBar,UserMenu,AuthLayout}.tsx`, `src/app/pages/**`, `src/auth/{useAuth,usePermission}.ts`, `src/auth/Can.tsx`, `src/test/renderWithProviders.tsx` + testlari |

i18n kaliti kerak bo'lsa: o'z namespace faylingni yarat (`src/i18n/uz/<ns>.json` + `ru/<ns>.json`, kalitlar teng) — API: `errors` ga tegmaydi (Poydevorchi yozadi), kerakli kod yo'q bo'lsa yakuniy javobda ayt; Realtime: `realtime`; Avtosaqlash: `banners`, `autosave`; Shell: `nav`, `shell`, `auth` (login ogohlantirishlari). `common` — Poydevorchi (umumiy: `save`, `cancel`, `retry`, `close`, `loading`, `yes`, `no`). Yangi namespace `src/i18n/index.ts` dagi ro'yxatga o'zi tushishi uchun Poydevorchi `import.meta.glob('./{uz,ru}/*.json')` ishlatadi — fayl qo'shish kifoya.

## Poydevorchi beradi

```ts
// @/lib/storage
export const storage: {
  get<K extends LocalKey>(key: K): LocalValues[K] | null;
  set<K extends LocalKey>(key: K, value: LocalValues[K]): void;
  remove(key: LocalKey): void;
};
// LocalValues: { locale: 'uz'|'ru'; theme: 'dark'|'light'; sound: boolean; menuCollapsed: boolean;
//                segment: Segment; pushAskedAt: number }   (+ clearAppStorage(), THEMES)
export const sessionStore: {
  // sessionStorage (faqat F.11.4 uchun)
  getPendingChanges(): PendingChange[];
  setPendingChanges(v: PendingChange[]): void;
  clearPendingChanges(): void;
  // «Yangi buyurtma» qoralamasi (xodimga bog'langan; begona xodimda null + o'chadi)
  getOrderDraft(userId: string): unknown; setOrderDraft(userId: string, v: unknown): void; clearOrderDraft(): void;
};
export type PendingChange = { entity: string; id: string; fields: Record<string, unknown> };

// @/lib/debounce
export function debounce<A extends unknown[]>(
  fn: (...a: A) => void,
  ms: number,
): ((...a: A) => void) & { cancel(): void; flush(): void };
// @/lib/useOnline      export function useOnline(): boolean;
// @/lib/useIsMobile    export function useIsMobile(): boolean;           // ≤ 680px
// @/lib/uuid           export function uuid(): string;
// @/lib/hotkeys        export function useHotkey(combo: HotkeyCombo /* 'mod+k' | 'escape', markaziy HOTKEYS */, handler: () => void, opts?: { enabled?: boolean }): void;
//                      export function useEscStack(onClose: () => void, enabled?: boolean): void;   // eng ustki oyna yopiladi
// @/lib/format         export function formatDate(iso: string, opts: { locale: string; timeZone: string; style?: 'date'|'time'|'datetime' }): string;
//                      export function formatMoney(decimal: string, opts: { locale: string; currency?: string }): string;  // number ga aylantirmaydi
//                      export function formatNumber(n: number | string, locale: string): string;

// @/ui  (barrel)
// Button({ loading?, variant?: 'primary'|'secondary'|'danger'|'ghost', ...button }), Input, Textarea, Select({ options, placeholder? }), Checkbox({ label, appearance?: 'checkbox'|'switch' }),
// Field({ label, error?, hint?, required?, children }) (bola elementga id/aria-* ni o'zi beradi),
// Dialog({ open, onClose, title, children, footer?, dismissOnOverlay?, size?: 'sm'|'md'|'lg' }), Table, Tabs({ …, variant?: 'line'|'pills' }), Menu({ trigger, label, items }) (= Dropdown), Spinner({ label, size?, decorative? }), Badge, EmptyState, ErrorState({ message, requestId?, onRetry? }),
// Banner({ tone: 'info'|'warning'|'danger', role?: 'status'|'alert', onClose?, action?: { label, onClick }, children }), VisuallyHidden,
// Toaster (bir marta providers ichida), va:
// (+) toastStore, useToasts()
export const toast: {
  success(message: string): void;
  error(message: string): void;
  info(message: string): void; // message — TARJIMA QILINGAN matn
};

// @/i18n
export function initI18n(opts?: { lng?: 'uz' | 'ru' }): Promise<typeof i18next>;
export { i18n }; // i18next nusxasi (komponentdan tashqarida `i18n.t('errors:NETWORK')`)
export function setLocale(lng: 'uz' | 'ru'): Promise<void>; // storage ga ham yozadi
// Kalit shakli: `ns:kalit.yo'l`, masalan t('errors:AUTH_INVALID_CREDENTIALS'), t('common:save').

// @/test
export const server: SetupServer; // MSW; setup.ts da listen({ onUnhandledFrame: 'error' }) (msw 3; avvalgi onUnhandledRequest)
export { http, HttpResponse } from 'msw';
export const API = '/api/v1'; // handler yo'li: http.get(`${API}/auth/me`, …)
export const PUBLIC_API = '/api/public'; // (+)
export function makeUser(over?: Partial<AuthUser> & { permissions?: Permission[] }): AuthUser;
export function makeAccessToken(opts?: { expInSec?: number }): string; // soxta JWT, payload.exp bor
export function apiError(
  status: number,
  code: string,
  details?: unknown,
  headers?: Record<string, string>,
): Response; // A.5.3 shakli
export function createTestQueryClient(): QueryClient; // retry:false, gcTime: Infinity
export function createMockSocket(): MockSocket; // on/once/off/emit + serverEmit(event, payload), connect(), disconnect(reason?), simulateConnectError(code), (+) simulateReconnect(), respondTo(event, responder) (ack), listenerCount(event), io, auth, emitted: Array<[string, unknown]>
export function TestI18n(props: { children: ReactNode }): JSX.Element; // uz, sinxron
export function resetAppState(): void; // authStore.clear, segment, storage, taymerlar — afterEach da o'zi chaqiriladi.
//   Modullarni import.meta.glob bilan topadi: modul `resetForTests()` eksport qilsa har testdan keyin avtomatik chaqiriladi
//   (api/client, auth/{refresh,session,broadcast}, realtime/{socket,registry}, app/{preferences,segmentStore}, …). Yangi modulga holat qo'shsang — `resetForTests` eksport qil.
// (+) Qo'shimcha eksportlar:
//   fabrikalar: makeAdmin, makeStage, makeCustomField, makeSession, makeCompanySettings, apiErrorOf(code, details?, headers?)
//   handlerlar: createAuthHandlers, refreshUnauthorized, createSettingsHandlers, createPipelineHandlers, createCustomFieldsHandlers, defaultStages
//   brauzer muhiti: setOnline(bool), setViewportWidth(px), triggerIntersection(el, isIntersecting?), broadcastFromOtherTab(name, message)
//   msw: http, HttpResponse, delay; contracts.ts (vaqtincha javob sxemalari: meResponse, loginResponse, …; docs/frontend-sorovlar.md №1)
// Standart handlerlar (setup da ulangan): POST /auth/refresh (200), GET /auth/me, POST /auth/login, POST /auth/logout (204),
// GET /auth/sessions, GET /settings/public, GET /pipeline/stages, GET /custom-fields. Test `server.use(...)` bilan almashtiradi.
```

## API agenti beradi

```ts
// @/api/errors
export class ApiError extends Error {
  status: number;            // tarmoq xatosida 0
  code: string;              // 'NETWORK' | 'TIMEOUT' | serverdagi kod
  details?: unknown; requestId?: string; retryAfter?: number;   // soniya
}
export function isApiError(e: unknown): e is ApiError;
export function isTransientError(e: unknown): boolean;      // (+) NETWORK | TIMEOUT | status >= 500
export function validationErrorFromZod(error: ZodError): ApiError;   // (+) forma Zod xatosi → VALIDATION_ERROR shakli
export function errorMessage(e: unknown): string;        // i18n: errors:<KOD> (details interpolyatsiya), yo'q bo'lsa errors:UNKNOWN + requestId (F.4.7)
export function mapFieldErrors<T extends FieldValues>(e: unknown, setError: UseFormSetError<T>): boolean;  // VALIDATION_ERROR.details.fields (F.4.6)

// @/api/client
export type RequestOptions<T = unknown> = {
  query?: Record<string, unknown>; body?: unknown; signal?: AbortSignal;
  segment?: Segment;                 // sarlavhani bekor qiladi (F.9.5.6)
  schema?: ZodType<T>;               // dev/test: parse; prod: safeParse (F.4.6)
  keepalive?: boolean; idempotencyKey?: string;
  userAction?: boolean;              // faqat avtomatik POST uchun `false` (F.4.1 X-User-Action)
};
export const api: {
  get<T>(path: string, o?: RequestOptions<T>): Promise<T>;
  post<T>(path: string, o?: RequestOptions<T>): Promise<T>;
  patch<T>(path: string, o?: RequestOptions<T>): Promise<T>;
  put<T>(path: string, o?: RequestOptions<T>): Promise<T>;
  delete<T>(path: string, o?: RequestOptions<T>): Promise<T>;
  download(path: string, query?: Record<string, unknown>): Promise<Blob>;
  publicGet<T>(path: string, o?: RequestOptions<T>): Promise<T>;    // `/api/public/...`, tokensiz, refresh'siz (F.8.4)
  publicPost<T>(path: string, o?: RequestOptions<T>): Promise<T>;
};
export function setSegmentProvider(fn: () => Segment | undefined): void;   // Shell chaqiradi; undefined → X-Segment yuborilmaydi
export function setLocaleProvider(fn: () => string): void;                 // Accept-Language
// (+) resetForTests()

// @/api/networkActivity   (F.10.2; taymerlar faqat faol so'rov bo'lganda)
export type NetworkStage = 'idle' | 'slow1' | 'slow2' | 'timeout';        // 0,3 s / 4 s / 15 s
export function useNetworkStage(): NetworkStage;
export function useServerUnreachable(): boolean;      // oxirgi YOZUVCHI so'rov NETWORK/TIMEOUT/5xx bilan tugagan va hali muvaffaqiyatli so'rov bo'lmagan
export const networkActivity: { getStage(): NetworkStage; subscribe(cb: () => void): () => void; reset(): void };

// @/api/version   (F.13.4: X-App-Version, X-Min-Client-Version, 426 CLIENT_OUTDATED)
export type VersionState = 'none' | 'available' | 'required';
export function useVersionState(): VersionState;
export const versionStore: { get(): VersionState; dismiss(): void; subscribe(cb: () => void): () => void; reset(): void };
// (+) observeVersionHeaders(headers: Headers): void   // apiClient har javobda chaqiradi (X-App-Version, X-Min-Client-Version)
// (+) markClientOutdated(): void  // 426 → 'required';  markUpdateAvailable(): void  // → 'available'
// (+) clientVersion(), isValidVersion(v), compareVersions(a, b)
// 'required' bo'lsa api mutatsiyalarni yubormaydi: ApiError{ status: 426, code: 'CLIENT_OUTDATED' }

// @/auth/authStore   (zustand; token store ichida EMAS — modul o'zgaruvchisida)
export type AuthStatus = 'booting' | 'authenticated' | 'anonymous';
export type AuthUser = /* `/auth/me` javobi turi, @azauto/shared dan */;
export const useAuthStore: UseBoundStore<StoreApi<{ status: AuthStatus; user: AuthUser | null; permissions: ReadonlySet<Permission> }>>;
export function getAccessToken(): string | null;
export function setSession(s: { accessToken: string; user?: AuthUser }): void;   // user berilsa status → authenticated
export function setUser(user: AuthUser): void;
export function clearSession(): void;                                           // status → anonymous
// (+) @/auth/jwt: decodeJwtPayload(token), getJwtExp(token);  @/auth/broadcast: startAuthBroadcast, broadcastLogout, listenAuthBroadcast (boshqa tabdan logout)

// @/auth/refresh
export function refreshAccessToken(): Promise<string>;      // single-flight (F.4.3.4); xato: ApiError
export function ensureFreshToken(): Promise<void>;          // exp ga ≤ 60 s qolsa refresh (F.4.3.9)

// @/auth/session
export type SessionEndKind = 'logout' | 'force';
export function boot(): Promise<void>;                                            // F.4.4
export function login(input: { login: string; password: string }): Promise<void>; // normallashtirish + deviceType shu yerda (F.4.8)
export function logout(): Promise<void>;                                          // F.4.5
export function forceLogout(code?: string): void;                                 // 'AUTH_SESSION_REPLACED' | 'AUTH_SESSION_REVOKED' | boshqa
export function onSessionEnd(cb: (kind: SessionEndKind) => void): () => void;     // kesh/socket/navbat tozalash shu orqali
export function setNavigate(fn: (to: string, opts?: { replace?: boolean }) => void): void;   // Shell (router) beradi
export function detectDeviceType(): 'WEB' | 'MOBILE';                             // (+) F.4.8: PWA yoki mobil userAgent → MOBILE
export function changePassword(input: { currentPassword: string; newPassword: string; newPasswordConfirm: string }): Promise<void>; // yangi token xotiraga (F.4.10)
```

## Query agenti beradi

```ts
// @/api/queryClient
export function createQueryClient(): QueryClient; // F.5.1 standartlari + F.5.1.1 global ushlagich; onSessionEnd(() => client.clear()) ni o'zi ulaydi
export function getQueryClient(): QueryClient; // ilova bo'yicha bitta nusxa (lazy); testda setQueryClient
export function setQueryClient(c: QueryClient): void;
// meta: { silent?: boolean } — global toast yo'q

// @/api/keys
export const authKeys = { me: ['auth', 'me'] as const, sessions: ['auth', 'sessions'] as const };
export const settingsKeys = { all: ['settings'] as const, public: ['settings', 'public'] as const };
export const userKeys: { all; list(f); detail(id); sessions(id) };
export const pipelineKeys: { all(s: Segment); stages(s: Segment) };
export const customFieldKeys: { all }; // (+) UserListFilters, AuditListFilters turlari
export const auditKeys: { all; list(f) };
export function cleanParams<T extends object>(p: T): Partial<T>; // undefined maydonlarni olib tashlaydi (F.5.2)

// @/lib/infinite   (F.5.4)
export type Page<T> = { items: T[]; nextCursor: string | null };
export function useInfiniteList<T>(o: {
  queryKey: QueryKey;
  path: string;
  filters?: object;
  limit: number;
  schema?: ZodType<Page<T>>;
  enabled?: boolean;
  staleTime?: number;
  segment?: Segment;
}): UseInfiniteQueryResult<InfiniteData<Page<T>>, ApiError>;
export function useFlatItems<T extends { id: string }>(
  data: InfiniteData<Page<T>> | undefined,
): T[]; // takroriy id — birinchisi qoladi
export function useInfiniteScroll(o: {
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => unknown;
}): RefCallback<Element>;

// @/lib/useDebouncedValue   export function useDebouncedValue<T>(value: T, ms: number): T;
// @/lib/useSearchQuery      export function useSearchTerm(raw: string): { term: string; enabled: boolean };  // trim, ≥ 2 belgi, 250 ms (F.5.3)

// @/app/bootQueries   (F.4.4.3; staleTime 5 daqiqa)
export function useMeQuery(): UseQueryResult<AuthUser, ApiError>;
export function usePublicSettingsQuery(): UseQueryResult<PublicSettings, ApiError>;
export function usePipelineStagesQuery(segment: Segment): UseQueryResult<PipelineStage[], ApiError>;
export function useCustomFieldsQuery(): UseQueryResult<CustomField[], ApiError>; // `?all=true`: ikkala segment, key segmentdan mustaqil
// Turlar (PublicSettings, PipelineStage, CustomField) shu faylda; shared'da javob sxemalari yo'q (docs/frontend-sorovlar.md №1).
```

## Realtime agenti beradi

```ts
// @/realtime/socket   (F.6.1)
export type SocketStatus = 'connected' | 'connecting' | 'disconnected';
export function connectSocket(): void; // faqat authenticated bo'lganda; token handshake funksiyasi bilan
export function disconnectSocket(): void; // onSessionEnd ga o'zi ulanadi
export function getSocket(): AppSocket | null;
export function useSocketStatus(): SocketStatus;
export function useSocketLongDisconnected(): boolean; // > 10 s uzilgan (F.10)
export function emitSegment(segment: Segment): void; // socket.emit('segment.set', { segment }, ack: SegmentSetAck)
// (+) handshake: auth = { token, segment? } (SocketAuthPayload); LONG_DISCONNECT_MS = 10 s; AppSocket, SocketFactoryOptions turlari
export function setSocketFactory(f: ((opts: SocketFactoryOptions) => AppSocket) | null): void; // test: createMockSocket

// @/realtime/events    (+) SegmentSetAck = { ok: true; segment } | { ok: false; error: { code } }; SERVER_EVENT_NAMES; ClientEvents; ListenEvents/EmitEvents; hodisa nomlari S.4.2 bo'yicha (docs/frontend-sorovlar.md №6) va payload turlari (S.4.2, F.6.2): export type ServerEvents = { 'session.revoked': { reason: string }; 'settings.updated': { keys: string[] }; 'deal.stage_changed': …; … }
// @/realtime/registry
export type RealtimeContext = {
  queryClient: QueryClient;
  invalidate(key: QueryKey): void; /* coalesce 300 ms, F.6.2.1 */
};
export function registerRealtimeHandlers(h: {
  [E in keyof ServerEvents]?: (payload: ServerEvents[E], ctx: RealtimeContext) => void;
}): () => void;
export function invalidateCoalesced(key: QueryKey): void; // oyna birinchi hodisadan boshlanadi, COALESCE_MS = 300
// (+) RealtimeHandlers turi; attachRegistry/detachRegistry (socket moduli ishlatadi); flushCoalesced, cancelCoalesced, resetForTests
// @/realtime/handlers/core — 'session.revoked' → forceLogout (reason xaritasi F.4.5), 'settings.updated' → F.6.2 jadvali. Qayta ulanishda faol query'lar bekor (F.6.1).
// @/realtime/sounds — SOUND_BY_EVENT ('form.submitted' → form, 'deal.created' → message), isSoundEnabled() (storage 'sound' === true; standart o'chiq),
//   playSound(kind) (F0: no-op), registerSoundHandlers(): () => void. core.ts ichida registerCoreHandlers() ularni ulaydi.
// (+) handlers/core: revokeReasonToCode(reason), settingsKeysToInvalidate(keys), registerCoreHandlers()
```

## Avtosaqlash agenti beradi

```ts
// @/lib/autosave   (F.11)
export type AutosaveStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'conflict';
export type AutosaveOptions<T extends object> = {
  entity: string;
  id: string; // navbat kaliti
  version: number; // boshlang'ich; har muvaffaqiyatdan keyin o'zi yangilanadi
  save(
    patch: Partial<T>,
    version: number,
    o: { keepalive?: boolean },
  ): Promise<{ version: number }>;
  refetch(): Promise<{ version: number; values: T }>; // 409 da (F.11.5)
  validate?(patch: Partial<T>): Partial<Record<keyof T, string>> | null; // xato bo'lsa yuborilmaydi
  debounceMs?: number; // standart 400
};
export function useAutosave<T extends object>(
  o: AutosaveOptions<T>,
): {
  status: AutosaveStatus;
  setField: <K extends keyof T>(key: K, value: T[K], opts?: { immediate?: boolean }) => void; // select/checkbox: immediate (xossa-funksiya: destrukturlash xavfsiz)
  fieldErrors: Partial<Record<keyof T, string>>;
  conflicts: Array<{ field: keyof T; mine: unknown; theirs: unknown }>; // bo'sh emas → status 'conflict'
  resolveConflict: (field: keyof T, choice: 'mine' | 'theirs') => void;
  flush: () => Promise<void>;
  isDirty: boolean;
};
export function flushAllAutosaves(o?: { keepalive?: boolean }): Promise<void>; // pagehide / yangi versiya oldidan
export function hasUnsavedChanges(): boolean;
// (+) AutosaveOptions.values?: T — joriy server qiymatlari; maydon tahrirlana boshlanganda «asos» bo'lib 409 da uch tomonlama solishtiriladi (F.11.5.4); berilmasa server qiymati farq qilgan har maydon ziddiyat.
// (+) AutosaveResult<T>, AutosaveConflict<T> turlari; AUTOSAVE_DEBOUNCE_MS = 400, AUTOSAVE_RETRY_MS = 5000
export function clearAutosaveQueue(): void; // navbatni tozalaydi
// (+) handleAutosaveSessionEnd(kind: 'logout' | 'force'): void   // 'force' da pending → sessionStore (token/parolsiz, F.11.4), keyin clearAutosaveQueue. Ulanishi: onSessionEnd(handleAutosaveSessionEnd) (app qatlamida)
// (+) getPendingChangesFor(entity, id): Record<string, unknown> | null   // qayta kirgach «Qo'llash | Bekor qilish» uchun
// (+) discardPendingChanges(entity, id): void                             // qo'llangach yoki bekor qilingach sessionStorage'dan olib tashlaydi
// @/lib/conflict   (+) FieldConflict<T>, isSameValue(a, b);  export function diffConflicts<T extends object>(dirty: Partial<T>, base: T, server: T): Array<{ field: keyof T; mine: unknown; theirs: unknown }>;

// @/app/layout/Banners   export function Banners(): JSX.Element;       // F.10 jadvali, ustuvorlik bilan
// @/app/layout/useBanners export function useBanners(): BannerItem[];   // holat (ko'rinishdan alohida), F.10 ustuvorligi tartibida
//   (+) BannerKind = 'updateRequired'|'offline'|'serverUnreachable'|'timeout'|'slow'|'updateAvailable'
//   (+) BannerItem = { kind; tone; role; message /* i18n kaliti banners:… */; placement: 'top'|'bottom'; action?: { label /* kalit */; onClick }; onClose? }
//   (+) useSlowProgress(): boolean (slow1|slow2);  reloadPage(), setReloadPage(fn | null) — testda window.location.reload o'rniga
//   Sessiya ulanishi (`onSessionEnd(handleAutosaveSessionEnd)`) hozir useBanners va providers.tsx da ikki joyda: zararsiz (idempotent).
// @/app/layout/GlobalFetchIndicator  export function GlobalFetchIndicator(): JSX.Element | null;   // F.5.6
```

## Shell agenti beradi

```ts
// @/app/segmentStore   (F.9)
export function useSegment(): Segment; // admin: tanlangan; boshqalar: user.segment
export function useSegmentSwitch(): {
  canSwitch: boolean;
  segment: Segment;
  setSegment(s: Segment): void;
}; // setSegment → emitSegment
export function getCurrentSegment(): Segment | undefined; // setSegmentProvider ga beriladi: `segment.switch` bo'lmasa undefined
// @/app/preferences    useTheme(), useLocale(), useSound(), useMenuCollapsed() — storage orqali; (+) initPreferences(), isSoundEnabled(), resetPreferences()
// (+) @/app/segmentStore  resetSegmentStore(selected?)
// @/auth/usePermission export function usePermission(p: Permission): boolean; export function usePermissions(ps: readonly Permission[]): boolean;  // AND;  (+) hasPermissionNow(p) — komponentdan tashqarida
// @/auth/Can           export function Can(props: { permission: Permission | Permission[]; fallback?: 'hide' | 'disable'; children: ReactNode }): JSX.Element | null;
// @/auth/useAuth       export function useAuth(): { status: AuthStatus; user: AuthUser | null; logout(): Promise<void> };
// @/app/router
export type RouteHandle = {
  title?: string; // i18n kaliti (`nav:deals`)
  permission?: Permission | Permission[]; // AND
  anyOf?: Permission[]; // OR (permission bilan birga bo'lsa ikkalasi ham)
  segments?: Segment[];
  nav?: {
    group: 'main' | 'sales' | 'manage';
    order: number;
    icon?: string;
    personal?: boolean; // (+) admin bo'lmaganlar uchun «Shaxsiy» guruhi
    badge?: () => number | null;
  }; // (+) sanoq belgisi hook'i
  desktopOnly?: boolean;
  listPath?: string; // (+) segment almashganda `:id` sahifa shu ro'yxatga qaytariladi (F.9.5.3)
  preload?: () => Promise<unknown>; // (+) chunk'ni oldindan yuklash; page() o'zi qo'yadi
};
export const HOME_PATH = '/deals'; // (+) bosh sahifa (F.16.11)
export function page(
  load: () => Promise<{ default: ComponentType }>,
  handle?: RouteHandle,
): Pick<RouteObject, 'lazy' | 'handle' | 'errorElement'>; // (+) lazy sahifa: `{ path, ...page(() => import(...), handle) }`; handle statik, `preload` ni o'zi qo'yadi
export const routes: RouteObject[];
export function createAppRouter(): AppRouter;
export function getAppRouter(): AppRouter; // (+) getAppRouter — bitta nusxa
export type NavItem = { path: string; handle: RouteHandle };
export function getNavItems(): NavItem[]; // filtrsiz, nav.order bo'yicha
export function filterNavItems(items: readonly NavItem[], ctx: AccessContext): NavItem[]; // (+) guard'lar bilan bir xil checkAccess
export function useNavItems(): NavItem[]; // (+) joriy xodimga ko'rinadiganlar (ruxsat, segment, telefonda desktopOnly)
// (+) @/app/guards/access: AccessContext, AccessResult ('ok'|'forbidden'|'segment'|'desktopOnly'), hasRoutePermission, checkAccess, checkAccessAll
// (+) @/app/guards: RequireAuth, RequireAnonymous, RouteGuards, RequirePermission, RequireSegment, RequireDesktop, SegmentListRedirect, StatusLayout
// @/app/providers      export function AppProviders(props: { children?: ReactNode }): JSX.Element;   // (+) AppRouterGate, SessionEffects ham eksport
// @/test/renderWithProviders   (diqqat: `@/test` barrel'ida YO'Q — alohida import)
export function renderWithProviders(ui: ReactElement, o?: RenderOptions): RenderWithProvidersResult;
//   RenderOptions = { route?: string; user?: AuthUser | null; permissions?: Permission[]; segment?: Segment; socket?: MockSocket; queryClient?: QueryClient;
//                     path?: string /* (+) ui turadigan marshrut naqshi, masalan '/clients/:id' (useParams uchun); standart '*' */ }
//   RenderWithProvidersResult = RenderResult & { queryClient; socket; user: UserEvent; router /* (+) memory router: router.state.location.pathname */ }
export function renderRoutes(
  routeTree: RouteObject[],
  o?: RenderOptions,
): RenderWithProvidersResult; // (+) o'zingizning marshrutlar daraxti (Shell + handle) bilan
export function renderApp(o?: RenderOptions): RenderWithProvidersResult; // (+) butun ilova marshrutlari; booting darvozasisiz
```

## Boshqa agentning moduli hali tayyor bo'lmasa

Imzo shu yerda — kodni shunga qarab yoz. `typecheck`/`test` ishga tushmasa (asbob-uskuna yoki qo'shni modul hali yo'q): `ls apps/web/node_modules apps/web/tsconfig.json` va kerakli fayl paydo bo'lguncha o'z kodingni yozishda davom et, keyin qayta ishlat. Qo'shni modul yo'qligi sabab o'z testingni ishlata olmasang, testda uni `vi.mock('@/…')` bilan shartnoma imzosi bo'yicha almashtir — birlik testlari shunday yoziladi, integratsiyani asosiy sessiya oxirida tekshiradi.

## F1–F6 dan keyingi ulash tartibi (haqiqiy kod bo'yicha)

Feature'lar bir-birini va `app/` ni statik import qilmaydi (F.3.1). Hamma ulash `src/app/` da, feature kodi faqat lazy `import()` bilan. Kod bilan farq bo'lsa, kod to'g'ri.

### Marshrutlar

- `src/app/routePage.tsx`: `page(load, handle?)`, `RouteHandle`, `NavGroup`. `router.tsx` ularni qayta eksport qiladi, feature `routes.tsx` lari shu yerdan oladi (aylanma import yo'q). `RouteHandle` ga qo'shilgan: `nav.badgeKey` (menyu sanog'i kaliti), `listPath`, `preload`, `namespaces` (sarlavhanikidan tashqari qo'shimcha i18n namespace'lar: chunk bilan parallel yuklanadi, birinchi kadrda xom kalit ko'rinmasin). `page()` chunk yuklanmasa `lazy` ni rad etmaydi (router daraxtni ildizgacha kesib Shell'ni ham yo'qotardi), `ChunkLoadError` ni sahifa komponentidan otadi, `errorElement` Shell ichida chizadi. `page()` sarlavha namespace'ini (`users:title` → `users`) chunk bilan birga yuklaydi.
- `src/app/router.tsx`: `featureRoutes` (Shell ichidagi sahifalar) va `settingsChildren` (`/settings` layouti ichidagi bo'limlar, NISBIY yo'l: `'users'`). Qatorlar feature `routes.tsx` dan qo'lda ko'chiriladi. `SETTINGS_ANY_OF` — «Sozlamalar» punkti uchun ruxsatlar birlashmasi. `/login` (AuthLayout) va `f/:slug` (Shell'siz) alohida qatorlar.
- `src/app/routes.consistency.test.ts` router qatorlarini feature `routes.tsx` bilan va `SETTINGS_SECTIONS` ni `settingsChildren` ruxsatlari bilan solishtiradi: farq bo'lsa yiqiladi.
- Sahifa o'z sarlavhasini chizmaydi: sarlavha faqat TopBar'da (`handle.title` → yagona `h1`), ichki bo'limlar `h2`.

### Sozlamalar bo'limi

`features/settings/sections.ts` dagi `SETTINGS_SECTIONS` (`path`, `titleKey`, `descriptionKey`, `permission`, `group`, `desktopOnly?`) — ro'yxat, qidiruv va ichki navigatsiya shu jadvaldan. Boshqa feature'larning bo'limlari ham shu yerga qator bo'lib yoziladi (o'z `settingsSections.ts` ida: `pipeline`, `leadSources`, `customFields`, `conversations`). Marshruti `settingsChildren` ga.

### Realtime

- `src/app/realtimeFeatures.ts`: `FEATURE_REALTIME: readonly FeatureRealtimeLoader[]` — bitta qator: `() => import('@/features/<nom>/realtime').then((m) => m.register<Nom>Realtime())`. Funksiya `registerRealtimeHandlers({...})` ning o'chirish funksiyasini qaytaradi. `useFeatureRealtime(loaders?)` kirgan sessiyada ishga tushiradi, chiqishda o'chiradi (`providers.tsx`). Hozirgi ro'yxat: `settings`, `deals/unsorted`, `deals`, `clients`, `clients/card`, `conversations`, `conversations/chat`, `tasks`, `notifications`, `leadSources`.
- Core handlerlar (`session.revoked`, `settings.updated` → ommaviy sozlamalar) `realtime/handlers/core.ts` da, socket bilan birga.

### Feature'lararo ulanish

`src/app/featureWiring.tsx`: `FEATURE_WIRING` (turi shu `FeatureRealtimeLoader`; `providers.tsx` → `useFeatureRealtime(FEATURE_WIRING)`). Qator: kerakli modullarni lazy yuklaydi, namespace'ni `ns([...])` bilan oldindan yuklaydi, slotga komponent ulaydi va o'chirish funksiyasini qaytaradi.

| Slot / registr (egasi, fayl)                                      | Imzo                                                                                                      | Kim to'ldiradi (`FEATURE_WIRING`)                                                                                                                 |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| Doska kartochkasi `PrimaryTask` (`deals/board/slots.ts`)          | `registerBoardSlots({ PrimaryTask })`                                                                     | `tasks` `DealMainTask`                                                                                                                            |
| Vazifa kartochkasi amali (`tasks/slots.ts`)                       | `registerTaskCardAction((task) => ReactNode)`                                                             | `deals/actions/DealByIdActions` `MarkLostButton` (`MARK_LOST`)                                                                                    |
| Mijoz kartasi slotlari (`clients/card/slotRegistry.ts`)           | `registerClientCardSlot(name, Component)`; `name`: `presence`, `chat`, `tasks`, `orders`, `headerActions` | `presence` (conversations `PresenceBadge`), `chat` (`ChatView embedded`), `tasks` (`ClientTasksPanel`); `orders`, `headerActions` bo'sh (4-modul) |
| Chat sarlavhasi murojaat amallari (`conversations/chat/slots.ts`) | `registerChatDealActions(Component)`                                                                      | `deals` `DealQuickActions`                                                                                                                        |
| Mijozlar ro'yxati ommaviy amali (`clients/list/bulkActions.ts`)   | `registerClientsBulkAction({ key, permission, Component })`                                               | `tasks` `BulkTaskButton` (`tasks.bulk`)                                                                                                           |
| TopBar slotlari (`app/layout/TopBar.tsx`, `TopBar.slots`)         | `order`, `attendance`, `systemStatus`, `notifications`                                                    | `notifications` lazy komponent `app/layout/featureSlots.tsx` da; qolgan uchtasi bo'sh                                                             |

Slot registri moduli `resetForTests()` eksport qiladi.

### Menyu sanoqlari

Marshrut `handle.nav.badgeKey` (masalan `tasksOverdue`, `conversationsUnread`, `unsortedCount`) → `useNavBadge(key)` (`app/navBadges.ts`). Store ko'p manbali: `setNavBadges(counts, source = 'badges')` — har manba o'z kalitlarini yozadi, boshqa manbaniki o'chmaydi; bo'sh obyekt manbani olib tashlaydi. Manbalar `app/layout/featureSlots.tsx` da (Shell ichida): `NavBadgesSync` (`notifications` `useBadges()` → `GET /badges`) va «Yangi kelganlar» soni (`unsortedCount`, `GET /deals/board` dan, vaqtincha; backend `/badges` kaliti kelguncha, docs/frontend-sorovlar.md №44). Sidebar feature kodini import qilmaydi. 0 yoki yo'q kalit — belgi chizilmaydi.

### `@/pwa` va `publicClient`

- `@/pwa` (qatlam `realtime` bilan teng, `app` ni import qilmaydi): `initPwa({ setReloadPage, navigate, registerSw? })` — `main.tsx` da bir marta, React'dan oldin; eksportlar: `useInstallPrompt`, `enablePush`, `isPushActive`, `requestNotificationPermission`, `shouldAskPush`, `deferPushAsk`, `subscribePush`, `unsubscribePush`, `canShowDesktopNotification`, `isPageHidden`, `showDesktopNotification`, `reloadWithUpdate`, `isPushEnabled`, `isStandalone`, `notificationPermission`, `pushSupported`, komponentlar `InstallSection`, `SystemMenuSection`, `PushPrompt`. Service worker `src/pwa/sw.ts` (qo'lda, workbox yo'q).
- `@/api/publicClient`: `publicGet`, `publicPost` (`/api/public`, tokensiz, refresh'siz). `api.publicGet/publicPost` shuning o'zi. Ochiq forma (`features/publicForm`) Shell, auth, socket, router, TanStack Query va zod'ni yuklamasligi uchun faqat shuni ishlatadi; kirish nuqtasi `form.html` + `src/publicFormMain.tsx`.

### Testlar (`@/test` ga qo'shilganlar)

`createBadgesHandlers(counts?)` (standart `GET /badges` handleri ulangan, hammasi 0), `createAuthHandlers`, `createSettingsHandlers`, `createPipelineHandlers`, `createCustomFieldsHandlers`, `makeAdmin`, `makeStage`, `makeCustomField`, `makeSession`, `makeCompanySettings`, `apiErrorOf`, `setViewportWidth`, `triggerIntersection`, `broadcastFromOtherTab`, `setOnline`. Feature'ning o'z yordamchilari `features/<nom>/testing/`, `test-utils.ts` yoki `testUtils.ts` da; faqat shu fayllar `@/test` ni import qila oladi (lint, `eslint/boundaries.js`). `renderWithProviders`/`renderRoutes`/`renderApp` alohida: `@/test/renderWithProviders`.

## Dizayn qatlami va yangi yordamchilar (2026-12-16, maket dizayni)

**Tokenlar (`src/ui/tokens.css`).** Rang, o'lcham, shrift faqat shu yerda; feature CSS'larida hex rang yo'q, faqat token nomlari (`var(--color-…)`, `--space-*`, `--radius-*`, `--font-size-*`). Qiymatlar maketdan, token NOMLARI saqlangan. Yangi token qo'shish mumkin, mavjudini qayta nomlash mumkin emas.

- Brend rangi bitta: `--color-accent` (hover, och fon, matn tuslari undan `color-mix()` bilan: `--color-accent-hover/-soft/-text`; `--color-primary`, `--color-info` shunga bog'langan). Boshqa mijozga moslash: shu token (kontrastni tekshiring: oq matn ustida ≥ 4.5:1). Kompaniya nomi va logotipi sozlamadan, kirishdan oldin `VITE_APP_NAME`.
- **Nom tuzog'i:** maketdagi `--accent` kodda `--color-accent` EMAS, `--color-attention` (qizil, diqqat rangi). Maketdan CSS ko'chirganda nomni almashtirib bo'lmaydi, ma'nosiga qarang.
- `--color-border-control` — maydon/tugma chegarasi (kontrast AA uchun maketdan chetga chiqilgan).
- Standart tema qorong'i (`app/preferences.ts`, F.12.2); maket yorug'.

**`@/ui`.**

- `ui/icons.tsx`: `Icon({ name, className? })`, `IconName`; inline SVG (`currentColor`, 18 px, `aria-hidden`). Belgi/emoji o'rniga shu; feature'ning o'z ikonkalari hozircha o'z `icons.tsx` ida (umumiylashtirilmagan).
- `Checkbox appearance="switch"`: ko'rinish almashadi, element hamon `<input type="checkbox">` (rol, klaviatura, testlar o'zgarmaydi).
- Sahifa bloklari (`@/ui`): `PageTabs({ items: [{ to, label, icon?, count?, countTone?, end? }], label })` (maket `.tabs-sahifa`, `NavLink`), `Drawer` (= `Dialog placement="right"`, 480 px), `Dialog headerExtra`, `Section({ icon, title, titleId, hint, actions, footer, flush })` (`.bolim`), `StatCard({ icon, label, value, unit, footer, tone })` (`.stat`), `Chip({ pressed, count })` + `.ui-chips` (`.chip`), `Badge tone: 'primary' | 'attention'`, `dot`.
- `RouteHandle.nav.label?` — menyu matni (i18n kaliti, `nav:*`) sarlavhadan farq qilsa; `NAV_PARENTS` (`app/router.tsx`) — menyuda yo'q tab-sahifa (`/products`, `/payroll`, `/control`) uchun faol ota punkt, h1 = ota sarlavhasi, yo'l «guruh › ota › sahifa». `HOME_PATH` = `/dashboard`. Logotip: `company.logoUrl` → `VITE_APP_LOGO` → bosh harf (`app/brand.ts`).
- `Dialog size?: 'sm' | 'md' | 'lg'` (standart `md` 600 px), `width?: number` (px, ustun), `description?: ReactNode` (sarlavha ostida, `aria-describedby`); fokus tuzog'i ichida.
- `Tabs variant?: 'line' | 'pills' | 'segment'` (standart `line`; `pills` = maket `.tabs-pill`, `segment` = maket `.segment`); `framed` — pill tablar oq panel ichida (maket `.mj-turlar .tabs`).
- `Button variant` + `'soft' | 'danger-soft'` (tugmaning har qanday to'g'ridan-to'g'ri `svg` bolasi maket o'lchamida: 16 / sm 14 / icon-only 18 / icon-only sm 16); `Badge variant?: 'outline'`, `tone: 'attention'` (maket `.badge-accent`); `TabItem.badgeTone?: 'attention'` (maket `.tab-son.accent`, tanlangan tabda oddiy tanlangan tus); `PageHeader({ icon?, title, description?, actions? })` (maket `.sahifa-bosh`); `MenuItem` + `icon?`, `tone?: 'danger'`, `separatorBefore?`, `group?`.
- Tokenlar (+): `--color-attention-hover/-soft/-text`, `--color-warning-solid`, `--color-side-focus`. Standart tema — YORUG' (`:root` = light).
- Toast bir vaqtda 3 ta, bir xil matn takrorlanmaydi.

**`@/lib` va `@/app`.**

- `lib/safeUrl.ts`: `safeImageUrl(url: unknown): string | null` — `<img src>` ga beriladigan tashqi URL (avatar, logotip). `http(s)`, `blob:`, `data:image/…`, `/yo'l` ruxsat; `javascript:` va boshqaruv belgilari `null`. Bog'liqliksiz (ochiq forma bundle'ida ham).
- `lib/internalPath.ts`: `isInternalPath(v: unknown): v is string` — ochiq yo'naltirishga qarshi (bildirishnoma `data.url`, SW `NAVIGATE`): faqat `/` bilan boshlanadigan, `//` va `\` siz yo'l.
- `lib/useUnsavedChangesGuard.ts`: `useUnsavedChangesGuard(when: boolean, message: string)` — saqlanmagan o'zgarish bilan chiqishda `useBlocker` + `window.confirm`, tabni yopishda `beforeunload`. Sozlamalar formalarida (avtosaqlash yo'q).
- `lib/infinite.ts` `NEXT_PAGE_ONCE = { cancelRefetch: false }`: `fetchNextPage(NEXT_PAGE_ONCE)` — ketayotgan so'rov bekor qilinib qayta yuborilmaydi (avto-yuklash va «Yana yuklash» bir vaqtda `ERR_ABORTED` bermasin).
- `app/chunkLoadError.ts`: `class ChunkLoadError extends Error` — sahifa chunk'i yuklanmadi (aloqa yoki yangi versiya); `RouteErrorBoundary` buni «sahifani qayta yuklash» sifatida ko'rsatadi.
- `RouteHandle.namespaces?: string[]` — yuqorida «Marshrutlar» da.
- `lazySlot(load, fallback)` (`app/featureWiring.tsx`): slotga ulanadigan komponentni lazy yuklaydi, o'z `Suspense` chegarasi bor (sahifa spinneriga chiqmaydi), `fallback` — skelet (joylashuv sakramasin). `FEATURE_WIRING` dagi slotlar shu bilan ulanadi.
- `navBadges` ko'p manbali: «Menyu sanoqlari» bo'limida.

**Byudjet (`pnpm --filter @azauto/web size`, `scripts/bundle-size.mjs`).** Faqat JS emas, CSS ham: kirish HTML'i yuklaydigan boshlang'ich JS (ilova ≤ 200 KB, ochiq forma ≤ 100 KB gzip) va boshlang'ich CSS (ilova ≤ 12 KB, ochiq forma ≤ 8 KB); har lazy (marshrut) CSS ≤ 4 KB. Oshsa ro'yxat chiqadi va exit 1. `--verbose` — har chunk, `--dist=<papka>` — boshqa yig'ilma.

## Harakat va yuklanish holatlari (silliqlik, 2026-12-16)
- **Sahifa birinchi yuklanishi:** `isPending` → mazmunga mos skelet (`SkeletonTable`/`SkeletonList`/`SkeletonCards`/`SkeletonPage` yoki `SkeletonGroup` + `Skeleton`), balandligi haqiqiy mazmunga teng (CLS≈0). Markaziy `Spinner` faqat tugma ichida. Skelet 120 ms kechikib chiqadi.
- **Mazmun kelganda:** `<Reveal>` (opacity + 8 px, 200 ms, faqat mount'da); qisqa ro'yxatda `<Reveal as="ul" stagger>` (10 tagacha). Virtual ro'yxatga stagger qo'yilmaydi.
- **Filtr/tab/sahifa almashganda:** ro'yxat query'sida `placeholderData: keepPreviousData` + `<Refreshing busy={q.isPlaceholderData}>`. `isFetching` bo'yicha spinner/xiralashtirish YO'Q (jonli yangilanish, oynaga qaytish). Detal (`:id`) query'ga `keepPreviousData` qo'yilmaydi.
- **Oyna/menyu/toast:** `<Dialog open={x}>` doim chizilsin (`{x && <Dialog/>}` emas) — chiqish animatsiyasi `usePresence` bilan; o'z panelingiz uchun `usePresence(open)` → `data-state="closed"` + `inert`. Testda va reduced-motion'da chiqish darhol.
- **Tokenlar:** `--duration-fast|--duration|--duration-slow|--duration-enter` (oyna, varaq, drawer, indikator) `|--duration-exit` (yopilish, `EXIT_MS`), `--ease` (= `--ease-out`, kirish), `--ease-spring` (varaq/drawer/indikator), `--ease-exit` (chiqish), `--stagger-step`. Faqat `opacity`/`transform`; `prefers-reduced-motion` — base.css'dagi bitta umumiy qoida.
- **B6 effektlar (ui/ o'zi qiladi, feature'dan hech narsa kerak emas):** `Tabs`/`PageTabs` chizig'i va `Segmented` «thumb»i — bitta indikator, tanlov tomon suriladi (`ui/useIndicator`); telefonda aylanadigan tab qatori chetida so'nish; tugma bosilganda `scale(0.97)`, fokusda glow (`--focus-glow`); oyna fonida yengil blur; telefonda varaq/drawer «prujina» bilan; toast stek bo'lib suriladi; qorong'ida sirtlarda 1 px ichki yorug'lik (`--surface-hl`).
- **Bosiladigan karta:** `<Card interactive>` — hover'da 1 px ko'tariladi, soya chuqurlashadi. Havola ichidagi `StatCard` (`<Link><StatCard/></Link>`) ham shunday.
- **KPI raqami:** `<CountUp value={n} format={fmt} />` — birinchi ko'rinishda 0 dan ~600 ms sanaydi; test va reduced-motion'da darhol yakuniy qiymat.
- **Marshrut:** Shell o'tishda eski sahifani qoldiradi + tepada chiziq; yangi sahifa fade bilan kiradi; menyu bandlari hover/focus/touch va bo'sh vaqtda oldindan yuklanadi (`app/layout/navPreload.ts`, ixtiyoriy `handle.prefetch(qc)`).
- **CSS:** `ui/base.css` — ochiq forma ham yuklaydigan asos; `ui/widgets.css` — faqat ilova (Dialog, Menu, Table, Badge, Toast, Skeleton, sahifa bloklari, harakat); `ui/layout.css` (lazy) — `PageTabs`, `Tabs`, `Section`, `StatCard`, `Card interactive`.

## Feature qo'shish tartibi (F7 va keyingilar)

1. **Papka:** `src/features/<nom>/` — `routes.tsx`, `keys.ts`, `api.ts`/`queries.ts`, `types.ts`, `pages/`, kerak bo'lsa `realtime.ts`, `index.ts`, `testing/`. Boshqa feature'ni import qilmaydi. Javob sxemalari shared'da yo'q bo'lsa `types.ts` da vaqtincha (docs/frontend-sorovlar.md №1).
2. **Marshrut:** `routes.tsx` da `page(() => import(...), handle)` qatorlari; shu qatorlarni `src/app/router.tsx` dagi `featureRoutes` ga (sozlama bo'limi bo'lsa `settingsChildren` ga, nisbiy yo'l) ko'chirish. `handle`: `title`, `permission`/`anyOf`, `segments`, `nav` (`group`, `order`, `icon`, kerak bo'lsa `badgeKey`), `listPath`. Menyu shu jadvaldan chiqadi.
3. **Sozlama bo'limi:** `features/settings/sections.ts` ga qator (`SETTINGS_SECTIONS`); ruxsati marshrut bilan bir xil bo'lsin. Yangi ruxsat turi bo'lsa `SETTINGS_ANY_OF` ni yangilash.
4. **Tekshiruv:** `routes.consistency.test.ts` ni ishga tushirish (farqni ushlaydi).
5. **i18n:** `src/i18n/uz/<nom>.json` + `ru/<nom>.json` (kalitlar teng, `pnpm i18n:check`); fayl qo'shish kifoya (`import.meta.glob`). Slot ichida ishlatilsa, `featureWiring.tsx` da `ns(['<nom>'])` bilan oldindan yuklanadi.
6. **Realtime:** `realtime.ts` da `export function register<Nom>Realtime(): () => void` (ichida `registerRealtimeHandlers`, kesh `ctx.invalidate(key)`); `FEATURE_REALTIME` ga bitta qator. Socket modulini import qilinmaydi.
7. **Boshqa feature bilan ulanish kerak bo'lsa:** egasining slot/registri bor bo'lsa, `FEATURE_WIRING` ga qator qo'shiladi (`registerClientCardSlot('orders' | 'headerActions', …)`, TopBar `order` slot). Slot yo'q bo'lsa, egasi feature'da registr yaratadi (`resetForTests()` bilan) va ulash yana `FEATURE_WIRING` da.
8. **Menyu sanog'i kerak bo'lsa:** `nav.badgeKey` va backend `GET /badges` da kalit; `createBadgesHandlers` bilan sinash.
9. **Query key:** faqat feature ichidagi `keys.ts` da (`queryKey: [...]` boshqa faylda lint xatosi); umumiy kalitlar `@/api/keys` da.
10. **Testlar:** `renderWithProviders`/`renderApp` va `@/test`; MSW handlerlari `testing/` da; holat saqlaydigan modul `resetForTests()` eksport qiladi; test markupga emas rol va matnga tayanadi.
11. **Yakuniy tekshiruv:** `typecheck`, `lint`, `test`, `i18n:check`, `build`, `size`, `prettier --check`. Umumiy fayllarni (`router.tsx`, `realtimeFeatures.ts`, `featureWiring.tsx`, `sections.ts`, `@/test/index.ts`) parallel agentlar emas, birlashtiruvchi/asosiy sessiya o'zgartiradi.
