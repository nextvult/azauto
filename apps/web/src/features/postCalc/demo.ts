import type { PostCalcData } from './types';

/**
 * Namuna tariflar (maket `08-pochta.html`). Backendda pochta tariflari moduli hali yo'q:
 * haqiqiy API kelganda faqat `queries.ts` dagi `queryFn` almashadi.
 */
export const POST_CALC_DEMO: PostCalcData = {
  tariffs: [
    { from: 0, to: 0.5, price: 25000 },
    { from: 0.5, to: 1, price: 30000 },
    { from: 1, to: 2, price: 38000 },
    { from: 2, to: 3, price: 46000 },
    { from: 3, to: 5, price: 58000 },
    { from: 5, to: 10, price: 85000 },
    { from: 10, to: 30, price: 140000 },
  ],
  quickWeights: [0.5, 1, 2, 3, 5, 10],
  initialWeight: 1.8,
  deliveryTerm: { uz: '24 soatda eshikkacha', ru: 'За 24 часа до двери' },
};
