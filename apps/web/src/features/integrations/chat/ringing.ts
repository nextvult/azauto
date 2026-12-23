import { useSyncExternalStore } from 'react';

// Jiringlayotgan qo'ng'iroqlar (manba 06-1.2, tz/11 9.10.3): `telephony.ringing` bilan qo'shiladi,
// `telephony.ring_ended` yoki 2 daqiqadan keyin o'chadi; ✕ bosilgani shu qo'ng'iroq uchun qayta
// chiqmaydi. Hech qayerda saqlanmaydi (faqat xotirada).

export type RingingCall = {
  callId: string;
  phone: string;
  clientId: string | null;
  clientName: string | null;
  at: number;
};

const TTL_MS = 120_000;
let calls: RingingCall[] = [];
const dismissed = new Set<string>();
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

function emit(): void {
  for (const l of [...listeners]) l();
}

export function ringStarted(p: unknown): void {
  const o = (p ?? {}) as Record<string, unknown>;
  if (typeof o.callId !== 'string' || typeof o.phone !== 'string') return;
  const callId = o.callId;
  if (dismissed.has(callId) || calls.some((c) => c.callId === callId)) return;
  calls = [
    ...calls,
    {
      callId,
      phone: o.phone,
      clientId: typeof o.clientId === 'string' ? o.clientId : null,
      clientName: typeof o.clientName === 'string' ? o.clientName : null,
      at: Date.now(),
    },
  ];
  timers.set(
    callId,
    setTimeout(() => ringEnded({ callId }), TTL_MS),
  );
  emit();
}

export function ringEnded(p: unknown): void {
  const callId = (p as { callId?: unknown } | null)?.callId;
  if (typeof callId !== 'string') return;
  clearTimeout(timers.get(callId));
  timers.delete(callId);
  const next = calls.filter((c) => c.callId !== callId);
  if (next.length === calls.length) return;
  calls = next;
  emit();
}

export function dismissRing(callId: string): void {
  dismissed.add(callId);
  ringEnded({ callId });
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const get = () => calls;

/** Birinchi jiringlayotgan qo'ng'iroq (bir nechta bo'lsa birinchisi, manba 1.2). */
export function useRingingCall(): RingingCall | null {
  return useSyncExternalStore(subscribe, get, get)[0] ?? null;
}

/** Chiqishda va testlarda. */
export function resetRinging(): void {
  for (const t of timers.values()) clearTimeout(t);
  timers.clear();
  dismissed.clear();
  calls = [];
  emit();
}
