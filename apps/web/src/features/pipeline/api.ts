import {
  distributionPutBody,
  stagesPutBody,
  type DistributionPutBody,
  type Segment,
  type StagesPutBody,
} from '@azauto/shared';
import { api } from '@/api/client';
import type { PipelineStage } from '@/app/bootQueries';
import { distributionResponse, type DistributionResponse } from './types';

// F.4.6: tana yuborishdan oldin shared sxema bilan `parse` qilinadi.
// Sozlamalar sahifasi yuqori panel segmentidan mustaqil: `segment` har so'rovga aniq beriladi (F.9.5.6).

export async function putStages(segment: Segment, input: StagesPutBody): Promise<PipelineStage[]> {
  const res = await api.put<{ items: PipelineStage[] }>('/pipeline/stages', {
    body: stagesPutBody.parse(input),
    segment,
  });
  return res.items;
}

export function getDistribution(segment: Segment, signal?: AbortSignal) {
  return api.get<DistributionResponse>('/distribution', {
    segment,
    signal,
    schema: distributionResponse,
  });
}

export function putDistribution(segment: Segment, input: DistributionPutBody) {
  return api.put<DistributionResponse>('/distribution', {
    body: distributionPutBody.parse(input),
    segment,
    schema: distributionResponse,
  });
}
