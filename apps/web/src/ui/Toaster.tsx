import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Icon } from './icons';
import { EXIT_MS, exitAnimationEnabled } from './presence';
import { toastStore, useToasts, type ToastItem } from './toast';

const ICON = { success: 'success', error: 'danger', info: 'info' } as const;

type Row = ToastItem & { leaving?: true };

/** Yopilgan toast o'z joyida `leaving` bo'lib qoladi (EXIT_MS so'nadi), yangilari oxiriga qo'shiladi. */
function merge(rows: readonly Row[], list: readonly ToastItem[]): Row[] {
  const byId = new Map(list.map((i) => [i.id, i]));
  const kept = rows.map((r): Row => byId.get(r.id) ?? (r.leaving ? r : { ...r, leaving: true }));
  const known = new Set(rows.map((r) => r.id));
  return [...kept, ...list.filter((i) => !known.has(i.id))];
}

/** Ilovada bir marta (providers ichida) qo'yiladi. Xato — `role="alert"`, boshqalari — `role="status"`. */
export function Toaster() {
  const list = useToasts();
  const { t } = useTranslation('common');
  const [rows, setRows] = useState<readonly Row[]>(list);
  const [prev, setPrev] = useState(list);
  if (prev !== list) {
    setPrev(list);
    setRows((r) => (exitAnimationEnabled() ? merge(r, list) : list));
  }
  const hasLeaving = rows.some((r) => r.leaving);
  useEffect(() => {
    if (!hasLeaving) return;
    const id = setTimeout(() => setRows((r) => r.filter((x) => !x.leaving)), EXIT_MS);
    return () => clearTimeout(id);
  }, [hasLeaving]);
  return (
    <div className="ui-toaster">
      {rows.map((item) => (
        <div
          key={item.id}
          className="ui-toast"
          data-tone={item.tone}
          data-state={item.leaving ? 'closed' : undefined}
          aria-hidden={item.leaving}
          inert={item.leaving}
          role={item.leaving ? undefined : item.tone === 'error' ? 'alert' : 'status'}
        >
          <Icon name={ICON[item.tone]} className="ui-toast-icon" />
          <span className="ui-toast-text">{item.message}</span>
          <button
            type="button"
            className="ui-icon-button"
            aria-label={t('close')}
            onClick={() => toastStore.dismiss(item.id)}
          >
            <Icon name="close" />
          </button>
        </div>
      ))}
    </div>
  );
}
