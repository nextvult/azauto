import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Button } from '@/ui';
import { prettyPhone } from './phone';
import { dismissRing, useRingingCall } from './ringing';
import '../integrations.css';

/**
 * Kiruvchi qo'ng'iroq oynachasi (manba 06-1.2, tz/11 9.10.3, tz/12 F.6.2): ekran pastida
 * «📲 Qo'ng'iroq», mijoz ismi yoki «Yangi mijoz», raqam, «Kartani ochish» (mijoz bazada bo'lsa —
 * suhbatlarda shu mijoz chati) va ✕ (shu qo'ng'iroq uchun qayta chiqmaydi).
 */
export function RingingPopup() {
  const { t } = useTranslation('integrations');
  const navigate = useNavigate();
  const call = useRingingCall();
  if (!call) return null;
  return (
    <section className="int-ringing" role="alertdialog" aria-label={t('ringing.title')}>
      <header className="int-ringing__head">
        <strong>{t('ringing.title')}</strong>
        <Button
          variant="ghost"
          size="sm"
          data-icon-only
          aria-label={t('action.close')}
          title={t('action.close')}
          onClick={() => dismissRing(call.callId)}
        >
          <span aria-hidden="true">✕</span>
        </Button>
      </header>
      <p className="int-ringing__name">{call.clientName ?? t('ringing.newClient')}</p>
      <p className="int-ringing__phone">{prettyPhone(call.phone)}</p>
      {call.clientId && (
        <Button
          size="sm"
          variant="primary"
          onClick={() => {
            dismissRing(call.callId);
            void navigate(`/inbox/${call.clientId}`);
          }}
        >
          {t('ringing.open')}
        </Button>
      )}
    </section>
  );
}
