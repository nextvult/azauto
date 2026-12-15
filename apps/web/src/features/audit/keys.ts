import { auditKeys } from '@/api/keys';

// Umumiy `auditKeys` (@/api/keys) qayta eksport qilinadi; feature'ga xos kalitlar shu yerda.
export { auditKeys };

/** Xodimlar ro'yxati (xodim nomi va filtr uchun). `auditKeys.all` ostida: jurnalni bekor qilish uni ham oladi. */
export const auditActorKeys = {
  all: [...auditKeys.all, 'actors'] as const,
};
