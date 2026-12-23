import type { Permission, Segment } from '@azauto/shared';
import type { RouteHandle } from '@/app/router';

// F.7.3 / F.9 / F.14.4: marshrut `handle` i bo'yicha kirish tekshiruvi. Guard'lar va menyu
// (`useNavItems`) BIR xil funksiyadan foydalanadi — menyuda ko'rinadigan punkt ochiladi, va aksincha.

export type AccessContext = {
  permissions: ReadonlySet<Permission>;
  segment: Segment;
  isMobile: boolean;
};

export type AccessResult = 'ok' | 'forbidden' | 'segment' | 'desktopOnly';

/** `permission` — hammasi (AND), `anyOf` — kamida bittasi (OR). */
export function hasRoutePermission(
  handle: Pick<RouteHandle, 'permission' | 'anyOf'>,
  permissions: ReadonlySet<Permission>,
): boolean {
  const all =
    handle.permission === undefined
      ? []
      : Array.isArray(handle.permission)
        ? handle.permission
        : [handle.permission];
  if (!all.every((p) => permissions.has(p))) return false;
  if (handle.anyOf && handle.anyOf.length > 0 && !handle.anyOf.some((p) => permissions.has(p))) {
    return false;
  }
  return true;
}

export function checkAccess(handle: RouteHandle | undefined, ctx: AccessContext): AccessResult {
  if (!handle) return 'ok';
  if (!hasRoutePermission(handle, ctx.permissions)) return 'forbidden';
  if (handle.segments && !handle.segments.includes(ctx.segment)) return 'segment';
  if (handle.desktopOnly && ctx.isMobile) return 'desktopOnly';
  return 'ok';
}

/** Bir nechta moslik (ota-bola marshrutlar): birinchi muvaffaqiyatsiz natija. */
export function checkAccessAll(
  handles: ReadonlyArray<RouteHandle | undefined>,
  ctx: AccessContext,
): AccessResult {
  for (const h of handles) {
    const r = checkAccess(h, ctx);
    if (r !== 'ok') return r;
  }
  return 'ok';
}
