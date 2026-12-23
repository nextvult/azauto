// Socket.IO ulanishi (F.6.1). Bitta ulanish, faqat `authenticated` bo'lganda.
import type { Segment } from '@azauto/shared';
import { useSyncExternalStore } from 'react';
import type { Socket } from 'socket.io-client';
import { getQueryClient } from '@/api/queryClient';
import { isApiError } from '@/api/errors';
import { getAccessToken, useAuthStore } from '@/auth/authStore';
import { refreshAccessToken } from '@/auth/refresh';
import { forceLogout, onSessionEnd } from '@/auth/session';
import type { EmitEvents, ListenEvents } from './events';
import { registerCoreHandlers } from './handlers/core';
import {
  attachRegistry,
  cancelCoalesced,
  detachRegistry,
  resetForTests as resetRegistry,
  type BindableSocket,
} from './registry';

export type AppSocket = Socket<ListenEvents, EmitEvents>;
export type SocketStatus = 'connected' | 'connecting' | 'disconnected';

/** Handshake `auth`: `token` har qayta ulanishda joriy qiymat; `segment` — admin tanlagan bo'lim (backend `socket.ts`). */
export type SocketAuthPayload = { token: string | null; segment?: Segment };

export type SocketFactoryOptions = {
  auth: (cb: (data: SocketAuthPayload) => void) => void;
  transports: Array<'websocket' | 'polling'>;
  reconnectionDelay: number;
  reconnectionDelayMax: number;
  /** Tinglovchilar ulangandan keyin `connect()` chaqiriladi. */
  autoConnect: false;
};

/** F.6.1: uzilgan holat shu muddatdan oshsa F.10 «Server bilan aloqa yo'q» banneri. */
export const LONG_DISCONNECT_MS = 10_000;
const RECONNECT_MIN_MS = 1_000;
const RECONNECT_MAX_MS = 10_000;

const TOKEN_ERRORS = new Set(['AUTH_TOKEN_EXPIRED', 'AUTH_TOKEN_INVALID']);

type SocketFactory = (opts: SocketFactoryOptions) => AppSocket;

/**
 * F.16.9: `socket.io-client` (~12 KB gzip) boshlang'ich yuklanishga kirmaydi — kirgandan keyin
 * (birinchi `connectSocket`) yuklanadi. Login sahifasiga socket kerak emas.
 */
let ioLoad: Promise<SocketFactory> | null = null;
function loadDefaultFactory(): Promise<SocketFactory> {
  // URL yo'q: bir domen (dev'da Vite proxy `/socket.io`, F.4.9).
  ioLoad ??= import('socket.io-client').then(
    ({ io }) =>
      (opts: SocketFactoryOptions) =>
        io(opts),
  );
  // Yuklanmasa keyingi urinishda qayta so'raladi.
  ioLoad.catch(() => (ioLoad = null));
  return ioLoad;
}

let factory: SocketFactory | null = null;
/** Lazy yuklash davomida `disconnectSocket` chaqirilsa (StrictMode, chiqish) — kech kelgan ulanish bekor. */
let connectGen = 0;

let socket: AppSocket | null = null;
let status: SocketStatus = 'disconnected';
let longDisconnected = false;
let longTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryAttempt = 0;
let refreshing = false;
/** Ketma-ket «refresh qildim, baribir token xatosi» soni: sikl bo'lmasin (F.4.3.5 qoidasiga o'xshash). */
let authRefreshes = 0;
let hasConnected = false;
let desiredSegment: Segment | null = null;
let offCore: (() => void) | null = null;
let offSession: (() => void) | null = null;

const listeners = new Set<() => void>();
function notify(): void {
  for (const l of listeners) l();
}
function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function setStatus(next: SocketStatus): void {
  if (status === next) return;
  status = next;
  if (next === 'connected') {
    clearLongTimer();
    if (longDisconnected) longDisconnected = false;
  } else if (next === 'disconnected' && !longTimer && !longDisconnected) {
    longTimer = setTimeout(() => {
      longTimer = null;
      longDisconnected = true;
      notify();
    }, LONG_DISCONNECT_MS);
  }
  notify();
}

function clearLongTimer(): void {
  if (longTimer) clearTimeout(longTimer);
  longTimer = null;
}

function clearRetry(): void {
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
}

/** Eksponensial kechikish 1 s → 10 s. socket.io o'zi qayta ulanmaydigan holatlarda (server uzdi, middleware xatosi) qo'lda. */
function scheduleReconnect(): void {
  if (retryTimer || !socket) return;
  const delay = Math.min(RECONNECT_MIN_MS * 2 ** retryAttempt, RECONNECT_MAX_MS);
  retryAttempt += 1;
  const s = socket;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    if (socket !== s || status === 'connected') return;
    setStatus('connecting');
    s.connect();
  }, delay);
}

function errorCode(err: unknown): string {
  const e = err as { data?: { code?: unknown }; code?: unknown; message?: unknown } | null;
  for (const c of [e?.data?.code, e?.code, e?.message]) if (typeof c === 'string' && c) return c;
  return '';
}

function onConnect(): void {
  authRefreshes = 0;
  retryAttempt = 0;
  clearRetry();
  setStatus('connected');
  // Qayta ulanishda server xonaga qaytadan, o'z segmenti bilan qo'shadi: admin tanlovi tiklanadi.
  if (desiredSegment) socket?.emit('segment.set', { segment: desiredSegment });
  // F.6.1: o'tkazib yuborilgan hodisalar bo'lishi mumkin. Birinchi ulanishda emas, undan keyingilarda:
  // faol query'lar qayta olinadi (`me` va `settings` ham), faol bo'lmaganlari eskirgan deb belgilanadi (F.6.2.4).
  if (hasConnected) void getQueryClient().invalidateQueries({ refetchType: 'active' });
  hasConnected = true;
}

function onDisconnect(reason: string): void {
  setStatus('disconnected');
  // Server o'zi uzsa socket.io qayta ulanmaydi (masalan sessiya yopildi). `session.revoked` oldin kelib,
  // chiqarib yuborgan bo'lsa, `disconnectSocket` bu taymerni bekor qiladi.
  if (reason === 'io server disconnect') scheduleReconnect();
}

function onConnectError(err: unknown): void {
  const code = errorCode(err);
  setStatus('disconnected');
  if (TOKEN_ERRORS.has(code)) {
    void refreshThenReconnect();
  } else if (code.startsWith('AUTH_SESSION_')) {
    forceLogout(code);
  } else if (socket && socket.active !== true) {
    // Transport xatosida socket.io o'zi urinadi (`active`); middleware xatosida urinmaydi.
    scheduleReconnect();
  }
}

/** `connect_error` da token eskirgan: single-flight refresh (F.4.3.4) → qayta ulanish (handshake yangi tokenni oladi). */
async function refreshThenReconnect(): Promise<void> {
  const s = socket;
  if (!s || refreshing) return;
  if (authRefreshes >= 1) {
    forceLogout('AUTH_SESSION_REVOKED');
    return;
  }
  authRefreshes += 1;
  refreshing = true;
  try {
    await refreshAccessToken();
  } catch (err) {
    refreshing = false;
    if (socket !== s) return;
    authRefreshes = 0;
    // Refresh 401: sessiya yo'q. Tarmoq/5xx: chiqarib yuborilmaydi, keyinroq qayta uriniladi (F.4.3.7).
    if (
      isApiError(err) &&
      err.status === 401 &&
      useAuthStore.getState().status === 'authenticated'
    ) {
      forceLogout(err.code);
    } else {
      scheduleReconnect();
    }
    return;
  }
  refreshing = false;
  if (socket === s) {
    setStatus('connecting');
    s.connect();
  }
}

function readAuth(cb: (data: SocketAuthPayload) => void): void {
  cb(
    desiredSegment
      ? { token: getAccessToken(), segment: desiredSegment }
      : { token: getAccessToken() },
  );
}

/** Faqat `authenticated` bo'lganda ulanadi; allaqachon ulangan bo'lsa hech narsa qilmaydi. */
export function connectSocket(): void {
  if (socket || useAuthStore.getState().status !== 'authenticated') return;
  if (factory) {
    start(factory);
    return;
  }
  const gen = ++connectGen;
  setStatus('connecting');
  loadDefaultFactory().then(
    (f) => {
      if (gen !== connectGen || socket || useAuthStore.getState().status !== 'authenticated')
        return;
      start(f);
    },
    (err: unknown) => {
      if (gen !== connectGen) return;
      console.error('[realtime] socket.io-client yuklanmadi', err);
      setStatus('disconnected');
    },
  );
}

function start(create: SocketFactory): void {
  // Sessiya tugaganda (logout/force) socket, navbat va segment tozalanadi.
  offSession?.();
  offSession = onSessionEnd(() => {
    disconnectSocket();
    cancelCoalesced();
    desiredSegment = null;
  });
  offCore?.();
  offCore = registerCoreHandlers();

  const s = create({
    auth: readAuth,
    transports: ['websocket', 'polling'],
    reconnectionDelay: RECONNECT_MIN_MS,
    reconnectionDelayMax: RECONNECT_MAX_MS,
    autoConnect: false,
  });
  socket = s;
  attachRegistry(s as unknown as BindableSocket);
  s.on('connect', onConnect);
  s.on('disconnect', onDisconnect);
  s.on('connect_error', onConnectError);
  setStatus('connecting');
  s.connect();
}

export function disconnectSocket(): void {
  connectGen += 1;
  clearRetry();
  clearLongTimer();
  detachRegistry();
  const s = socket;
  socket = null;
  if (s) {
    s.off('connect', onConnect);
    s.off('disconnect', onDisconnect);
    s.off('connect_error', onConnectError);
    s.disconnect();
  }
  hasConnected = false;
  authRefreshes = 0;
  retryAttempt = 0;
  refreshing = false;
  longDisconnected = false;
  status = 'disconnected';
  notify();
}

export function getSocket(): AppSocket | null {
  return socket;
}

export function useSocketStatus(): SocketStatus {
  return useSyncExternalStore(subscribe, () => status);
}

/** > 10 s uzilgan (F.6.1, F.10). */
export function useSocketLongDisconnected(): boolean {
  return useSyncExternalStore(subscribe, () => longDisconnected);
}

/**
 * Admin bo'lim almashtirdi (F.9, F.16.3). Qiymat eslab qolinadi: socket hali ulanmagan yoki
 * qayta ulanayotgan bo'lsa handshake `auth.segment` va `connect` da qayta yuboriladi.
 */
export function emitSegment(segment: Segment): void {
  desiredSegment = segment;
  if (socket && status === 'connected') socket.emit('segment.set', { segment });
}

/** Test: `createMockSocket` ni berish uchun. `null` — standart `socket.io-client`. */
export function setSocketFactory(f: SocketFactory | null): void {
  factory = f;
}

/** Faqat testlar: modul holati va registrni boshlang'ich holatga qaytaradi. */
export function resetForTests(): void {
  disconnectSocket();
  offSession?.();
  offSession = null;
  offCore?.();
  offCore = null;
  desiredSegment = null;
  factory = null;
  resetRegistry();
}
