import { setupServer } from 'msw/node';
import { handlers } from './handlers';

/** MSW serveri (F.15.0.2). `setup.ts` `onUnhandledRequest: 'error'` bilan ishga tushiradi. */
export const server = setupServer(...handlers);
