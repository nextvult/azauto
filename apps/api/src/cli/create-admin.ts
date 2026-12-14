/**
 * Birinchi admin (0.5.6): `pnpm create-admin --login admin --name "Admin"`.
 * Parol terminalda yashirin so'raladi (ikki marta). TTY bo'lmasa — stdin'ning birinchi qatori.
 * Bazada admin bo'lsa xato bilan to'xtaydi.
 */
import { createInterface } from 'node:readline';
import { parseArgs } from 'node:util';
import { loginField, nameField, passwordField } from '@azauto/shared';
import { prisma } from '../lib/prisma.js';
import { closeAllRedis } from '../lib/redis.js';
import { createFirstAdmin } from '../modules/users/users.service.js';

function readHidden(prompt: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    process.stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    let value = '';
    const onData = (ch: string) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off('data', onData);
          process.stdout.write('\n');
          resolve(value);
          return;
        }
        if (c === '\u0003') {
          stdin.setRawMode(false);
          reject(new Error('Bekor qilindi'));
          return;
        }
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1);
        else value += c;
      }
    };
    stdin.on('data', onData);
  });
}

async function readLine(): Promise<string> {
  const rl = createInterface({ input: process.stdin });
  for await (const line of rl) {
    rl.close();
    return line;
  }
  return '';
}

async function main(): Promise<number> {
  const { values } = parseArgs({
    options: { login: { type: 'string' }, name: { type: 'string' } },
    strict: true,
  });
  const login = loginField.safeParse(values.login ?? '');
  const name = nameField.safeParse(values.name ?? '');
  if (!login.success || !name.success) {
    console.error('Ishlatish: pnpm create-admin --login <login> --name "<Ism>"');
    if (!login.success) console.error("  login: 3–32 belgi, a-z 0-9 . _ - va bo'shliq");
    if (!name.success) console.error('  name: 1–100 belgi');
    return 1;
  }

  let password: string;
  if (process.stdin.isTTY) {
    password = await readHidden('Parol: ');
    const again = await readHidden('Parol (takror): ');
    if (password !== again) {
      console.error('Parollar bir xil emas');
      return 1;
    }
  } else {
    password = await readLine();
  }
  const pw = passwordField.safeParse(password);
  if (!pw.success) {
    console.error("Parol 8–128 belgi bo'lishi kerak");
    return 1;
  }

  try {
    const user = await createFirstAdmin({ login: login.data, name: name.data, password: pw.data });
    console.log(`Admin yaratildi: ${user.login} (${user.id})`);
    return 0;
  } catch (err) {
    if (err instanceof Error && err.message === 'ADMIN_EXISTS') {
      console.error("Bazada admin allaqachon bor. Yangi xodimni admin panel orqali qo'shing.");
      return 2;
    }
    throw err;
  }
}

const code = await main().catch((err: unknown) => {
  console.error(err);
  return 1;
});
await prisma.$disconnect();
await closeAllRedis();
process.exit(code);
