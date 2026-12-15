import type { PipelineStage } from '@/app/bootQueries';

/** F.12.1: bosqich nomi joriy tilda; ruscha bo'sh bo'lsa o'zbekcha (1.3.4). */
export function stageLabel(stage: Pick<PipelineStage, 'nameUz' | 'nameRu'>, lang: string): string {
  return lang.startsWith('ru') && stage.nameRu ? stage.nameRu : stage.nameUz;
}
