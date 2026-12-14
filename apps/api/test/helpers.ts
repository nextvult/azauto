import type { DeviceType, Role } from '@azauto/shared';
import supertest from 'supertest';
import type { Response } from 'supertest';
import { createApp } from '../src/app.js';
import { hashPassword } from '../src/lib/password.js';
import { prisma } from '../src/lib/prisma.js';

export const app = createApp();
export const api = () => supertest(app);

export const DEFAULT_PASSWORD = 'password-123';

let seq = 0;
let cachedHash: Promise<string> | null = null;

export async function createUser(
  opts: {
    role?: Role;
    login?: string;
    name?: string;
    password?: string;
    isActive?: boolean;
    deletedAt?: Date | null;
    extension?: string | null;
  } = {},
) {
  seq += 1;
  const n = seq; // parallel chaqiruvlarda ham noyob login
  const password = opts.password ?? DEFAULT_PASSWORD;
  // Argon2 sekin: standart parol xeshi bir marta hisoblanadi.
  const passwordHash =
    password === DEFAULT_PASSWORD
      ? await (cachedHash ??= hashPassword(DEFAULT_PASSWORD))
      : await hashPassword(password);
  return prisma.user.create({
    data: {
      login: opts.login ?? `user${n}`,
      name: opts.name ?? `User ${n}`,
      role: opts.role ?? 'OPERATOR',
      passwordHash,
      isActive: opts.isActive ?? true,
      deletedAt: opts.deletedAt ?? null,
      extension: opts.extension ?? null,
    },
  });
}

export function refreshCookieOf(res: Response): string | undefined {
  const raw = res.headers['set-cookie'] as unknown as string[] | undefined;
  const c = raw?.find((x) => x.startsWith('rt='));
  if (!c) return undefined;
  const value = c.split(';')[0]!;
  return value === 'rt=' ? undefined : value;
}

export interface LoggedIn {
  accessToken: string;
  cookie: string;
  userId: string;
  res: Response;
}

export async function login(
  loginName: string,
  password = DEFAULT_PASSWORD,
  deviceType: DeviceType = 'WEB',
): Promise<LoggedIn> {
  const res = await api()
    .post('/api/v1/auth/login')
    .send({ login: loginName, password, deviceType });
  if (res.status !== 200) {
    throw new Error(`login ${loginName}: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return {
    accessToken: res.body.accessToken as string,
    cookie: refreshCookieOf(res)!,
    userId: res.body.user.id as string,
    res,
  };
}

export async function createAndLogin(role: Role = 'OPERATOR', deviceType: DeviceType = 'WEB') {
  const user = await createUser({ role });
  const session = await login(user.login, DEFAULT_PASSWORD, deviceType);
  return { user, ...session };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Javob tanasida hech qayerda `passwordHash` yo'qligini tekshirish uchun. */
export function containsKeyDeep(value: unknown, key: string): boolean {
  if (Array.isArray(value)) return value.some((v) => containsKeyDeep(v, key));
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([k, v]) => k === key || containsKeyDeep(v, key));
  }
  return false;
}

export async function waitFor(
  fn: () => Promise<boolean> | boolean,
  timeoutMs = 3000,
): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('waitFor: vaqt tugadi');
}
