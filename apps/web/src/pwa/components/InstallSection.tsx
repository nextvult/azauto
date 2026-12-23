import { type ReactNode, useState } from 'react';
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

  // Maket (`#ak-ornatish`): akkaunt oynasida to'liq enli oddiy tugma, ikonka bilan; sarlavhasiz.
  return install.canInstall ? (
    <Button className="pwa-install__button" loading={busy} onClick={() => void onInstall()}>
      <svg className="ui-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M12 3v12M7 10.5l5 5 5-5M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" />
      </svg>
      {t('install.title')}
    </Button>
  ) : (
    <p className="pwa-install__hint">{t('install.iosHint')}</p>
  );
}
