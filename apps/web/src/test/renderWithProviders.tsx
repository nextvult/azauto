/**
 * F.15.0.3: komponent/integratsiya testlari uchun to'liq provayderlar.
 * - yangi QueryClient (`retry: false`, `gcTime: Infinity`) — ilova ham shu nusxani ko'radi (`setQueryClient`);
 * - data router (`createMemoryRouter`) — `useMatches`, `handle` va navigatsiya ishlaydi;
 * - i18n (uz, sinxron), auth holati, segment, soxta socket, Toaster.
 * `user: null` — kirmagan (anonymous); berilmasa `makeUser()` (operator); `permissions` ustiga yoziladi.
 */
import type { Permission, Segment } from '@azauto/shared';
import type { QueryClient } from '@tanstack/react-query';
import { QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { createMemoryRouter, type RouteObject } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { setLocaleProvider, setSegmentProvider } from '@/api/client';
import { setQueryClient } from '@/api/queryClient';
import { SessionEffects } from '@/app/providers';
import { resetPreferences } from '@/app/preferences';
import { routes as appRoutes } from '@/app/router';
import { getCurrentSegment, resetSegmentStore } from '@/app/segmentStore';
import { clearSession, setSession, type AuthUser } from '@/auth/authStore';
import { setNavigate } from '@/auth/session';
import { i18n } from '@/i18n';
import { setSocketFactory, type AppSocket } from '@/realtime/socket';
import { Toaster } from '@/ui';
import { makeAccessToken, makeUser } from './factories';
import { createMockSocket, type MockSocket } from './mockSocket';
import { createTestQueryClient } from './queryClient';
import { TestI18n } from './TestI18n';

export type RenderOptions = {
  /** Boshlang'ich URL (standart `/`). */
  route?: string;
  user?: AuthUser | null;
  permissions?: Permission[];
  /** Admin tanlagan segment (storage'ga ham yoziladi); `user` berilmasa standart xodimning segmenti ham. */
  segment?: Segment;
  socket?: MockSocket;
  queryClient?: QueryClient;
  /**
   * Qo'shimcha (shartnomadan tashqari, ixtiyoriy): `ui` qaysi marshrut naqshida turadi
   * (`/clients/:id` — `useParams` uchun). Standart `*`.
   */
  path?: string;
};

export type RenderWithProvidersResult = RenderResult & {
  queryClient: QueryClient;
  socket: MockSocket;
  user: UserEvent;
  /** Qo'shimcha: joriy manzilni tekshirish uchun (`router.state.location.pathname`). */
  router: ReturnType<typeof createMemoryRouter>;
};

function prepare(o: RenderOptions): { queryClient: QueryClient; socket: MockSocket } {
  if (o.segment) {
    // Admin tanlovi shu brauzerda eslab qolingandek (F.9.2).
    resetSegmentStore(o.segment);
  } else {
    resetSegmentStore();
  }
  resetPreferences();

  const queryClient = o.queryClient ?? createTestQueryClient();
  setQueryClient(queryClient);

  const socket = o.socket ?? createMockSocket();
  setSocketFactory(() => socket as unknown as AppSocket);

  setSegmentProvider(getCurrentSegment);
  setLocaleProvider(() => i18n.resolvedLanguage ?? 'uz');

  if (o.user === null) {
    clearSession();
  } else {
    const base = o.user ?? makeUser(o.segment ? { segment: o.segment } : {});
    const user = o.permissions ? { ...base, permissions: o.permissions } : base;
    setSession({ accessToken: makeAccessToken(), user });
  }
  return { queryClient, socket };
}

function mount(
  router: ReturnType<typeof createMemoryRouter>,
  queryClient: QueryClient,
  socket: MockSocket,
): RenderWithProvidersResult {
  setNavigate((to, opts) => void router.navigate(to, opts));
  const user = userEvent.setup();
  const result = render(
    <QueryClientProvider client={queryClient}>
      <TestI18n>
        {/* Ilovadagidek: authenticated bo'lsa socket ulanadi va boot so'rovlari ketadi. */}
        <SessionEffects />
        <RouterProvider router={router} />
        <Toaster />
      </TestI18n>
    </QueryClientProvider>,
  );
  return { ...result, queryClient, socket, user, router };
}

export function renderWithProviders(
  ui: ReactElement,
  o: RenderOptions = {},
): RenderWithProvidersResult {
  return renderRoutes([{ path: o.path ?? '*', element: ui }], o);
}

/**
 * Qo'shimcha: berilgan marshrutlar daraxti bilan (masalan Shell + sinov sahifasi + `handle`).
 */
export function renderRoutes(
  routeTree: RouteObject[],
  o: RenderOptions = {},
): RenderWithProvidersResult {
  const { queryClient, socket } = prepare(o);
  const router = createMemoryRouter(routeTree, { initialEntries: [o.route ?? '/'] });
  return mount(router, queryClient, socket);
}

/**
 * Qo'shimcha: butun ilova marshrutlari (Shell, guard'lar, menyu) bilan — app darajasidagi
 * integratsiya testlari uchun. `booting` darvozasi bu yerda yo'q (auth holati oldindan qo'yiladi).
 */
export function renderApp(o: RenderOptions = {}): RenderWithProvidersResult {
  return renderRoutes(appRoutes, o);
}
