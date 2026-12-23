import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/ui';
import { useInstallPrompt } from '../install';
import { reloadWithUpdate } from '../update';

/**
 * Xodim menyusidagi «Tizim» bo'limi (F.12.6, F.13.3): o'rnatilgan ilovada «↻ Yangilash»
 * (navbat yuboriladi, SW yangisi bo'lsa qo'llanadi, sahifa qayta yuklanadi) va hali o'rnatilmagan
 * bo'lsa «Ilova qilib o'rnatish». Ko'rsatadigan narsa bo'lmasa — hech narsa.
 */
export function SystemMenuSection(props: { onAction?: () => void }): ReactNode {
  const { t } = useTranslation('pwa');
  const install = useInstallPrompt();
  const [reloading, setReloading] = useState(false);

  if (!install.isStandalone && !install.canInstall) return null;

  return (
    <section className="user-menu__section" aria-label={t('system.title')}>
      <h3>{t('system.title')}</h3>
      {install.isStandalone && (
        <Button
          variant="ghost"
          loading={reloading}
          onClick={() => {
            setReloading(true);
            void reloadWithUpdate();
          }}
        >
          {t('system.reload')}
        </Button>
      )}
      {install.canInstall && (
        <Button
          variant="ghost"
          onClick={() => {
            props.onAction?.();
            void install.promptInstall();
          }}
        >
          {t('system.install')}
        </Button>
      )}
    </section>
  );
}
