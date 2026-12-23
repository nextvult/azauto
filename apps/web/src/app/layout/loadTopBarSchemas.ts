/** `topBarSchemas.ts` ni bir marta dinamik yuklaydi (F.16.9 — boshlang'ich bundle byudjeti). */
import type * as TopBarSchemas from './topBarSchemas';

let pending: Promise<typeof TopBarSchemas> | undefined;

export function loadTopBarSchemas(): Promise<typeof TopBarSchemas> {
  pending ??= import('./topBarSchemas');
  return pending;
}
