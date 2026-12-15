import type { Segment } from '@azauto/shared';
import { pipelineKeys } from '@/api/keys';

// Umumiy `pipelineKeys` (@/api/keys) qayta eksport qilinadi; feature'ga xos kalitlar shu yerda.
export { pipelineKeys };

/** Taqsimlash sozlamasi segmentga bog'liq (F.5.2): key'da segment bor. */
export const distributionKeys = {
  all: (segment: Segment) => ['distribution', segment] as const,
};

/** Optimistik yangilanishlar navbati (bir vaqtda bitta PUT) uchun mutatsiya kaliti. */
export const distributionMutationKey = (segment: Segment) =>
  ['distribution', segment, 'save'] as const;
