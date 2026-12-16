import { useTranslation } from 'react-i18next';
import { Icon } from './icons';
import { toastStore, useToasts } from './toast';

const ICON = { success: 'success', error: 'danger', info: 'info' } as const;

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
