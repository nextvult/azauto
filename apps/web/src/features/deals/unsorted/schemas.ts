import { clientAssignBody } from '@azauto/shared';
import { z } from 'zod';

/**
 * Tayinlash formasi (F.8.6): xodim tanlanadi, sabab majburiy (1–500). Sabab qoidasi shared'dagi
 * `clientAssignBody` dan olinadi (qayta yozilmaydi); xodim bu yerda majburiy (null — «mas'ulsiz»
 * navbatda ma'nosiz).
 */
export const assignForm = z.object({
  ownerId: z.uuid(),
  reason: clientAssignBody.shape.reason,
});
export type AssignFormInput = z.input<typeof assignForm>;
export type AssignFormValues = z.output<typeof assignForm>;
