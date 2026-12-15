// F.6.2: `client.*` hodisalari → mijozlar ro'yxati, sanoq va savat keshi (standart: bekor qilish).
// Karta (`detail`) keshi — `card/realtime.ts` (F4-Karta): `client.assigned` da `detail` bekor
// qilish va `client.merged` da ikkinchi kartani o'chirish o'sha yerda; bu yerda takrorlanmaydi.
import { SEGMENTS, type Segment } from '@azauto/shared';
import { useAuthStore } from '@/auth/authStore';
import { i18n } from '@/i18n';
import { registerRealtimeHandlers, type RealtimeContext } from '@/realtime/registry';
import { toast } from '@/ui';
import { clientKeys } from './keys';

/**
 * Ro'yxat qatorida ko'rinadigan (yoki tab/qidiruvga ta'sir qiladigan) maydonlar (1.13.1).
 * `client.updated.fields` shulardan birini o'z ichiga olsa ro'yxat bekor qilinadi.
 */
export const LIST_FIELDS: ReadonlySet<string> = new Set([
  'name',
  'phones',
  'region',
  'avatarUrl',
  'telegramUsername',
  'vehicles',
  'ownerId',
  'purchasesCount',
  'purchasesSumUzs',
  'lastMessageAt',
  'lastInboundChannel',
]);

/** Hodisada segment bo'lmasa (merge, eski payload) ikkala segment keshi ham bekor qilinadi. */
function segmentsOf(segment: Segment | undefined): readonly Segment[] {
  return segment ? [segment] : SEGMENTS;
}

/** `clientKeys.all(s)` prefiksi ro'yxat, sanoq va savatni qamraydi (F.5.2.1). */
function invalidateLists(ctx: RealtimeContext, segments: readonly Segment[]): void {
  for (const s of segments) ctx.invalidate(clientKeys.all(s));
}

export function registerClientsRealtime(): () => void {
  return registerRealtimeHandlers({
    'client.created': ({ segment }, ctx) => invalidateLists(ctx, segmentsOf(segment)),

    'client.updated': ({ fields, segment }, ctx) => {
      if (fields.some((f) => LIST_FIELDS.has(f))) invalidateLists(ctx, segmentsOf(segment));
    },

    'client.assigned': ({ clientIds, to, segment }, ctx) => {
      invalidateLists(ctx, segmentsOf(segment));
      const me = useAuthStore.getState().user?.id;
      if (to && me && to === me) {
        toast.info(i18n.t('clients:realtime.assignedToMe', { count: clientIds.length }));
      }
    },

    'client.segment_moved': ({ from, to }, ctx) => invalidateLists(ctx, [from, to]),

    // Payload'da segment yo'q: ikkala segment ro'yxati (faqat faollari qayta so'raladi).
    'client.merged': (_p, ctx) => invalidateLists(ctx, SEGMENTS),

    'client.trashed': ({ segment }, ctx) => invalidateLists(ctx, segmentsOf(segment)),
    'client.restored': ({ segment }, ctx) => invalidateLists(ctx, segmentsOf(segment)),
  });
}
