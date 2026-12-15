import { type ReactNode, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/auth/useAuth';
import { InstallSection } from '@/pwa';
import { Button, Dialog } from '@/ui';
import { ChangePasswordForm } from './ChangePasswordForm';
import { SessionsSection } from './SessionsSection';
import './auth.css';

export type AccountDialogProps = { open: boolean; onClose: () => void };

/**
 * «Mening akkauntim» oynasi (manba 1.3–1.4, F.4.10, F.8.1): ism, login, ichki raqam (bo'lsa);
 * parol almashtirish; «Mening sessiyalarim»; «Ilova qilib o'rnatish» (F.13.3); «Chiqish». Profil `authStore.user` dan — bu
 * `GET /auth/me` javobi (boot va `useMeQuery` yangilab turadi), alohida so'rov kerak emas.
 * Shell ochadi: `UserMenu` → `onOpenAccount` (lazy import, default eksport).
 */
export function AccountDialog({ open, onClose }: AccountDialogProps): ReactNode {
  const { t } = useTranslation('account');
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  if (!user) return null;

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      // F.4.5: server, kesh, socket, tablar va `/login` — hammasi `logout()` ichida.
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={t('dialog.title')}
      footer={
        <>
          <Button variant="danger" loading={loggingOut} onClick={() => void onLogout()}>
            {t('dialog.logout')}
          </Button>
        </>
      }
    >
      <div className="account-dialog">
        <section aria-labelledby="account-profile-title">
          <h3 id="account-profile-title">{t('dialog.profile')}</h3>
          <dl>
            <dt>{t('dialog.name')}</dt>
            <dd>{user.name}</dd>
            <dt>{t('dialog.login')}</dt>
            <dd>{user.login}</dd>
            {user.extension && (
              <>
                <dt>{t('dialog.extension')}</dt>
                <dd>{user.extension}</dd>
              </>
            )}
          </dl>
        </section>
        <ChangePasswordForm />
        <SessionsSection enabled={open} />
        {/* F.13.3: «Ilova qilib o'rnatish» — faqat hali o'rnatilmagan bo'lsa (aks holda hech narsa). */}
        <InstallSection />
      </div>
    </Dialog>
  );
}

export default AccountDialog;
