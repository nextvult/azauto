import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { prisma } from '../lib/prisma.js';
import { createFirstAdmin } from '../modules/users/users.service.js';
import { login } from '../../test/helpers.js';

function runCli(args: string[], stdin: string) {
  return spawnSync('node_modules/.bin/tsx', ['src/cli/create-admin.ts', ...args], {
    input: stdin,
    env: process.env,
    encoding: 'utf8',
    timeout: 60_000,
  });
}

describe('create-admin (0.5.6)', () => {
  it("bazada admin bo'lmasa yaratadi; bo'lsa xato bilan to'xtaydi", async () => {
    const first = runCli(['--login', ' Bosh Admin ', '--name', 'Admin'], 'super-secret-1\n');
    expect(first.stderr).toBe('');
    expect(first.status).toBe(0);
    const admin = await prisma.user.findFirstOrThrow({ where: { role: 'ADMIN' } });
    expect(admin.login).toBe('bosh admin');
    await login('bosh admin', 'super-secret-1');
    expect(await prisma.auditLog.count({ where: { action: 'user.create', actorId: null } })).toBe(
      1,
    );

    const second = runCli(['--login', 'admin2', '--name', 'Admin 2'], 'super-secret-2\n');
    expect(second.status).toBe(2);
    expect(await prisma.user.count({ where: { role: 'ADMIN' } })).toBe(1);
  });

  it("noto'g'ri argument yoki qisqa parol → xato", () => {
    expect(runCli(['--name', 'X'], 'super-secret-1\n').status).toBe(1);
    expect(runCli(['--login', 'admin', '--name', 'X'], 'short\n').status).toBe(1);
  });

  it('servis: ikkinchi chaqiruv ADMIN_EXISTS', async () => {
    await createFirstAdmin({ login: 'root', name: 'Root', password: 'password-123' });
    await expect(
      createFirstAdmin({ login: 'root2', name: 'Root', password: 'password-123' }),
    ).rejects.toThrow('ADMIN_EXISTS');
  });
});
