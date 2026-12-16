import { useQuery } from '@tanstack/react-query';
import { CATALOG_DEMO } from './demo';
import { catalogKeys } from './keys';
import type { CatalogData } from './types';

/**
 * Katalog ma'lumoti. Backend moduli hali yo'q: `queryFn` namunani qaytaradi (`demo.ts`).
 * Haqiqiy API kelganda shu yerda `catalogApi.search(...)` ga almashtiriladi.
 */
export function useCatalogData() {
  return useQuery<CatalogData>({
    queryKey: catalogKeys.data(),
    queryFn: () => Promise.resolve(structuredClone(CATALOG_DEMO)),
    staleTime: Infinity,
  });
}
