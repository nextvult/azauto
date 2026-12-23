import type { Permission, Segment } from '@azauto/shared';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useLocation, useMatches, useNavigate } from 'react-router';
import { checkAccess, checkAccessAll, type AccessResult } from '@/app/guards/access';
import { DesktopOnlyPage } from '@/app/pages/DesktopOnlyPage';
import { ForbiddenPage } from '@/app/pages/ForbiddenPage';
import { SegmentUnavailablePage } from '@/app/pages/SegmentUnavailablePage';
import type { RouteHandle } from '@/app/router';
import { useSegment } from '@/app/segmentStore';
import { useAuthStore } from '@/auth/authStore';
import { useIsMobile } from '@/lib/useIsMobile';
import { SkeletonPage } from '@/ui';
import { consumeKeepRoute, isKeepRoutePending } from './keepRoute';

// F.7.3: ruxsat yo'q bo'lsa «Ruxsat yo'q» sahifasi KO'RSATILADI, URL o'zgarmaydi (redirect yo'q):
// xodim manzilni ko'radi va adminga aytishi mumkin. Segment va telefon cheklovi ham shunday.

function useAccessContext(): {
  permissions: ReadonlySet<Permission>;
  segment: Segment;
  isMobile: boolean;
} {
  const permissions = useAuthStore((s) => s.permissions);
  const segment = useSegment();
  const isMobile = useIsMobile();
  return { permissions, segment, isMobile };
}

function renderResult(result: AccessResult, children: ReactNode): ReactNode {
  switch (result) {
    case 'forbidden':
      return <ForbiddenPage />;
    case 'segment':
      return <SegmentUnavailablePage />;
    case 'desktopOnly':
      return <DesktopOnlyPage />;
    default:
      return children;
  }
}

/** Marshrut zanjiridagi eng ichki `handle.listPath` (`:id` sahifa ro'yxati). */
function listPathOf(matches: ReturnType<typeof useMatches>): string | undefined {
  return [...matches]
    .reverse()
    .map((m) => (m.handle as RouteHandle | undefined)?.listPath)
    .find((p): p is string => typeof p === 'string');
}

/**
 * F.9.5.3 poygasi: segment almashgan zahoti `:id` sahifa (masalan `/inbox/:id` chat) yangi segment
 * bilan bir marta chizilib, ro'yxatga qaytish (`SegmentListRedirect`, effekt va lazy chunk)
 * kelguncha boshqa segment yozuvini so'rab yuborardi (`GET /conversations/:id` → 404). Sahifa qaysi
 * segmentda ochilganini eslaymiz: segment almashsa va qolish istisnosi (`keepRoute`) bo'lmasa,
 * yo'naltirish tugaguncha sahifa o'rnida skelet turadi.
 */
function useStaleSegmentPage(listPath: string | undefined, segment: Segment): boolean {
  const { pathname } = useLocation();
  const [opened, setOpened] = useState({ pathname, segment });
  let current = opened;
  if (
    opened.pathname !== pathname ||
    (opened.segment !== segment && (!listPath || isKeepRoutePending()))
  ) {
    current = { pathname, segment };
    setOpened(current);
  }
  return listPath !== undefined && current.segment !== segment;
}

/** Joriy marshrut zanjiridagi hamma `handle` lar bo'yicha (Shell ichida, `<Outlet/>` atrofida). */
export function RouteGuards({ children }: { children: ReactNode }): ReactNode {
  const matches = useMatches();
  const ctx = useAccessContext();
  const stale = useStaleSegmentPage(listPathOf(matches), ctx.segment);
  if (stale) return <SkeletonPage />;
  const handles = matches.map((m) => m.handle as RouteHandle | undefined);
  return renderResult(checkAccessAll(handles, ctx), children);
}

/** `permission` — AND, `anyOf` — OR (F.7.3). Sahifa ichidagi bo'lim uchun ham ishlatsa bo'ladi. */
export function RequirePermission(props: {
  permission?: Permission | Permission[];
  anyOf?: Permission[];
  children: ReactNode;
}): ReactNode {
  const ctx = useAccessContext();
  const handle: RouteHandle = {};
  if (props.permission !== undefined) handle.permission = props.permission;
  if (props.anyOf !== undefined) handle.anyOf = props.anyOf;
  return renderResult(checkAccess(handle, ctx), props.children);
}

export function RequireSegment(props: { segments: Segment[]; children: ReactNode }): ReactNode {
  const ctx = useAccessContext();
  return renderResult(checkAccess({ segments: props.segments }, ctx), props.children);
}

/** F.14.4: telefonda «Bu bo'lim faqat kompyuterda». */
export function RequireDesktop({ children }: { children: ReactNode }): ReactNode {
  const ctx = useAccessContext();
  return renderResult(checkAccess({ desktopOnly: true }, ctx), children);
}

/**
 * F.9.5.3: segment almashtirilganda marshrut ichidagi `:id` sahifa ro'yxatga qaytariladi —
 * boshqa segmentdagi yozuv ochiq qolmasin. Ro'yxat yo'li `handle.listPath` da.
 */
export function SegmentListRedirect(): null {
  const segment = useSegment();
  const matches = useMatches();
  const navigate = useNavigate();
  const prev = useRef(segment);
  const listPath = listPathOf(matches);

  useEffect(() => {
    if (prev.current === segment) return;
    prev.current = segment;
    if (consumeKeepRoute()) return;
    if (listPath) void navigate(listPath, { replace: true });
  }, [segment, listPath, navigate]);
  return null;
}
