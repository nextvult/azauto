import { LOCALES, type Segment } from '@azauto/shared';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ShellIcon } from '@/app/layout/icons';
import { initials } from '@/app/layout/initials';
import { useLocale, useSound, useTheme } from '@/app/preferences';
import { useSegmentSwitch } from '@/app/segmentStore';
import { useAuth } from '@/auth/useAuth';
import { useEscStack } from '@/lib/hotkeys';
import type { Theme } from '@/lib/storage';
import { requestNotificationPermission, SystemMenuSection } from '@/pwa';
import { Button, Checkbox, usePresence } from '@/ui';

// Xodim menyusi (manba 3.2, F.12.6): ism va rol; Mening akkauntim; Ko'rinish (Savdo turi — faqat
// `segment.switch`, Til, Tema (Yorug'/Qorong'i/Tizim), Ovozli bildirishnoma); Chiqish.
// «Tizim» bo'limi (Yangilash, Ilova qilib o'rnatish) — `@/pwa` (F.13.3).
// Ko'rinishi maket `#dd-xodim`: avatar va ism, ikonkali bandlar, «Savdo turi» va «Til» — tanlangani
// ko'rinib turadigan ikki tugmali almashtirgich (`aria-pressed`).

const SEGMENT_OPTIONS: readonly Segment[] = ['RETAIL', 'WHOLESALE'];
/** Tema: standart yorug'; «Tizim» — OS sozlamasi bo'yicha (D: uch variant). */
const THEME_OPTIONS: readonly Theme[] = ['light', 'dark', 'system'];

export function UserMenu(props: {
  onOpenAccount?: () => void;
  /** Tugmada avatar yonida ism va rol (maket: menyu yig'ilganda; yoyilganda ular menyu pastida). */
  showName?: boolean;
}): ReactNode {
  const { t } = useTranslation('shell');
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  // Yopilganda panel EXIT_MS so'nib ketadi (ui/presence.ts).
  const { mounted, closing } = usePresence(open);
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
  // F.7.7: rol nomi faqat i18n lug'atidan (mantiq rolga qaramaydi).
  const role = t(`roles.${user.role}`);
  const avatar = initials(user.name);

  return (
    <div className="user-menu" ref={rootRef}>
      {/* Nomi — xodim ismi (ko'rinadigan matn shu bilan boshlanadi; avatar harflari bezak). */}
      <Button
        variant="ghost"
        className="user-menu__trigger"
        aria-label={user.name}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="shell-avatar" aria-hidden="true">
          {avatar}
        </span>
        {props.showName && (
          <span className="user-menu__trigger-text">
            <b>{user.name}</b>
            <small>{role}</small>
          </span>
        )}
        <ShellIcon name="chevronDown" className="user-menu__chevron" />
      </Button>
      {mounted && (
        <div
          id={panelId}
          className="user-menu__panel"
          role="group"
          aria-label={t('userMenu.open')}
          data-state={closing ? 'closed' : undefined}
          // G-03: yopilayotgan panel bosishni yutadi (shell.css ::after qalqon), inert emas.
          aria-hidden={closing || undefined}
        >
          <div className="user-menu__who">
            <span className="shell-avatar shell-avatar--lg" aria-hidden="true">
              {avatar}
            </span>
            <span className="user-menu__who-text">
              <strong>{user.name}</strong>
              {/* Maket: «rol · telefon» (telefon `/auth/me` da bo'lsa) */}
              <span>{user.phone ? `${role} · ${user.phone}` : role}</span>
            </span>
          </div>

          <UserMenuItems
            onOpenAccount={
              props.onOpenAccount &&
              (() => {
                // Oyna yopilganda fokus menyu tugmasiga qaytsin (bu band panel bilan yo'qoladi).
                rootRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
                props.onOpenAccount?.();
              })
            }
            onDone={() => setOpen(false)}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Xodim menyusi bandlari (manba 3.2): Mening akkauntim; Ko'rinish (savdo turi, til, tema, ovoz);
 * Tizim; Chiqish. Kompyuterda — yuqori paneldagi ochiluvchi panelda, telefonda — «Yana» varag'ida.
 */
export function UserMenuItems(props: {
  /** «Mening akkauntim» oynasini ochish (berilmasa band yo'q). */
  onOpenAccount?: (() => void) | undefined;
  /** Band tanlangach menyu/varaq yopiladi. */
  onDone: () => void;
}): ReactNode {
  const { t } = useTranslation('shell');
  const { logout } = useAuth();
  const { canSwitch, segment, setSegment } = useSegmentSwitch();
  const { locale, setLocale } = useLocale();
  const theme = useTheme();
  const sound = useSound();
  return (
    <div className="user-menu__items">
      {props.onOpenAccount && (
        <Button
          variant="ghost"
          className="user-menu__item"
          onClick={() => {
            props.onDone();
            props.onOpenAccount?.();
          }}
        >
          <ShellIcon name="user" />
          {t('userMenu.account')}
        </Button>
      )}

      <section className="user-menu__section" aria-label={t('userMenu.view')}>
        <h3>{t('userMenu.view')}</h3>
        {canSwitch && (
          <div role="group" aria-label={t('userMenu.segment')} className="user-menu__switch">
            <ShellIcon name="store" />
            <span aria-hidden="true">{t('userMenu.segment')}</span>
            <span className="user-menu__segmented">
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
            </span>
          </div>
        )}
        <div role="group" aria-label={t('userMenu.language')} className="user-menu__switch">
          <ShellIcon name="language" />
          <span aria-hidden="true">{t('userMenu.language')}</span>
          <span className="user-menu__segmented">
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
          </span>
        </div>
        <div role="group" aria-label={t('userMenu.theme')} className="user-menu__switch">
          <ShellIcon name="moon" />
          <span aria-hidden="true">{t('userMenu.theme')}</span>
          <span className="user-menu__segmented">
            {THEME_OPTIONS.map((o) => (
              <Button
                key={o}
                variant="ghost"
                aria-pressed={theme.preference === o}
                onClick={() => theme.setTheme(o)}
              >
                {t(`userMenu.themes.${o}`)}
              </Button>
            ))}
          </span>
        </div>
        <div className="user-menu__check">
          <ShellIcon name="sound" />
          <Checkbox
            appearance="switch"
            label={t('userMenu.sound')}
            checked={sound.enabled}
            onChange={() => {
              // F.12.3/F.13.6: yoqilganda ekran bildirishnomasi ruxsati — shu bosish ichida
              // (brauzerlar ruxsat oynasini faqat foydalanuvchi harakatida ko'rsatadi).
              if (!sound.enabled) void requestNotificationPermission();
              sound.toggle();
            }}
          />
        </div>
      </section>

      <SystemMenuSection onAction={props.onDone} />

      <div className="user-menu__end">
        <Button
          variant="ghost"
          className="user-menu__item user-menu__logout"
          onClick={() => void logout()}
        >
          <ShellIcon name="logout" />
          {t('userMenu.logout')}
        </Button>
      </div>
    </div>
  );
}
