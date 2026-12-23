/**
 * Soxta socket (F.15.0.3): `socket.io-client` `Socket` ning ilova ishlatadigan qismi.
 * `serverEmit` — serverdan hodisa kelgandek; `emitted` — mijoz yuborgan hodisalar.
 * Realtime moduli `setSocketFactory(() => mock as unknown as AppSocket)` bilan ulaydi.
 */
type Listener = (...args: unknown[]) => void;

class Emitter {
  private map = new Map<string, Set<Listener>>();
  on(event: string, fn: Listener) {
    let set = this.map.get(event);
    if (!set) {
      set = new Set();
      this.map.set(event, set);
    }
    set.add(fn);
  }
  off(event?: string, fn?: Listener) {
    if (!event) this.map.clear();
    else if (!fn) this.map.delete(event);
    else this.map.get(event)?.delete(fn);
  }
  fire(event: string, ...args: unknown[]) {
    for (const fn of [...(this.map.get(event) ?? [])]) fn(...args);
  }
  count(event: string) {
    return this.map.get(event)?.size ?? 0;
  }
}

export interface MockSocket {
  connected: boolean;
  /** Handshake `auth` (funksiya yoki obyekt) — realtime moduli o'rnatadi. */
  auth: unknown;
  readonly emitted: Array<[string, unknown]>;
  on(event: string, fn: Listener): MockSocket;
  once(event: string, fn: Listener): MockSocket;
  off(event?: string, fn?: Listener): MockSocket;
  emit(event: string, payload?: unknown, ack?: (res: unknown) => void): MockSocket;
  connect(): MockSocket;
  disconnect(reason?: string): MockSocket;
  /** socket.io Manager (`socket.io.on('reconnect', …)`). */
  readonly io: { on(event: string, fn: Listener): void; off(event?: string, fn?: Listener): void };
  /** Serverdan hodisa keldi. */
  serverEmit(event: string, payload?: unknown): void;
  /** `connect_error` (masalan `AUTH_TOKEN_EXPIRED`): `err.message` va `err.data.code` = kod. */
  simulateConnectError(code: string): void;
  /** Aloqa uzilib, qayta ulandi: `disconnect` → `connect` + Manager `reconnect` (F.6.1, T19). */
  simulateReconnect(): void;
  /** `segment.set` kabi ack'li hodisaga javob berish uchun: `respondTo('segment.set', (p) => ({ ok: true }))`. */
  respondTo(event: string, responder: (payload: unknown) => unknown): void;
  listenerCount(event: string): number;
}

export function createMockSocket(): MockSocket {
  const listeners = new Emitter();
  const manager = new Emitter();
  const responders = new Map<string, (payload: unknown) => unknown>();
  const emitted: Array<[string, unknown]> = [];

  const socket: MockSocket = {
    connected: false,
    auth: undefined,
    emitted,
    on(event, fn) {
      listeners.on(event, fn);
      return socket;
    },
    once(event, fn) {
      const wrap: Listener = (...args) => {
        listeners.off(event, wrap);
        fn(...args);
      };
      listeners.on(event, wrap);
      return socket;
    },
    off(event, fn) {
      listeners.off(event, fn);
      return socket;
    },
    emit(event, payload, ack) {
      emitted.push([event, payload]);
      const responder = responders.get(event);
      if (responder && ack) queueMicrotask(() => ack(responder(payload)));
      return socket;
    },
    connect() {
      if (socket.connected) return socket;
      socket.connected = true;
      listeners.fire('connect');
      return socket;
    },
    disconnect(reason = 'io client disconnect') {
      if (!socket.connected) return socket;
      socket.connected = false;
      listeners.fire('disconnect', reason);
      return socket;
    },
    io: {
      on: (event, fn) => manager.on(event, fn),
      off: (event, fn) => manager.off(event, fn),
    },
    serverEmit(event, payload) {
      listeners.fire(event, payload);
    },
    simulateConnectError(code) {
      socket.connected = false;
      const err = Object.assign(new Error(code), { data: { code } });
      listeners.fire('connect_error', err);
    },
    simulateReconnect() {
      if (socket.connected) {
        socket.connected = false;
        listeners.fire('disconnect', 'transport close');
      }
      socket.connected = true;
      listeners.fire('connect');
      manager.fire('reconnect', 1);
    },
    respondTo(event, responder) {
      responders.set(event, responder);
    },
    listenerCount(event) {
      return listeners.count(event);
    },
  };
  return socket;
}
