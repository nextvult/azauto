import { type ReactNode, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/auth/useAuth';
import { InstallSection } from '@/pwa';
import { Button, Dialog } from '@/ui';
import { useChangePasswordMutation } from './api';
import { Icon } from './icons';
import { CHANGE_PASSWORD_FORM_ID, ChangePasswordForm } from './ChangePasswordForm';
import { SessionsSection } from './SessionsSection';
import './auth.css';

/** Avatar: ismning bosh harflari (maksimum 2). */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return (
    parts
      .slice(0, 2)
      .map((p) => Array.from(p)[0]?.toUpperCase() ?? '')
      .join('') || '?'
  );
}

export type AccountDialogProps = { open: boolean; onClose: () => void };

/**
 * «Mening akkauntim» oynasi (manba 1.3–1.4, F.4.10, F.8.1): ism, login, ichki raqam (bo'lsa);
 * parol almashtirish; «Mening sessiyalarim»; «Ilova qilib o'rnatish» (F.13.3); «Chiqish». Profil `authStore.user` dan — bu
 * `GET /auth/me` javobi (boot va `useMeQuery` yangilab turadi), alohida so'rov kerak emas.
 * Shell ochadi: `UserMenu` → `onOpenAccount` (lazy import, default eksport).
 */
export function AccountDialog({ open, onClose }: AccountDialogProps): ReactNode {
  const { t } = useTranslation(['account', 'shell', 'common']);
  const { user, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);
  // Forma tanada, «Parolni almashtirish» tugmasi oyna oyog'ida (maket) — holat shu yerda.
  const changePassword = useChangePasswordMutation();
  // Parol maydonlariga yozilgan bo'lsa yopishdan oldin tasdiq (Dialog `dirty`).
  const [dirty, setDirty] = useState(false);
  const closeRef = useRef<(() => void) | null>(null);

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
      dirty={dirty}
      closeRef={closeRef}
      size="sm"
      title={t('dialog.title')}
      description={t('password.title')}
      footer={
        <>
          <Button
            variant="ghost"
            className="account-logout"
            loading={loggingOut}
            onClick={() => void onLogout()}
          >
            <Icon name="logout" />
            {t('dialog.logout')}
          </Button>
          <Button onClick={() => closeRef.current?.()}>{t('common:cancel')}</Button>
          <Button
            type="submit"
            form={CHANGE_PASSWORD_FORM_ID}
            variant="primary"
            loading={changePassword.isPending}
          >
            {t('password.submit')}
          </Button>
        </>
      }
    >
      <div className="account-dialog">
        <section className="account-profile" aria-labelledby="account-profile-title">
          <h3 id="account-profile-title" className="ui-visually-hidden">
            {t('dialog.profile')}
          </h3>
          <span className="account-avatar" aria-hidden="true">
            {initials(user.name)}
          </span>
          <div className="account-profile__text">
            <strong>{user.name}</strong>
            <span>
              {t('dialog.login')}: <span className="account-profile__login">{user.login}</span>
              {' · '}
              {t(`shell:roles.${user.role}`, { defaultValue: user.role })}
            </span>
          </div>
          {user.extension && (
            <div className="account-profile__ext">
              <span>{t('dialog.extension')}</span>
              <strong>{user.extension}</strong>
            </div>
          )}
        </section>
        <ChangePasswordForm mutation={changePassword} onDirtyChange={setDirty} />
        {/* F.13.3: «Ilova qilib o'rnatish» — faqat hali o'rnatilmagan bo'lsa (aks holda hech narsa). */}
        <InstallSection />
        {/* Maketda yo'q, lekin ishlaydigan funksiya (F.8.1) — forma ostida, maket uslubida. */}
        <SessionsSection enabled={open} />
      </div>
    </Dialog>
  );
}

export default AccountDialog;
