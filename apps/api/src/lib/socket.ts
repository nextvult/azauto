import type { Server as HttpServer } from 'node:http';
import type { Permission, Role, Segment } from '@azauto/shared';
import { createAdapter } from '@socket.io/redis-adapter';
import { Emitter } from '@socket.io/redis-emitter';
import { Server, type Socket } from 'socket.io';

interface SocketData {
  identity: SocketIdentity;
}
import { logger } from './logger.js';
import { createRedis } from './redis.js';

/** Xonalar (A.9). */
export const rooms = {
  user: (userId: string) => `user:${userId}`,
  session: (sessionId: string) => `session:${sessionId}`,
  segment: (segment: Segment) => `segment:${segment}`,
  admins: 'admins',
  /** 2-modul: ochiq chat (2.14) va admin izohlari uchun alohida xona. */
  conv: (clientId: string) => `conv:${clientId}`,
  convadm: (clientId: string) => `convadm:${clientId}`,
} as const;

/**
 * Modullar socket'dan keladigan hodisalarni shu registr orqali tinglaydi (S.2.13: masalan
 * 2-modul `conversation.join`, `presence.*`). `lib` modulni bilmaydi — modul o'zi ro'yxatdan o'tadi.
 */
export type SocketConnectionHandler = (socket: Socket, identity: SocketIdentity) => void;
const connectionHandlers = new Map<string, SocketConnectionHandler>();
export function registerSocketHandler(key: string, fn: SocketConnectionHandler): void {
  connectionHandlers.set(key, fn);
}

export interface SocketIdentity {
  userId: string;
  sessionId: string;
  role: Role;
  segment: Segment;
  permissions: ReadonlySet<Permission>;
}

export interface SocketDeps {
  corsOrigins: string[];
  /** Access token + (admin uchun) so'ralgan segment → identifikatsiya. Xato bo'lsa throw. */
  authenticate: (token: string, requestedSegment: string | undefined) => Promise<SocketIdentity>;
  /** `segment.set`: ruxsat va yoqilgan segmentlar bo'yicha yakuniy segment yoki null. */
  resolveSegment: (identity: SocketIdentity, requested: string) => Promise<Segment | null>;
}

let io: Server | null = null;
let emitter: Emitter | null = null;

export function initSocket(httpServer: HttpServer, deps: SocketDeps): Server {
  const pub = createRedis();
  const sub = createRedis();
  const server = new Server(httpServer, {
    cors: { origin: deps.corsOrigins, credentials: true },
    adapter: createAdapter(pub, sub),
    serveClient: false,
  });

  server.use(async (socket, next) => {
    try {
      const auth = socket.handshake.auth as { token?: unknown; segment?: unknown };
      const header = socket.handshake.headers.authorization;
      const token =
        typeof auth.token === 'string'
          ? auth.token
          : header?.startsWith('Bearer ')
            ? header.slice(7)
            : '';
      const segment = typeof auth.segment === 'string' ? auth.segment : undefined;
      (socket.data as SocketData).identity = await deps.authenticate(token, segment);
      next();
    } catch (err) {
      const code = (err as { code?: string }).code ?? 'AUTH_TOKEN_INVALID';
      const e = new Error(code) as Error & { data?: unknown };
      e.data = { code };
      next(e);
    }
  });

  server.on('connection', (socket: Socket) => {
    const id = (socket.data as SocketData).identity;
    void socket.join([
      rooms.user(id.userId),
      rooms.session(id.sessionId),
      rooms.segment(id.segment),
    ]);
    if (id.permissions.has('users.manage')) void socket.join(rooms.admins);

    // F.16.3: admin segmentni almashtirganda xona ham almashadi.
    socket.on('segment.set', async (msg: unknown, ack?: (r: unknown) => void) => {
      const requested = (msg as { segment?: unknown } | null)?.segment;
      const next = typeof requested === 'string' ? await deps.resolveSegment(id, requested) : null;
      if (!next) {
        ack?.({ ok: false, error: { code: 'FORBIDDEN' } });
        return;
      }
      await socket.leave(rooms.segment(id.segment));
      id.segment = next;
      await socket.join(rooms.segment(next));
      ack?.({ ok: true, segment: next });
    });

    for (const fn of connectionHandlers.values()) fn(socket, id);
  });

  io = server;
  return server;
}

/** Worker jarayoni: socket serverisiz, Redis orqali xonalarga yuborish. */
export function useSocketEmitter(): void {
  emitter ??= new Emitter(createRedis());
}

type Target = Pick<Emitter, 'to'> | Pick<Server, 'to'>;
function target(): Target | null {
  return io ?? emitter;
}

/** Xona(lar)ga hodisa yuborish. Hodisada faqat ID va o'zgargan qism (A.9). */
export function emitTo(room: string | string[], event: string, payload: unknown): void {
  const t = target();
  if (!t) return;
  t.to(room).emit(event, payload);
}

/**
 * Xona(lar)dan `keep` shartiga mos kelmaydigan socket'larni chiqarish (masalan mijoz boshqa
 * segmentga ko'chganda ochiq chat xonasi, 2.14). Faqat API jarayonida (socket serveri bor joyda);
 * Redis adapteri orqali hamma tugundagi socket'lar ko'riladi.
 */
export async function evictFromRooms(
  roomList: string[],
  keep: (identity: SocketIdentity) => boolean,
): Promise<void> {
  if (!io) return;
  for (const room of roomList) {
    for (const s of await io.in(room).fetchSockets()) {
      const id = (s.data as Partial<SocketData> | undefined)?.identity;
      if (!id || !keep(id)) s.leave(room);
    }
  }
}

/** Sessiya socket'larini uzish (sessiya yopilganda, 0.6.7). */
export function disconnectSession(sessionId: string): void {
  // `false`: oldin yuborilgan `session.revoked` paketi yetib borishi uchun ulanish yopilmaydi.
  if (io) io.in(rooms.session(sessionId)).disconnectSockets(false);
  else if (emitter) emitter.in(rooms.session(sessionId)).disconnectSockets(false);
}

export async function closeSocket(): Promise<void> {
  if (io) {
    await new Promise<void>((resolve) => io!.close(() => resolve()));
    io = null;
  }
  emitter = null;
  logger.debug('socket yopildi');
}

/** Hamma ulangan mijozlarga (masalan `settings.updated { keys }`). */
export function emitAll(event: string, payload: unknown): void {
  const t = io ?? emitter;
  if (!t) return;
  t.emit(event, payload);
}
