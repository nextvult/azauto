import { DEFAULT_AUTO_TASK_KINDS, type AutoTaskKindDef } from '@azauto/shared';

/**
 * Avtomatik vazifa turlari registri (3.4.1, S.4.4). Standart turlar shu yerda ro'yxatdan o'tadi;
 * 6-modul yangi tur qo'shsa `registerAutoTaskKind` ni chaqiradi.
 */
const kinds = new Map<string, AutoTaskKindDef>();

export function registerAutoTaskKind(def: AutoTaskKindDef): void {
  if (!/^[A-Z][A-Z0-9_]{1,49}$/.test(def.code)) {
    throw new Error(`registerAutoTaskKind: kod UPPER_SNAKE bo'lishi kerak (${def.code})`);
  }
  kinds.set(def.code, Object.freeze({ ...def }));
}

for (const def of DEFAULT_AUTO_TASK_KINDS) registerAutoTaskKind(def);

export function getAutoTaskKind(code: string | null | undefined): AutoTaskKindDef | undefined {
  return code ? kinds.get(code) : undefined;
}

/** Ro'yxatda yo'q `kind` — dasturchi xatosi (3.4.1), API xatosi emas. */
export function requireAutoTaskKind(code: string): AutoTaskKindDef {
  const def = kinds.get(code);
  if (!def) throw new Error(`Avtomatik vazifa turi ro'yxatda yo'q: ${code}`);
  return def;
}

export function listAutoTaskKinds(): AutoTaskKindDef[] {
  return [...kinds.values()];
}

/** «Qo'ng'iroq vazifasi»: faqat gaplashilgan qo'ng'iroq yopadi (3.12.2: birlashtirishda ustun). */
export function isCallTask(autoKind: string | null | undefined, closeOnlyByCall: boolean): boolean {
  return closeOnlyByCall || getAutoTaskKind(autoKind)?.closeOn === 'CALL_ONLY';
}
