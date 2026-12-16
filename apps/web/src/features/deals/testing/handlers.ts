import type { Segment } from '@azauto/shared';
import { API, createPipelineHandlers, http, HttpResponse, makeStage, server } from '@/test';
import type { PipelineStage } from '@/app/bootQueries';
import type { BoardResponse, DealCardPage } from '../types';

// MSW yordamchilari (`@/test` ga tegilmaydi). Har handler kelgan so'rovlarni yozib boradi.

export type Seen = { url: URL; body: unknown; method: string }[];

async function record(seen: Seen, request: Request) {
  const text = request.method === 'GET' ? '' : await request.clone().text();
  seen.push({
    url: new URL(request.url),
    method: request.method,
    body: text ? JSON.parse(text) : undefined,
  });
}

/** Segment voronkasi: nomlar aniq (testda matn bo'yicha qidirish uchun). */
export function setupStages(names: string[], segment: Segment = 'RETAIL'): PipelineStage[] {
  const stages = names.map((nameUz, i) => makeStage({ segment, nameUz, position: i + 1 }));
  const other = segment === 'RETAIL' ? 'WHOLESALE' : 'RETAIL';
  server.use(
    ...createPipelineHandlers({ [segment]: stages, [other]: [] } as Record<
      Segment,
      PipelineStage[]
    >),
  );
  return stages;
}

/** `GET /deals/board`: javob funksiya bo'lsa har so'rovda chaqiriladi (URL bilan, async ham bo'ladi). */
export function mockBoard(
  board:
    BoardResponse | ((url: URL) => BoardResponse | Response | Promise<BoardResponse | Response>),
): Seen {
  const seen: Seen = [];
  server.use(
    http.get(`${API}/deals/board`, async ({ request }) => {
      await record(seen, request);
      const url = new URL(request.url);
      const r = typeof board === 'function' ? await board(url) : board;
      return r instanceof Response ? r : HttpResponse.json(r);
    }),
  );
  return seen;
}

/** `GET /deals/board/stages/:stageId` */
export function mockColumn(page: (url: URL, stageId: string) => DealCardPage): Seen {
  const seen: Seen = [];
  server.use(
    http.get(`${API}/deals/board/stages/:stageId`, async ({ request, params }) => {
      await record(seen, request);
      return HttpResponse.json(page(new URL(request.url), String(params.stageId)));
    }),
  );
  return seen;
}

type Resolver = (body: unknown, id: string) => Response | Promise<Response>;

/** Murojaat amali (`PATCH /deals/:id/stage`, `POST /deals/:id/win` …). */
export function mockDealAction(method: 'patch' | 'post', action: string, resolve: Resolver): Seen {
  const seen: Seen = [];
  const path = action ? `${API}/deals/:id/${action}` : `${API}/deals/:id`;
  server.use(
    http[method](path, async ({ request, params }) => {
      await record(seen, request);
      return resolve(seen.at(-1)!.body, String(params.id));
    }),
  );
  return seen;
}

export function mockUsers(items: Array<{ id: string; name: string; isActive?: boolean }>): Seen {
  const seen: Seen = [];
  server.use(
    http.get(`${API}/users`, async ({ request }) => {
      await record(seen, request);
      return HttpResponse.json({
        items: items.map((u) => ({ role: 'OPERATOR', isActive: true, ...u })),
        nextCursor: null,
      });
    }),
  );
  return seen;
}

export function mockCreateClient(resolve: (body: unknown) => Response): Seen {
  const seen: Seen = [];
  server.use(
    http.post(`${API}/clients`, async ({ request }) => {
      await record(seen, request);
      return resolve(seen.at(-1)!.body);
    }),
  );
  return seen;
}
