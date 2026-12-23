/**
 * Yuqori panel (qidiruv, davomat) ishlatadigan shared sxemalari. Bu modul faqat `loadTopBarSchemas()`
 * orqali dinamik yuklanadi (F.16.9): zod va sxemalar boshlang'ich yuklanishga tushmasin — panel
 * birinchi so'rovni yuborganda kerak bo'ladi, sahifa chizilishida emas.
 */
export {
  attendanceMarkSchema,
  attendanceMeResponse,
  checkBody,
  pingBody,
  searchResponse,
  settingDefault,
} from '@azauto/shared';
