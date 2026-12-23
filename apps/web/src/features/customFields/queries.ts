import type { CustomFieldsPutBody } from '@azauto/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ApiError } from '@/api/errors';
import type { CustomField } from '@/app/bootQueries';
import { saveCustomFields } from './api';
import { customFieldKeys } from './keys';

/**
 * Saqlash (optimistic emas, F.5.5). Muvaffaqiyatda javob keshga darhol yoziladi (sahifa yangi
 * `id` larni oladi) va `customFieldKeys.all` bekor qilinadi — mijoz kartasi, forma konstruktori
 * va boshqa joylar yangi ro'yxatni oladi (F.5.2.1).
 */
export function useSaveCustomFields() {
  const qc = useQueryClient();
  return useMutation<CustomField[], ApiError, CustomFieldsPutBody>({
    mutationFn: saveCustomFields,
    onSuccess: (items) => qc.setQueryData(customFieldKeys.all, items),
    onSettled: () => qc.invalidateQueries({ queryKey: customFieldKeys.all }),
  });
}
