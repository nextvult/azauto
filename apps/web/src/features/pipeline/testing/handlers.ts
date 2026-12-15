import { SEGMENTS, type Segment, type StagesPutBody } from '@azauto/shared';
import type { PipelineStage } from '@/app/bootQueries';
import { http, HttpResponse } from 'msw';
import type { DistributionResponse } from '../types';

const API = '/api/v1';

function segmentOf(request: Request): Segment {
  const h = request.headers.get('X-Segment') ?? '';
  return (SEGMENTS as readonly string[]).includes(h) ? (h as Segment) : 'RETAIL';
}

export type StagesCall = { segment: Segment; body: StagesPutBody };

/** Holatli voronka serveri: PUT butun ro'yxatni almashtiradi (id berilmaganlarga yangi id). */
export function createStagesServer(
  initial: Record<Segment, PipelineStage[]>,
  opts: { putError?: () => Response | null } = {},
) {
  const state = { ...initial };
  const calls: StagesCall[] = [];
  const gets: Segment[] = [];
  const handlers = [
    http.get(`${API}/pipeline/stages`, ({ request }) => {
      const segment = segmentOf(request);
      gets.push(segment);
      return HttpResponse.json({ items: state[segment] });
    }),
    http.put(`${API}/pipeline/stages`, async ({ request }) => {
      const segment = segmentOf(request);
      const body = (await request.json()) as StagesPutBody;
      calls.push({ segment, body });
      const err = opts.putError?.();
      if (err) return err;
      state[segment] = body.stages.map((s, i) => ({
        id: s.id ?? crypto.randomUUID(),
        segment,
        position: i + 1,
        nameUz: s.nameUz,
        nameRu: s.nameRu ?? null,
        color: s.color,
        role: s.role ?? null,
      }));
      return HttpResponse.json({ items: state[segment] });
    }),
  ];
  return { handlers, calls, gets, state };
}

export type DistributionCall = { segment: Segment; body: unknown };

export function createDistributionServer(
  initial: Record<Segment, DistributionResponse>,
  opts: { putError?: () => Response | null } = {},
) {
  const state = { ...initial };
  const calls: DistributionCall[] = [];
  const gets: Segment[] = [];
  const handlers = [
    http.get(`${API}/distribution`, ({ request }) => {
      const segment = segmentOf(request);
      gets.push(segment);
      return HttpResponse.json(state[segment]);
    }),
    http.put(`${API}/distribution`, async ({ request }) => {
      const segment = segmentOf(request);
      const body = (await request.json()) as {
        mode: DistributionResponse['mode'];
        members: Array<{ userId: string; receivesLeads: boolean }>;
      };
      calls.push({ segment, body });
      const err = opts.putError?.();
      if (err) return err;
      const cur = state[segment];
      state[segment] = {
        ...cur,
        mode: body.mode,
        version: cur.version + 1,
        members: cur.members.map((m) => ({
          ...m,
          receivesLeads:
            body.members.find((b) => b.userId === m.userId)?.receivesLeads ?? m.receivesLeads,
        })),
      };
      return HttpResponse.json(state[segment]);
    }),
  ];
  return { handlers, calls, gets, state };
}
