import { useQuery } from '@tanstack/react-query';
import { POST_CALC_DEMO } from './demo';
import { postCalcKeys } from './keys';
import type { PostCalcData } from './types';

/** Tariflar. Hozir namuna (`demo.ts`); backend moduli kelganda shu `queryFn` API ga almashadi. */
export function usePostCalcData() {
  return useQuery<PostCalcData>({
    queryKey: postCalcKeys.demo,
    queryFn: () => Promise.resolve(structuredClone(POST_CALC_DEMO)),
    staleTime: Infinity,
  });
}
