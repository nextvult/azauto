import { useTranslation } from 'react-i18next';
import { toastStore, useToasts } from './toast';

/** Ilovada bir marta (providers ichida) qo'yiladi. Xato — `role="alert"`, boshqalari — `role="status"`. */
export function Toaster() {
  const list = useToasts();
  const { t } = useTranslation('common');
  return (
    <div className="ui-toaster">
      {list.map((item) => (
        <div
          key={item.id}
          className="ui-toast"
          data-tone={item.tone}
          role={item.tone === 'error' ? 'alert' : 'status'}
        >
          <span>{item.message}</span>
          <button type="button" aria-label={t('close')} onClick={() => toastStore.dismiss(item.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
