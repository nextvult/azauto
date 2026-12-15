import { useCallback, useState } from 'react';
import { discardPendingChanges, getPendingChangesFor } from '@/lib/autosave';

/**
 * F.11.4: sessiya majburan tugagan paytda saqlanmay qolgan o'zgarishlar (`sessionStorage`,
 * `{ entity, id, fields }`). Qayta kirgach karta «Qo'llash | Bekor qilish» taklif qiladi.
 * «Qo'llash» — qiymatlar navbat orqali yuboriladi (`version` farq qilsa F.11.5).
 */
export function usePendingChanges<T extends object>(
  entity: string,
  id: string,
  onApply: (fields: Partial<T>) => void,
) {
  const [fields, setFields] = useState(() => getPendingChangesFor(entity, id));

  const apply = useCallback(() => {
    if (fields) onApply(fields as Partial<T>);
    discardPendingChanges(entity, id);
    setFields(null);
  }, [fields, onApply, entity, id]);

  const discard = useCallback(() => {
    discardPendingChanges(entity, id);
    setFields(null);
  }, [entity, id]);

  return { fields, apply, discard };
}
