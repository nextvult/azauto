import { describe, expect, it } from 'vitest';
import tokensCss from '../ui/tokens.css?raw';
import { buildManifest, readTokenColor } from './manifest';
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
} from './swLogic';

const ORIGIN = 'https://crm.example';

describe('T30: service worker marshrutlari (F.13.2)', () => {
  const precached = new Map(
    buildPrecacheList(
      [
        { url: 'assets/index-abc.js', revision: null },
        { url: 'offline.html', revision: 'r1' },
        'sounds/form.wav',
      ],
      ORIGIN,
    ).map((i) => [i.path, i.key]),
  );
  const req = (path: string, mode = 'cors', method = 'GET') => ({
    url: `${ORIGIN}${path}`,
    mode,
    method,
  });

  it('API va Socket.IO keshlanmaydi (SW aralashmaydi)', () => {
    expect(classifyRequest(req('/api/v1/clients'), ORIGIN, precached)).toBe('bypass');
    expect(classifyRequest(req('/api/public/forms/x'), ORIGIN, precached)).toBe('bypass');
    expect(classifyRequest(req('/socket.io/?EIO=4'), ORIGIN, precached)).toBe('bypass');
    // Navigatsiya ko'rinishida kelsa ham (masalan CSV yuklab olish).
    expect(classifyRequest(req('/api/v1/clients/export.csv', 'navigate'), ORIGIN, precached)).toBe(
      'bypass',
    );
  });

  it('navigatsiya — tarmoq/oflayn; precache fayl — keshdan; qolgani — tegilmaydi', () => {
    expect(classifyRequest(req('/deals', 'navigate'), ORIGIN, precached)).toBe('navigate');
    expect(classifyRequest(req('/assets/index-abc.js'), ORIGIN, precached)).toBe('precache');
    expect(classifyRequest(req('/assets/other.js'), ORIGIN, precached)).toBe('bypass');
    expect(classifyRequest(req('/assets/index-abc.js', 'cors', 'POST'), ORIGIN, precached)).toBe(
      'bypass',
    );
    expect(
      classifyRequest(
        { url: 'https://cdn.other/x.js', mode: 'cors', method: 'GET' },
        ORIGIN,
        precached,
      ),
    ).toBe('bypass');
  });

  it("oflayn sahifa doim precache'da (manifestda bo'lmasa ham qo'shiladi)", () => {
    const list = buildPrecacheList([{ url: 'assets/a.js', revision: null }], ORIGIN);
    expect(list.map((i) => i.path)).toContain(OFFLINE_URL);
    const withRev = buildPrecacheList([{ url: '/offline.html', revision: 'abc' }], ORIGIN);
    expect(withRev).toEqual([{ path: OFFLINE_URL, key: '/offline.html?__rev=abc' }]);
  });

  it("kesh nomi manifestga bog'liq; eskilari o'chiriladi, boshqalari qoladi", () => {
    const a = cacheNameFor(buildPrecacheList([{ url: 'a.js', revision: '1' }], ORIGIN));
    const b = cacheNameFor(buildPrecacheList([{ url: 'a.js', revision: '2' }], ORIGIN));
    expect(a).not.toBe(b);
    expect(staleCaches([a, b, 'boshqa-kesh'], b)).toEqual([a]);
  });
});

describe('Push va bildirishnoma bosish (F.13.5)', () => {
  it('backend payloadi (3.17.5) va F.13.5 shakli', () => {
    expect(
      pushToNotice(
        {
          title: '📲 Ali',
          body: 'Salom',
          url: '/clients/1?open=chat',
          tag: 'client:1:NEW_MESSAGE',
        },
        ORIGIN,
      ),
    ).toEqual({
      title: '📲 Ali',
      options: {
        body: 'Salom',
        tag: 'client:1:NEW_MESSAGE',
        data: { url: '/clients/1?open=chat' },
      },
    });
    expect(
      pushToNotice({ title: 'T', data: { clientId: '1', url: '/inbox/1' } }, ORIGIN)?.options.data,
    ).toEqual({ url: '/inbox/1' });
    expect(pushToNotice({ body: 'sarlavhasiz' }, ORIGIN)).toBeNull();
    expect(pushToNotice(null, ORIGIN)).toBeNull();
  });

  it("tashqi havola o'rniga '/' (ochiq yo'naltirish yo'q)", () => {
    expect(safePath('https://evil.example/x', ORIGIN)).toBe('/');
    expect(safePath('//evil.example/x', ORIGIN)).toBe('/');
    expect(safePath(`${ORIGIN}/clients/1#a`, ORIGIN)).toBe('/clients/1#a');
    expect(safePath(undefined, ORIGIN)).toBe('/');
  });

  it("CRM ko'rinib turgan bo'lsa ko'rsatilmaydi; bosilganda fokusdagi oyna tanlanadi", () => {
    expect(hasVisibleClient([{ visibilityState: 'hidden' }])).toBe(false);
    expect(hasVisibleClient([{ visibilityState: 'hidden' }, { visibilityState: 'visible' }])).toBe(
      true,
    );
    const a = { visibilityState: 'hidden', focused: false };
    const b = { visibilityState: 'visible', focused: false };
    const c = { visibilityState: 'visible', focused: true };
    expect(pickWindowClient([a, b, c])).toBe(c);
    expect(pickWindowClient([a, b])).toBe(b);
    expect(pickWindowClient([a])).toBe(a);
    expect(pickWindowClient([])).toBeUndefined();
  });

  it('SKIP_WAITING xabari', () => {
    expect(isSkipWaitingMessage({ type: 'SKIP_WAITING' })).toBe(true);
    expect(isSkipWaitingMessage({ type: 'X' })).toBe(false);
    expect(isSkipWaitingMessage(null)).toBe(false);
  });
});

describe('Manifest (F.13.1, F.16.6)', () => {
  it('.env dan nom va ikonkalar papkasi; standart qiymatlar', () => {
    const m = buildManifest(
      { appName: '  Mijoz CRM ', iconsDir: '/brand/' },
      { theme: '#111111', background: '#222222' },
    );
    expect(m).toMatchObject({
      name: 'Mijoz CRM',
      short_name: 'Mijoz CRM',
      display: 'standalone',
      start_url: '/',
      scope: '/',
      theme_color: '#111111',
      background_color: '#222222',
    });
    expect(m.icons.map((i) => i.src)).toEqual([
      '/brand/icon-192.png',
      '/brand/icon-512.png',
      '/brand/maskable-512.png',
    ]);
    expect(m.icons.some((i) => i.purpose === 'maskable')).toBe(true);
    expect(m.shortcuts).toEqual([{ name: 'Savdo', url: '/deals' }]);
    expect(buildManifest({}, { theme: '#0', background: '#0' }).name).toBe('CRM');
  });

  it("rang dizayn tokenlaridan (yorug' tema — standart)", () => {
    expect(readTokenColor(tokensCss, '--color-bg', '#000000')).toMatch(/^#[0-9a-f]{3,8}$/i);
    expect(readTokenColor(':root{--x: #abc;}', '--color-bg', '#123456')).toBe('#123456');
    expect(
      readTokenColor(
        "[data-theme='light']{--color-bg: #ffffff;}\n[data-theme='dark'] {--color-bg: #000001;}",
        '--color-bg',
        '#0',
      ),
    ).toBe('#ffffff');
  });
});
