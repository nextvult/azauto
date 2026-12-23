import { useQuery } from '@tanstack/react-query';
import { PRODUCTS_DEMO } from './demo';
import { productKeys } from './keys';
import type { ProductsData } from './types';

/**
 * Tovar bazasi. Backend (1C) moduli hali yo'q: `queryFn` namunani qaytaradi (`demo.ts`).
 * Haqiqiy API kelganda shu yerda `productsApi.list(...)` ga almashtiriladi.
 */
export function useProductsData() {
  return useQuery<ProductsData>({
    queryKey: productKeys.data(),
    queryFn: () => Promise.resolve(structuredClone(PRODUCTS_DEMO)),
    staleTime: Infinity,
  });
}
