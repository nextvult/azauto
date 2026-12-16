import type { Actor } from '../../lib/actor.js';

/**
 * Global qidiruvga qo'shimcha manbalar (7.6): masalan 8-modul katalogi keyin shu yerdan ulanadi.
 * Provayder normallashtirilgan so'rovni oladi va o'z natijalarini qaytaradi; javobda `key` nomli
 * maydon bo'lib chiqadi. Xato bergan provayder javobni buzmaydi (`[]`).
 */
export interface GlobalSearchProvider {
  key: string;
  /** Ko'rish ruxsati (bo'lmasa provayder chaqirilmaydi). */
  permission?: string;
  search(i: { q: string; qn: string; actor: Actor }): Promise<unknown[]>;
}

const providers = new Map<string, GlobalSearchProvider>();
const RESERVED = new Set(['tooShort', 'clients', 'orders']);

export function registerGlobalSearchProvider(p: GlobalSearchProvider): () => void {
  if (RESERVED.has(p.key) || providers.has(p.key)) {
    throw new Error(`registerGlobalSearchProvider: "${p.key}" band`);
  }
  providers.set(p.key, p);
  return () => {
    if (providers.get(p.key) === p) providers.delete(p.key);
  };
}

export function listGlobalSearchProviders(): GlobalSearchProvider[] {
  return [...providers.values()];
}
