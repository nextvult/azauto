import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, env } from 'prisma/config';

// Prisma 7 .env faylini o'zi o'qimaydi. Node'ning ichki o'qigichidan foydalanamiz.
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');

// NixOS: schema-engine `scripts/prisma-engine-nixos.mjs` yuklagan joydan olinadi.
if (existsSync('/etc/NIXOS') && !process.env.PRISMA_SCHEMA_ENGINE_BINARY) {
  const fromPrisma = createRequire(createRequire(import.meta.url).resolve('prisma/package.json'));
  const fromEngines = createRequire(fromPrisma.resolve('@prisma/engines/package.json'));
  const { enginesVersion } = fromEngines('@prisma/engines-version') as { enginesVersion: string };
  const bin = join(homedir(), '.cache', 'prisma-nixos', enginesVersion, 'schema-engine');
  if (existsSync(bin)) process.env.PRISMA_SCHEMA_ENGINE_BINARY = bin;
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
  },
});
