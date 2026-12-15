import { SEGMENTS, STAGE_ROLES, type Segment } from '@azauto/shared';
import { http, HttpResponse } from 'msw';
import { API } from '../api';
import { pipelineStagesResponse, type PipelineStage } from '../contracts';
import { makeStage } from '../factories';

/** Har segment uchun standart voronka (seed kabi: rolli 5 bosqich). */
export function defaultStages(segment: Segment): PipelineStage[] {
  return STAGE_ROLES.map((role, i) => makeStage({ segment, role, position: i + 1 }));
}

/** `X-Segment` sarlavhasi bo'yicha javob (server ham shunday qiladi, F.9.3). */
export function createPipelineHandlers(
  stages: Record<Segment, PipelineStage[]> = {
    RETAIL: defaultStages('RETAIL'),
    WHOLESALE: defaultStages('WHOLESALE'),
  },
) {
  return [
    http.get(`${API}/pipeline/stages`, ({ request }) => {
      const h = request.headers.get('X-Segment');
      const seg: Segment = (SEGMENTS as readonly string[]).includes(h ?? '')
        ? (h as Segment)
        : 'RETAIL';
      return HttpResponse.json(pipelineStagesResponse.parse({ items: stages[seg] }));
    }),
  ];
}

export const pipelineHandlers = createPipelineHandlers();
