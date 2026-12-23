import { DISTRIBUTION_MODES, SEGMENTS } from '@azauto/shared';
import { z } from 'zod';

// Javob sxemalari VAQTINCHA shu yerda (`packages/shared` da javob sxemalari yo'q, docs/frontend-sorovlar.md №1).
// Shakl `apps/api/src/modules/distribution/distribution.service.ts` dagi `getDistribution` dan aynan.
// `PipelineStage` turi `@/app/bootQueries` da (umumiy).

/** `GET /distribution` va `PUT /distribution` javobi (har a'zoda `name` va `onShiftNow` ham bor). */
export const distributionMember = z.object({
  userId: z.string(),
  receivesLeads: z.boolean(),
  name: z.string().nullable(),
  onShiftNow: z.boolean(),
});
export type DistributionMember = z.infer<typeof distributionMember>;

export const distributionResponse = z.object({
  segment: z.enum(SEGMENTS),
  mode: z.enum(DISTRIBUTION_MODES),
  lastAssignedUserId: z.string().nullable(),
  version: z.number().int(),
  members: z.array(distributionMember),
});
export type DistributionResponse = z.infer<typeof distributionResponse>;
