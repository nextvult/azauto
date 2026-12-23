// Service worker (F.13.2, F.13.4, F.13.5). `vite-plugin-pwa` `injectManifest` rejimida yig'iladi:
// `self.__WB_MANIFEST` o'rniga precache ro'yxati qo'yiladi. Workbox kutubxonalari ilova bog'liqligida
// yo'q, shuning uchun kesh mantig'i shu yerda qo'lda (sof qismi `swLogic.ts` da, testlangan).
//
// Qoidalar: statik fayllar precache; API va Socket.IO SW'dan o'tmaydi (maxfiy ma'lumot keshga
// tushmaydi); navigatsiya — tarmoq, yiqilsa oflayn sahifa; yangi SW `waiting` da qoladi va sahifa
// «Yangilash» bosganda `SKIP_WAITING` yuboradi (`registerType: 'prompt'`).
import {
  buildPrecacheList,
  cacheNameFor,
  classifyRequest,
  hasVisibleClient,
  isSkipWaitingMessage,
  OFFLINE_URL,
  pickWindowClient,
  pushToNotice,
  safePath,
  staleCaches,
  SW_MESSAGES,
  type PrecacheEntry,
} from './swLogic';

// --- Minimal SW turlari (tsconfig `lib` da DOM bor, WebWorker yo'q: ikkalasi birga ziddiyat beradi) ---
interface ExtendableEvent extends Event {
  waitUntil(p: Promise<unknown>): void;
}
interface FetchEvent extends ExtendableEvent {
  readonly request: Request;
  respondWith(r: Response | Promise<Response>): void;
}
interface PushEvent extends ExtendableEvent {
  readonly data: { json(): unknown; text(): string } | null;
}
interface SWClient {
  readonly url: string;
  postMessage(message: unknown): void;
}
interface WindowClient extends SWClient {
  readonly visibilityState: string;
  readonly focused: boolean;
  focus(): Promise<WindowClient>;
}
interface NotificationEvent extends ExtendableEvent {
  readonly notification: Notification;
}
interface Clients {
  matchAll(o: { type: 'window'; includeUncontrolled: boolean }): Promise<WindowClient[]>;
  openWindow(url: string): Promise<WindowClient | null>;
  claim(): Promise<void>;
}
interface SWScope {
  readonly location: Location;
  readonly registration: ServiceWorkerRegistration;
  readonly clients: Clients;
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install' | 'activate', l: (e: ExtendableEvent) => void): void;
  addEventListener(type: 'fetch', l: (e: FetchEvent) => void): void;
  addEventListener(type: 'push', l: (e: PushEvent) => void): void;
  addEventListener(type: 'notificationclick', l: (e: NotificationEvent) => void): void;
  addEventListener(type: 'message', l: (e: MessageEvent) => void): void;
}

const sw = self as unknown as SWScope;
// `injectManifest` aynan `self.__WB_MANIFEST` matnini qidiradi — ifoda shu shaklda qolishi shart.
const manifest = (self as unknown as { __WB_MANIFEST: PrecacheEntry[] }).__WB_MANIFEST;

const origin = sw.location.origin;
const items = buildPrecacheList(manifest, origin);
const CACHE_NAME = cacheNameFor(items);
/** yo'l → kesh kaliti */
const precached = new Map(items.map((i) => [i.path, i.key]));
const offlineKey = precached.get(OFFLINE_URL) ?? OFFLINE_URL;

async function precache(): Promise<void> {
  const cache = await caches.open(CACHE_NAME);
  await Promise.all(
    items.map(async ({ key }) => {
      // O'zgarmagan fayl eski keshdan ko'chiriladi — har deploy'da hammasi qayta yuklanmasin.
      const old = await caches.match(key);
      if (old) await cache.put(key, old);
      else await cache.add(key);
    }),
  );
}

sw.addEventListener('install', (e) => {
  e.waitUntil(precache());
});

sw.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(staleCaches(names, CACHE_NAME).map((n) => caches.delete(n)));
      await sw.clients.claim();
    })(),
  );
});

async function fromNetworkOrOffline(request: Request): Promise<Response> {
  try {
    // eslint-disable-next-line no-restricted-globals -- SW navigatsiyasi (F.13.2), API so'rovi emas
    return await fetch(request);
  } catch {
    const offline = await caches.match(offlineKey);
    return offline ?? Response.error();
  }
}

async function fromPrecache(request: Request, key: string): Promise<Response> {
  const cache = await caches.open(CACHE_NAME);
  const hit = await cache.match(key);
  // eslint-disable-next-line no-restricted-globals -- precache'da topilmagan statik fayl
  return hit ?? fetch(request);
}

sw.addEventListener('fetch', (e) => {
  const req = e.request;
  const decision = classifyRequest(req, origin, precached);
  if (decision === 'navigate') {
    e.respondWith(fromNetworkOrOffline(req));
  } else if (decision === 'precache') {
    e.respondWith(fromPrecache(req, precached.get(new URL(req.url).pathname) ?? req.url));
  }
  // `bypass`: respondWith yo'q — brauzer o'zi (API, Socket.IO keshlanmaydi).
});

sw.addEventListener('message', (e) => {
  if (isSkipWaitingMessage(e.data)) void sw.skipWaiting();
});

function readPush(e: PushEvent): unknown {
  if (!e.data) return null;
  try {
    return e.data.json();
  } catch {
    return null;
  }
}

sw.addEventListener('push', (e) => {
  const notice = pushToNotice(readPush(e), origin);
  if (!notice) return;
  e.waitUntil(
    (async () => {
      const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
      // F.13.5: CRM ko'rinib turgan bo'lsa bildirishnoma chiqmaydi.
      if (hasVisibleClient(windows)) return;
      await sw.registration.showNotification(notice.title, notice.options);
    })(),
  );
});

sw.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data as { url?: unknown } | null;
  const url = safePath(data?.url, origin);
  e.waitUntil(
    (async () => {
      const windows = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const target = pickWindowClient(windows);
      if (target) {
        const focused = await target.focus();
        focused.postMessage({ type: SW_MESSAGES.navigate, url });
        return;
      }
      await sw.clients.openWindow(url);
    })(),
  );
});
