import { QueryObserver, type QueryClient } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/api/errors';
import { setQueryClient } from '@/api/queryClient';
import { clearSession, setSession } from '@/auth/authStore';
import { refreshAccessToken } from '@/auth/refresh';
import { forceLogout, onSessionEnd } from '@/auth/session';
import {
  createMockSocket,
  createTestQueryClient,
  makeAccessToken,
  makeUser,
  type MockSocket,
} from '@/test';
import { COALESCE_MS, registerRealtimeHandlers } from './registry';
import {
  LONG_DISCONNECT_MS,
  connectSocket,
  disconnectSocket,
  emitSegment,
  getSocket,
  resetForTests,
  setSocketFactory,
  useSocketLongDisconnected,
  useSocketStatus,
  type AppSocket,
  type SocketAuthPayload,
  type SocketFactoryOptions,
} from './socket';

vi.mock(import('@/auth/refresh'), async (importOriginal) => ({
  ...(await importOriginal()),
  refreshAccessToken: vi.fn(),
}));
// Haqiqiy sessiya moduli (resetForTests, broadcast…) qoladi; faqat chiqarish va tinglovchilar kuzatiladi.
vi.mock(import('@/auth/session'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    forceLogout: vi.fn(),
    onSessionEnd: vi.fn(actual.onSessionEnd),
  };
});

// Standart (lazy) yo'l uchun: `setSocketFactory(null)` bo'lganda shu `io` chaqiriladi.
vi.mock('socket.io-client', () => ({ io: vi.fn() }));

/** Sessiya tugashini simulyatsiya: socket modulining `onSessionEnd` tinglovchisini chaqiradi. */
function endSession(kind: 'logout' | 'force'): void {
  const cb = vi.mocked(onSessionEnd).mock.calls.at(-1)![0];
  cb(kind);
}

let mock: MockSocket;
let factoryOpts: SocketFactoryOptions;
let factoryCalls: number;
let qc: QueryClient;

function login(token = makeAccessToken()): string {
  setSession({ accessToken: token, user: makeUser() });
  return token;
}

function handshakeAuth(): SocketAuthPayload {
  let out: SocketAuthPayload | undefined;
  factoryOpts.auth((d) => (out = d));
  return out!;
}

beforeEach(() => {
  factoryCalls = 0;
  qc = createTestQueryClient();
  setQueryClient(qc);
  setSocketFactory((opts) => {
    factoryCalls += 1;
    factoryOpts = opts;
    mock = createMockSocket();
    return mock as unknown as AppSocket;
  });
});

afterEach(() => {
  resetForTests();
  clearSession();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('socket.io-client lazy yuklanadi (F.16.9)', () => {
  async function ioMock() {
    const { io } = await import('socket.io-client');
    vi.mocked(io).mockImplementation(() => createMockSocket() as unknown as ReturnType<typeof io>);
    return vi.mocked(io);
  }

  it('StrictMode: connect → disconnect → connect — bitta ulanish (brauzerda ham tekshirildi)', async () => {
    const io = await ioMock();
    setSocketFactory(null);
    login();
    connectSocket();
    expect(getSocket()).toBeNull(); // kutubxona hali yuklanmoqda
    disconnectSocket();
    connectSocket();
    await vi.waitFor(() => expect(getSocket()).not.toBeNull());
    expect(io).toHaveBeenCalledTimes(1);
  });

  it('yuklanayotganda sessiya tugadi — kech kelgan ulanish yaratilmaydi', async () => {
    const io = await ioMock();
    setSocketFactory(null);
    login();
    connectSocket();
    disconnectSocket();
    clearSession();
    await new Promise((r) => setTimeout(r, 0));
    await import('socket.io-client');
    expect(io).not.toHaveBeenCalled();
    expect(getSocket()).toBeNull();
  });
});

describe('connectSocket (F.6.1)', () => {
  it("T19: authenticated bo'lmasa ulanmaydi; bo'lgach bir marta ulanadi", () => {
    connectSocket();
    expect(factoryCalls).toBe(0);
    expect(getSocket()).toBeNull();

    login();
    connectSocket();
    connectSocket();
    expect(factoryCalls).toBe(1);
    expect(getSocket()).not.toBeNull();
  });

  it('T19: avval websocket, zaxira polling; qayta ulanish 1 s → 10 s', () => {
    login();
    connectSocket();
    expect(factoryOpts.transports).toEqual(['websocket', 'polling']);
    expect(factoryOpts.reconnectionDelay).toBe(1000);
    expect(factoryOpts.reconnectionDelayMax).toBe(10_000);
  });

  it("T19: handshake joriy tokenni beradi; refresh'dan keyin yangisini", () => {
    const first = login(makeAccessToken());
    connectSocket();
    expect(handshakeAuth().token).toBe(first);

    const second = makeAccessToken({ expInSec: 900 });
    setSession({ accessToken: second });
    expect(handshakeAuth().token).toBe(second);
  });

  it('T19: token yangilanganda mavjud ulanish uzilmaydi', () => {
    login();
    connectSocket();
    mock.connect();
    const disconnect = vi.spyOn(mock, 'disconnect');

    setSession({ accessToken: makeAccessToken({ expInSec: 900 }) });

    expect(disconnect).not.toHaveBeenCalled();
    expect(getSocket()).not.toBeNull();
  });
});

describe('qayta ulanishda keshni yangilash (F.6.1)', () => {
  async function setupActiveQuery() {
    const queryFn = vi.fn(() => Promise.resolve('x'));
    const key = ['t19-active'] as const;
    const observer = new QueryObserver(qc, { queryKey: key, queryFn });
    const unsub = observer.subscribe(() => {});
    await vi.waitFor(() => expect(qc.getQueryState(key)?.status).toBe('success'));
    return { queryFn, unsub };
  }

  it("T19: birinchi ulanishda faol query'lar bekor qilinmaydi", async () => {
    login();
    const { queryFn, unsub } = await setupActiveQuery();
    connectSocket();
    mock.connect();
    await Promise.resolve();
    expect(queryFn).toHaveBeenCalledTimes(1);
    unsub();
  });

  it("T19: qayta ulangandan keyin faol query'lar bekor qilinib qayta olinadi", async () => {
    login();
    const { queryFn, unsub } = await setupActiveQuery();
    connectSocket();
    mock.connect();
    mock.disconnect('transport close');
    mock.connect();
    await vi.waitFor(() => expect(queryFn).toHaveBeenCalledTimes(2));
    unsub();
  });

  it("T19: faol bo'lmagan query faqat eskirgan deb belgilanadi, qayta so'rov yo'q (F.6.2.4)", async () => {
    login();
    const queryFn = vi.fn(() => Promise.resolve('x'));
    const key = ['t19-inactive'] as const;
    await qc.fetchQuery({ queryKey: key, queryFn });
    connectSocket();
    mock.connect();
    mock.disconnect('transport close');
    mock.connect();
    expect(qc.getQueryState(key)?.isInvalidated).toBe(true);
    expect(queryFn).toHaveBeenCalledTimes(1);
  });

  it('T19: `me` va `settings` ham qayta olinadi', async () => {
    login();
    const meFn = vi.fn(() => Promise.resolve('me'));
    const settingsFn = vi.fn(() => Promise.resolve('s'));
    const unsubs = [
      new QueryObserver(qc, { queryKey: ['auth', 'me'], queryFn: meFn }).subscribe(() => {}),
      new QueryObserver(qc, { queryKey: ['settings', 'public'], queryFn: settingsFn }).subscribe(
        () => {},
      ),
    ];
    // Birinchi yuklash tugasin: yuklanayotgan (hali ma'lumotsiz) query qayta boshlanmaydi, TanStack shunday.
    await vi.waitFor(() => {
      expect(qc.getQueryState(['auth', 'me'])?.status).toBe('success');
      expect(qc.getQueryState(['settings', 'public'])?.status).toBe('success');
    });
    connectSocket();
    mock.connect();
    mock.disconnect('transport close');
    mock.connect();
    await vi.waitFor(() => {
      expect(meFn).toHaveBeenCalledTimes(2);
      expect(settingsFn).toHaveBeenCalledTimes(2);
    });
    unsubs.forEach((u) => u());
  });

  it('T19: sessiya tugab qayta kirilsa yangi ulanish yana «birinchi» hisoblanadi', async () => {
    login();
    connectSocket();
    mock.connect();
    disconnectSocket();

    login();
    const { queryFn, unsub } = await setupActiveQuery();
    connectSocket();
    mock.connect();
    await Promise.resolve();
    expect(queryFn).toHaveBeenCalledTimes(1);
    unsub();
  });
});

describe('connect_error (F.6.1)', () => {
  beforeEach(() => {
    login();
    connectSocket();
  });

  it('T19: AUTH_TOKEN_EXPIRED → refresh bir marta → qayta ulanish', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('new-token');
    const connect = vi.spyOn(mock, 'connect').mockImplementation(() => mock);

    mock.simulateConnectError('AUTH_TOKEN_EXPIRED');
    mock.simulateConnectError('AUTH_TOKEN_EXPIRED'); // ikkinchisi refresh kutayotganda: yangi refresh yo'q
    await vi.waitFor(() => expect(connect).toHaveBeenCalled());

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(forceLogout).not.toHaveBeenCalled();
  });

  it('T19: AUTH_TOKEN_INVALID ham refresh qiladi', async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('new-token');
    const connect = vi.spyOn(mock, 'connect').mockImplementation(() => mock);
    mock.simulateConnectError('AUTH_TOKEN_INVALID');
    await vi.waitFor(() => expect(connect).toHaveBeenCalled());
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
  });

  it("T19: refresh'dan keyin ham token xatosi kelsa sikl bo'lmaydi: forceLogout", async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue('new-token');
    const connect = vi.spyOn(mock, 'connect').mockImplementation(() => mock);
    mock.simulateConnectError('AUTH_TOKEN_EXPIRED');
    await vi.waitFor(() => expect(connect).toHaveBeenCalledTimes(1));

    mock.simulateConnectError('AUTH_TOKEN_EXPIRED');
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(forceLogout).toHaveBeenCalledExactlyOnceWith('AUTH_SESSION_REVOKED');
  });

  it('T7: AUTH_SESSION_REPLACED → refresh urinilmaydi, forceLogout(kod)', () => {
    mock.simulateConnectError('AUTH_SESSION_REPLACED');
    expect(refreshAccessToken).not.toHaveBeenCalled();
    expect(forceLogout).toHaveBeenCalledExactlyOnceWith('AUTH_SESSION_REPLACED');
  });

  it('T7: AUTH_SESSION_REVOKED → forceLogout(kod)', () => {
    mock.simulateConnectError('AUTH_SESSION_REVOKED');
    expect(forceLogout).toHaveBeenCalledExactlyOnceWith('AUTH_SESSION_REVOKED');
  });

  it('T19: refresh 401 bilan tugasa forceLogout(refresh kodi)', async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(
      new ApiError({ status: 401, code: 'AUTH_SESSION_REVOKED' }),
    );
    mock.simulateConnectError('AUTH_TOKEN_EXPIRED');
    await vi.waitFor(() => expect(forceLogout).toHaveBeenCalledWith('AUTH_SESSION_REVOKED'));
  });

  it('T19: refresh tarmoq xatosi bilan tugasa chiqarib yuborilmaydi, keyinroq qayta uriniladi', async () => {
    vi.useFakeTimers();
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError({ status: 0, code: 'NETWORK' }));
    const connect = vi.spyOn(mock, 'connect').mockImplementation(() => mock);

    mock.simulateConnectError('AUTH_TOKEN_EXPIRED');
    await vi.advanceTimersByTimeAsync(0);
    expect(forceLogout).not.toHaveBeenCalled();
    expect(connect).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1000);
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("T19: boshqa xato (server yiqilgan) → eksponensial kechikish bilan qo'lda qayta ulanish", async () => {
    vi.useFakeTimers();
    const connect = vi.spyOn(mock, 'connect').mockImplementation(() => mock);

    mock.simulateConnectError('SERVER_DOWN');
    await vi.advanceTimersByTimeAsync(999);
    expect(connect).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(connect).toHaveBeenCalledTimes(1);

    mock.simulateConnectError('SERVER_DOWN');
    await vi.advanceTimersByTimeAsync(1999);
    expect(connect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(connect).toHaveBeenCalledTimes(2);
    expect(forceLogout).not.toHaveBeenCalled();
  });
});

describe('server uzdi', () => {
  it("T19: 'io server disconnect' → qayta ulanishga urinadi", async () => {
    vi.useFakeTimers();
    login();
    connectSocket();
    mock.connect();
    const connect = vi.spyOn(mock, 'connect').mockImplementation(() => mock);

    mock.disconnect('io server disconnect');
    await vi.advanceTimersByTimeAsync(1000);
    expect(connect).toHaveBeenCalledTimes(1);
  });
});

describe("holat hook'lari", () => {
  it('T19: useSocketStatus connecting → connected → disconnected', () => {
    login();
    const { result } = renderHook(() => useSocketStatus());
    expect(result.current).toBe('disconnected');

    act(() => {
      connectSocket();
    });
    expect(result.current).toBe('connected');

    act(() => {
      mock.disconnect('transport close');
    });
    expect(result.current).toBe('disconnected');

    act(() => {
      mock.connect();
    });
    expect(result.current).toBe('connected');
  });

  it('T19: useSocketLongDisconnected 10 s dan keyin true, ulangach false', () => {
    vi.useFakeTimers();
    login();
    connectSocket();
    mock.connect();
    const { result } = renderHook(() => useSocketLongDisconnected());
    expect(result.current).toBe(false);

    act(() => {
      mock.disconnect('transport close');
    });
    act(() => {
      vi.advanceTimersByTime(LONG_DISCONNECT_MS - 1);
    });
    expect(result.current).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe(true);

    act(() => {
      mock.connect();
    });
    expect(result.current).toBe(false);
  });

  it('T19: 10 s ichida qayta ulansa banner chiqmaydi', () => {
    vi.useFakeTimers();
    login();
    connectSocket();
    mock.connect();
    const { result } = renderHook(() => useSocketLongDisconnected());

    act(() => {
      mock.disconnect('transport close');
    });
    act(() => {
      vi.advanceTimersByTime(LONG_DISCONNECT_MS - 1000);
    });
    act(() => {
      mock.connect();
    });
    act(() => {
      vi.advanceTimersByTime(LONG_DISCONNECT_MS);
    });
    expect(result.current).toBe(false);
  });
});

describe('sessiya tugashi (F.4.5)', () => {
  it("T7: logout va force da socket uziladi, ro'yxatdagi tinglovchilar olinadi", () => {
    login();
    connectSocket();
    mock.connect();
    const handler = vi.fn();
    registerRealtimeHandlers({ 'client.created': handler });
    mock.serverEmit('client.created', { clientId: 'c' });
    expect(handler).toHaveBeenCalledTimes(1);
    expect(onSessionEnd).toHaveBeenCalled();
    const disconnect = vi.spyOn(mock, 'disconnect');

    endSession('force');

    expect(disconnect).toHaveBeenCalled();
    expect(getSocket()).toBeNull();
    mock.serverEmit('client.created', { clientId: 'c' });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('T7: sessiya tugagach kutayotgan bekor qilishlar tashlanadi', async () => {
    vi.useFakeTimers();
    login();
    connectSocket();
    mock.connect();
    const invalidate = vi.spyOn(qc, 'invalidateQueries');
    registerRealtimeHandlers({ 'client.created': (_p, ctx) => ctx.invalidate(['x']) });
    mock.serverEmit('client.created', { clientId: 'c' });

    endSession('logout');
    await vi.advanceTimersByTimeAsync(COALESCE_MS);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('T7: qayta kirishda yangi socket yaratiladi', () => {
    login();
    connectSocket();
    endSession('logout');
    login();
    connectSocket();
    expect(factoryCalls).toBe(2);
  });
});

describe('emitSegment (F.6.1, F.16.3)', () => {
  it("T19: ulangan socket'ga segment.set yuboriladi", () => {
    login();
    connectSocket();
    mock.connect();
    emitSegment('WHOLESALE');
    expect(mock.emitted).toContainEqual(['segment.set', { segment: 'WHOLESALE' }]);
  });

  it("T19: tanlov eslab qolinadi: handshake'da va qayta ulanishda tiklanadi", () => {
    login();
    emitSegment('WHOLESALE'); // socket hali yo'q
    connectSocket();
    expect(handshakeAuth().segment).toBe('WHOLESALE');

    mock.connect();
    expect(mock.emitted.filter(([e]) => e === 'segment.set')).toHaveLength(1);
    mock.disconnect('transport close');
    mock.connect();
    expect(mock.emitted.filter(([e]) => e === 'segment.set')).toHaveLength(2);
  });

  it('T19: sessiya tugagach segment tanlovi unutiladi', () => {
    login();
    connectSocket();
    emitSegment('WHOLESALE');
    endSession('logout');
    login();
    connectSocket();
    expect(handshakeAuth().segment).toBeUndefined();
  });
});
