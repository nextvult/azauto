import type { Segment } from '@azauto/shared';
import { auditKeys, cleanParams } from '@/api/keys';
import type { InterventionListFilters } from './interventions';

// Umumiy `auditKeys` (@/api/keys) qayta eksport qilinadi; feature'ga xos kalitlar shu yerda.
export { auditKeys };

/** Xodimlar ro'yxati (xodim nomi va filtr uchun). `auditKeys.all` ostida: jurnalni bekor qilish uni ham oladi. */
export const auditActorKeys = {
  all: [...auditKeys.all, 'actors'] as const,
};

/**
 * Aralashuvlar jurnali (`GET /interventions`). Segment key'da: mijoz nomi joriy segment bo'yicha
 * keladi (F.9.5), admin bo'limni almashtirganda eski kesh ko'rinmasin.
 */
export const interventionKeys = {
  all: ['interventions'] as const,
  list: (segment: Segment, f: InterventionListFilters) =>
    ['interventions', segment, 'list', cleanParams(f)] as const,
};
