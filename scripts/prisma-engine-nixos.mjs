#!/usr/bin/env node
// NixOS uchun Prisma schema-engine. Prisma "linux-nixos" platformasiga tayyor binar bermaydi,
// shuning uchun Debian (openssl-3.0.x) binari yuklab olinadi va nix-ld orqali ishlaydi.
// Boshqa tizimlarda (Docker/Debian, macOS) hech narsa qilmaydi.
// Yo'l: ~/.cache/prisma-nixos/<engine-commit>/schema-engine (prisma.config.ts shu yerdan oladi).
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';

if (!existsSync('/etc/NIXOS') || process.env.PRISMA_SCHEMA_ENGINE_BINARY) process.exit(0);

// prisma → @prisma/engines → @prisma/engines-version zanjiri (pnpm qat'iy rejimida ham ishlaydi).
const fromCwd = createRequire(join(process.cwd(), 'package.json'));
const fromPrisma = createRequire(fromCwd.resolve('prisma/package.json'));
const fromEngines = createRequire(fromPrisma.resolve('@prisma/engines/package.json'));
const { enginesVersion } = fromEngines('@prisma/engines-version');
const dir = join(homedir(), '.cache', 'prisma-nixos', enginesVersion);
const bin = join(dir, 'schema-engine');
if (existsSync(bin)) process.exit(0);

const base = `https://binaries.prisma.sh/all_commits/${enginesVersion}/debian-openssl-3.0.x/schema-engine.gz`;
const [gz, sum] = await Promise.all([
  fetch(base).then((r) => {
    if (!r.ok) throw new Error(`${base}: ${r.status}`);
    return r.arrayBuffer();
  }),
  fetch(`${base}.sha256`).then((r) => r.text()),
]);
const expected = sum.trim().split(/\s+/)[0];
const actual = createHash('sha256').update(Buffer.from(gz)).digest('hex');
if (expected !== actual) throw new Error(`schema-engine sha256 mos emas: ${actual} != ${expected}`);
mkdirSync(dir, { recursive: true });
writeFileSync(bin, gunzipSync(Buffer.from(gz)));
chmodSync(bin, 0o755);
readFileSync(bin);
console.log(`prisma schema-engine (nixos) → ${bin}`);
