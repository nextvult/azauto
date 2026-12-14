import argon2 from 'argon2';

/** Argon2id, OWASP parametrlari (0.5.3). */
const OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, OPTIONS);
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHash: Promise<string> | null = null;

/**
 * Xodim topilmaganda ham bir xil vaqt sarflash uchun soxta tekshiruv (0.6.3, 3-qadam):
 * javob vaqtidan login borligini bilib bo'lmaydi.
 */
export async function verifyDummy(password: string): Promise<false> {
  dummyHash ??= hashPassword('azauto-dummy-password-for-timing');
  await verifyPassword(await dummyHash, password);
  return false;
}
