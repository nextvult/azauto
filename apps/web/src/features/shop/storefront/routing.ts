import { createContext, useContext } from 'react';

/**
 * Do'konning kichik marshrutlovchisi (F.14.1: CRM `react-router` bundle'i tortilmaydi).
 * Yo'llar `/shop-app` ostida: `''` bosh sahifa, `catalog`, `p/:id`, `cart`, `login`, `checkout`,
 * `orders`, `orders/:id`, `account`, `reconciliation`.
 */
export const SHOP_BASE_PATH = '/shop-app';

export type Location = { path: string; search: URLSearchParams };

type RouterValue = {
  location: Location;
  navigate: (to: string, opts?: { replace?: boolean }) => void;
};

export function readLocation(): Location {
  const raw = window.location.pathname;
  const rest = raw.startsWith(SHOP_BASE_PATH) ? raw.slice(SHOP_BASE_PATH.length) : raw;
  return {
    path: rest.replace(/^\/+|\/+$/g, ''),
    search: new URLSearchParams(window.location.search),
  };
}

/** `catalog?q=1` → `/shop-app/catalog?q=1`. */
export function hrefOf(to: string): string {
  return `${SHOP_BASE_PATH}/${to.replace(/^\/+/, '')}`;
}

export const RouterContext = createContext<RouterValue | null>(null);

export function useShopRouter(): RouterValue {
  const v = useContext(RouterContext);
  if (!v) throw new Error('ShopRouter yo‘q');
  return v;
}

/** `p/:id` kabi naqsh: mos kelsa parametrlar, aks holda `null`. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const a = pattern.split('/');
  const b = path.split('/');
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i += 1) {
    const p = a[i]!;
    const v = b[i]!;
    if (p.startsWith(':')) {
      if (!v) return null;
      try {
        params[p.slice(1)] = decodeURIComponent(v);
      } catch {
        return null;
      }
    } else if (p !== v) return null;
  }
  return params;
}
