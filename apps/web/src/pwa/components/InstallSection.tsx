import { type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, toast } from '@/ui';
import { useInstallPrompt } from '../install';
import '../pwa.css';

/**
 * «Mening akkauntim» dagi «Ilova qilib o'rnatish» (F.13.3, manba 5.3): faqat hali o'rnatilmagan
 * bo'lsa. Chromium — tugma (`prompt()`); iOS Safari — ko'rsatma matni. Aks holda hech narsa.
 */
export function InstallSection(): ReactNode {
  const { t } = useTranslation('pwa');
  const install = useInstallPrompt();
  const [busy, setBusy] = useState(false);
  const titleId = useId();

  if (!install.canInstall && !install.showIosHint) return null;

  const onInstall = async () => {
    setBusy(true);
    try {
      const outcome = await install.promptInstall();
      if (outcome === 'dismissed') toast.info(t('install.dismissed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="pwa-install" aria-labelledby={titleId}>
      <h3 id={titleId}>{t('install.title')}</h3>
      {install.canInstall ? (
        <>
          <p>{t('install.description')}</p>
          <Button variant="primary" loading={busy} onClick={() => void onInstall()}>
            {t('install.button')}
          </Button>
        </>
      ) : (
        <p>{t('install.iosHint')}</p>
      )}
    </section>
  );
}
