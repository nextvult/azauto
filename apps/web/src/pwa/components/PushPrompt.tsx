import { type ReactNode, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '@/api/errors';
import { useAuthStore } from '@/auth/authStore';
import { Button, toast } from '@/ui';
import { deferPushAsk, enablePush, PUSH_ASK_DELAY_MS, shouldAskPush } from '../push';
import '../pwa.css';

/**
 * Web Push taklifi (F.13.5, manba 5.4): kirgan xodimga ilova ochilgandan ~4 soniya keyin, pastda.
 * «Yoqish» → ruxsat → obuna → server; «Keyin» → 3 kun so'ralmaydi; `denied` → so'ralmaydi.
 * `VITE_PUSH_ENABLED=false` bo'lsa umuman chiqmaydi (F.16.8).
 */
export function PushPrompt(): ReactNode {
  const { t } = useTranslation('pwa');
  const authenticated = useAuthStore((s) => s.status === 'authenticated');
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const textId = useId();

  useEffect(() => {
    if (!authenticated || !shouldAskPush()) return;
    const timer = setTimeout(() => {
      if (shouldAskPush()) setVisible(true);
    }, PUSH_ASK_DELAY_MS);
    return () => clearTimeout(timer);
  }, [authenticated]);

  if (!visible || !authenticated) return null;

  const onEnable = async () => {
    setBusy(true);
    try {
      const permission = await enablePush();
      if (permission === 'granted') toast.success(t('push.enabled'));
      else if (permission === 'denied') toast.info(t('push.denied'));
      setVisible(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const onLater = () => {
    deferPushAsk();
    setVisible(false);
  };

  return (
    <section className="pwa-push-prompt" aria-label={t('push.label')} aria-describedby={textId}>
      <p id={textId}>{t('push.ask')}</p>
      <div className="pwa-push-prompt__actions">
        <Button variant="primary" loading={busy} onClick={() => void onEnable()}>
          {t('push.enable')}
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onLater}>
          {t('push.later')}
        </Button>
      </div>
    </section>
  );
}
