import { describe, expect, it } from 'vitest';
import { makeAccessToken, makeUser } from '@/test';
import { clearSession, getAccessToken, setSession, setUser, useAuthStore } from './authStore';
import { decodeJwtPayload, getJwtExp } from './jwt';

describe('authStore (F.4.2)', () => {
  it("token faqat modul o'zgaruvchisida: store state'ida yo'q", () => {
    const token = makeAccessToken();
    setSession({ accessToken: token, user: makeUser() });
    expect(getAccessToken()).toBe(token);
    expect(JSON.stringify(useAuthStore.getState())).not.toContain(token);
  });

  it("setSession user'siz holatni o'zgartirmaydi; setUser → authenticated, permissions Set", () => {
    useAuthStore.setState({ status: 'booting' });
    setSession({ accessToken: 't' });
    expect(useAuthStore.getState().status).toBe('booting');
    const user = makeUser({ permissions: ['clients.assign', 'clients.export'] });
    setUser(user);
    const s = useAuthStore.getState();
    expect(s.status).toBe('authenticated');
    expect(s.user).toEqual(user);
    expect(s.permissions).toBeInstanceOf(Set);
    expect([...s.permissions].sort()).toEqual(['clients.assign', 'clients.export']);
  });

  it('clearSession → anonymous, token va ruxsatlar tozalanadi', () => {
    setSession({ accessToken: 't', user: makeUser() });
    clearSession();
    expect(getAccessToken()).toBeNull();
    expect(useAuthStore.getState()).toMatchObject({ status: 'anonymous', user: null });
    expect(useAuthStore.getState().permissions.size).toBe(0);
  });
});

describe('jwt (F.4.3.9)', () => {
  it("payload'dan exp o'qiladi (imzo tekshirilmaydi)", () => {
    const token = makeAccessToken({ expInSec: 100 });
    const exp = getJwtExp(token)!;
    expect(exp).toBeGreaterThan(Date.now() / 1000 + 90);
    expect(decodeJwtPayload(token)).toMatchObject({ exp });
  });

  it('base64url va UTF-8 payload', () => {
    const json = JSON.stringify({ exp: 123, name: 'Ўзбек ğ' });
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(json)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    expect(decodeJwtPayload(`x.${b64}.y`)).toEqual({ exp: 123, name: 'Ўзбек ğ' });
  });

  it('buzuq token → null', () => {
    expect(decodeJwtPayload('abc')).toBeNull();
    expect(decodeJwtPayload('a.!!!.c')).toBeNull();
    expect(decodeJwtPayload(`a.${btoa('[1,2]')}.c`)).toBeNull();
    expect(getJwtExp(`a.${btoa('{"exp":"x"}')}.c`)).toBeNull();
    expect(getJwtExp('abc')).toBeNull();
  });
});
