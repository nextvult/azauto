import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { authKeys, pipelineKeys } from '@/api/keys';
import { clearSession, setSession, useAuthStore } from '@/auth/authStore';
import {
  API,
  createPipelineHandlers,
  createTestQueryClient,
  defaultStages,
  http,
  HttpResponse,
  makeAccessToken,
  makeAdmin,
  makeCustomField,
  makeUser,
  server,
} from '@/test';
import {
  useCustomFieldsQuery,
  useMeQuery,
  usePipelineStagesQuery,
  usePublicSettingsQuery,
} from './bootQueries';

function setup() {
  const client = createTestQueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return { client, wrapper };
}

function signIn(user = makeUser()) {
  setSession({ accessToken: makeAccessToken(), user });
  return user;
}

describe('bootQueries (F.4.4.3)', () => {
  it('T10: useMeQuery /auth/me ni oladi va authStore ruxsatlarini yangilaydi (F.7.1)', async () => {
    const stale = signIn(makeUser({ role: 'OPERATOR', permissions: [] }));
    const fresh = makeAdmin({ id: stale.id });
    server.use(http.get(`${API}/auth/me`, () => HttpResponse.json(fresh)));
    const { wrapper } = setup();
    const { result } = renderHook(() => useMeQuery(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(fresh));
    await waitFor(() => expect(useAuthStore.getState().user?.role).toBe('ADMIN'));
    expect(useAuthStore.getState().permissions.has('segment.switch')).toBe(true);
  });

  it("T10: authenticated bo'lmasa hech qaysi boot so'rovi yuborilmaydi", async () => {
    clearSession();
    const hits: string[] = [];
    server.use(
      http.get(`${API}/*`, ({ request }) => {
        hits.push(new URL(request.url).pathname);
        return HttpResponse.json({});
      }),
    );
    const { wrapper } = setup();
    renderHook(
      () => {
        useMeQuery();
        usePublicSettingsQuery();
        usePipelineStagesQuery('RETAIL');
        useCustomFieldsQuery();
      },
      { wrapper },
    );
    await new Promise((r) => setTimeout(r, 50));
    expect(hits).toEqual([]);
  });

  it('T10: usePublicSettingsQuery /settings/public javobini beradi', async () => {
    signIn();
    const { wrapper } = setup();
    const { result } = renderHook(() => usePublicSettingsQuery(), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeTypeOf('object');
  });

  it('T12: usePipelineStagesQuery items ni ochadi; segment key ichida, X-Segment shu segmentniki', async () => {
    signIn(makeAdmin());
    const retail = defaultStages('RETAIL');
    server.use(
      ...createPipelineHandlers({ RETAIL: retail, WHOLESALE: defaultStages('WHOLESALE') }),
    );
    const { wrapper, client } = setup();
    const { result, rerender } = renderHook(
      ({ s }: { s: 'RETAIL' | 'WHOLESALE' }) => usePipelineStagesQuery(s),
      { wrapper, initialProps: { s: 'RETAIL' as 'RETAIL' | 'WHOLESALE' } },
    );
    await waitFor(() => expect(result.current.data).toEqual(retail));
    expect(result.current.data?.every((s) => s.segment === 'RETAIL')).toBe(true);

    rerender({ s: 'WHOLESALE' });
    await waitFor(() => expect(result.current.data?.[0]?.segment).toBe('WHOLESALE'));
    // eski segment keshi saqlanib qoladi
    expect(client.getQueryData(pipelineKeys.stages('RETAIL'))).toBeDefined();
    expect(client.getQueryData(pipelineKeys.stages('WHOLESALE'))).toBeDefined();
  });

  it("T10: useCustomFieldsQuery ?all=true bilan so'raydi va items ni ochadi", async () => {
    signIn();
    const items = [makeCustomField({ segment: 'WHOLESALE' }), makeCustomField({ segment: null })];
    let allParam: string | null = null;
    server.use(
      http.get(`${API}/custom-fields`, ({ request }) => {
        allParam = new URL(request.url).searchParams.get('all');
        return HttpResponse.json({ items });
      }),
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => useCustomFieldsQuery(), { wrapper });
    await waitFor(() => expect(result.current.data).toEqual(items));
    expect(allParam).toBe('true');
  });

  it("T10: staleTime 5 daqiqa — ikkinchi hook qayta so'ramaydi", async () => {
    signIn();
    let calls = 0;
    server.use(
      http.get(`${API}/auth/me`, () => {
        calls++;
        return HttpResponse.json(makeUser());
      }),
    );
    const { wrapper, client } = setup();
    const first = renderHook(() => useMeQuery(), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    renderHook(() => useMeQuery(), { wrapper });
    await new Promise((r) => setTimeout(r, 30));
    expect(calls).toBe(1);
    expect(client.getQueryState(authKeys.me)?.dataUpdatedAt).toBeGreaterThan(0);
  });
});
