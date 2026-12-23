import type { ShopCart } from '@azauto/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { storage, type ShopCartLine } from '@/lib/storage';
import { fetchCart, putCart } from './api';
import { shopfrontKeys } from './keys';

/**
 * Savatcha (8.3.4): mehmonniki qurilmada (`lib/storage`), kirgan mijozniki serverda
 * (`PUT /shop/cart` butun ro'yxatni almashtiradi). Kirgach mehmon savatchasi serverdagiga qo'shiladi.
 */

export const MAX_QTY = 999;
export const MAX_LINES = 100;

// --- Mehmon savatchasi ---

const listeners = new Set<() => void>();
let snapshot: ShopCartLine[] | null = null;

function readGuest(): ShopCartLine[] {
  snapshot ??= storage.get('shopCart') ?? [];
  return snapshot;
}

function writeGuest(lines: ShopCartLine[]): void {
  snapshot = lines;
  if (lines.length) storage.set('shopCart', lines);
  else storage.remove('shopCart');
  for (const l of [...listeners]) l();
}

const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};

export function getGuestCart(): ShopCartLine[] {
  return readGuest();
}

export function clearGuestCart(): void {
  writeGuest([]);
}

/** Bir xil tovar yig'iladi, son 1–999, ≤ 100 qator (backend qoidasi bilan bir xil). */
export function mergeLines(lines: readonly ShopCartLine[]): ShopCartLine[] {
  const m = new Map<string, number>();
  for (const l of lines) m.set(l.productId, Math.min(MAX_QTY, (m.get(l.productId) ?? 0) + l.qty));
  return [...m]
    .filter(([, qty]) => qty >= 1)
    .slice(0, MAX_LINES)
    .map(([productId, qty]) => ({ productId, qty }));
}

function setQty(lines: readonly ShopCartLine[], productId: string, qty: number): ShopCartLine[] {
  const q = Math.min(MAX_QTY, Math.max(0, Math.floor(qty)));
  const rest = lines.filter((l) => l.productId !== productId);
  if (q === 0) return rest;
  const i = lines.findIndex((l) => l.productId === productId);
  const next = [...rest];
  next.splice(i < 0 ? next.length : i, 0, { productId, qty: q });
  return next.slice(0, MAX_LINES);
}

const serverLines = (c: ShopCart | undefined): ShopCartLine[] =>
  (c?.items ?? []).map((i) => ({ productId: i.id, qty: i.qty }));

/** Kirgandan keyin: mehmon savatchasi bo'sh bo'lmasa serverdagiga qo'shiladi va tozalanadi. */
export async function mergeGuestCartAfterLogin(): Promise<ShopCart | null> {
  const guest = readGuest();
  if (!guest.length) return null;
  const current = await fetchCart();
  const merged = await putCart(mergeLines([...serverLines(current), ...guest]));
  clearGuestCart();
  return merged;
}

export type CartApi = {
  /** Qator: tovar va son (mehmon — faqat id/son, server — narx bilan). */
  lines: ShopCartLine[];
  server: ShopCart | undefined;
  isPending: boolean;
  count: number;
  add: (productId: string, qty?: number) => Promise<void>;
  setQuantity: (productId: string, qty: number) => Promise<void>;
  saving: boolean;
};

export function useCart(signedIn: boolean): CartApi {
  const qc = useQueryClient();
  const guest = useSyncExternalStore(subscribe, readGuest, readGuest);
  const cart = useQuery({
    queryKey: shopfrontKeys.cart,
    queryFn: ({ signal }) => fetchCart(signal),
    enabled: signedIn,
  });
  const save = useMutation({
    mutationFn: putCart,
    onSuccess: (c) => qc.setQueryData(shopfrontKeys.cart, c),
  });
  const lines = signedIn ? serverLines(cart.data) : guest;

  const apply = useCallback(
    async (next: ShopCartLine[]) => {
      if (signedIn) await save.mutateAsync(next);
      else writeGuest(next);
    },
    [save, signedIn],
  );

  return {
    lines,
    server: signedIn ? cart.data : undefined,
    isPending: signedIn && cart.isPending,
    count: lines.reduce((n, l) => n + l.qty, 0),
    saving: save.isPending,
    add: (productId, qty = 1) =>
      apply(mergeLines([...lines, { productId, qty: Math.max(1, Math.floor(qty)) }])),
    setQuantity: (productId, qty) => apply(setQty(lines, productId, qty)),
  };
}

/** Testlar uchun. */
export function resetForTests(): void {
  snapshot = null;
  listeners.clear();
}
