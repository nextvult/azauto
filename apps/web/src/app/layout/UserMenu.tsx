import { LOCALES, type Segment } from '@azauto/shared';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocale, useSound, useTheme } from '@/app/preferences';
import { useSegmentSwitch } from '@/app/segmentStore';
import { useAuth } from '@/auth/useAuth';
import { useEscStack } from '@/lib/hotkeys';
import { requestNotificationPermission, SystemMenuSection } from '@/pwa';
import { Button, Checkbox } from '@/ui';

// Xodim menyusi (manba 3.2, F.12.6): ism va rol; Mening akkauntim; Ko'rinish (Savdo turi — faqat
// `segment.switch`, Til, Qorong'i fon, Ovozli bildirishnoma); Chiqish.
// «Tizim» bo'limi (Yangilash, Ilova qilib o'rnatish) — `@/pwa` (F.13.3).

const SEGMENT_OPTIONS: readonly Segment[] = ['RETAIL', 'WHOLESALE'];

export function UserMenu(props: { onOpenAccount?: () => void }): ReactNode {
  const { t } = useTranslation('shell');
  const { user, logout } = useAuth();
  const { canSwitch, segment, setSegment } = useSegmentSwitch();
  const { locale, setLocale } = useLocale();
  const theme = useTheme();
  const sound = useSound();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);

  // F.12.5: Esc eng ustki ochiq oynani yopadi.
  useEscStack(() => setOpen(false), open);

  // Tashqariga bosilsa yopiladi.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  if (!user) return null;

  return (
    <div className="user-menu" ref={rootRef}>
      <Button
        variant="ghost"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        {user.name}
      </Button>
      {open && (
        <div id={panelId} className="user-menu__panel" role="group" aria-label={t('userMenu.open')}>
          <div className="user-menu__who">
            <strong>{user.name}</strong>
            {/* F.7.7: rol nomi faqat i18n lug'atidan (mantiq rolga qaramaydi). */}
            <span>{t(`roles.${user.role}`)}</span>
          </div>

          {props.onOpenAccount && (
            <Button
              variant="ghost"
              onClick={() => {
                setOpen(false);
                props.onOpenAccount?.();
              }}
            >
              {t('userMenu.account')}
            </Button>
          )}

          <section className="user-menu__section" aria-label={t('userMenu.view')}>
            <h3>{t('userMenu.view')}</h3>
            {canSwitch && (
              <div role="group" aria-label={t('userMenu.segment')} className="user-menu__switch">
                <span aria-hidden="true">{t('userMenu.segment')}</span>
                {SEGMENT_OPTIONS.map((s) => (
                  <Button
                    key={s}
                    variant="ghost"
                    aria-pressed={segment === s}
                    onClick={() => setSegment(s)}
                  >
                    {t(`segment.${s}`)}
                  </Button>
                ))}
              </div>
            )}
            <div role="group" aria-label={t('userMenu.language')} className="user-menu__switch">
              <span aria-hidden="true">{t('userMenu.language')}</span>
              {LOCALES.map((l) => (
                <Button
                  key={l}
                  variant="ghost"
                  lang={l}
                  aria-pressed={locale === l}
                  title={t(`languages.${l}Full`)}
                  onClick={() => void setLocale(l)}
                >
                  {t(`languages.${l}`)}
                </Button>
              ))}
            </div>
            <Checkbox
              label={t('userMenu.dark')}
              checked={theme.theme === 'dark'}
              onChange={() => theme.toggle()}
            />
            <Checkbox
              label={t('userMenu.sound')}
              checked={sound.enabled}
              onChange={() => {
                // F.12.3/F.13.6: yoqilganda ekran bildirishnomasi ruxsati — shu bosish ichida
                // (brauzerlar ruxsat oynasini faqat foydalanuvchi harakatida ko'rsatadi).
                if (!sound.enabled) void requestNotificationPermission();
                sound.toggle();
              }}
            />
          </section>

          <SystemMenuSection onAction={() => setOpen(false)} />

          <Button variant="ghost" onClick={() => void logout()}>
            {t('userMenu.logout')}
          </Button>
        </div>
      )}
    </div>
  );
}
