import { useTranslation } from 'react-i18next';
import { Icon } from '../icons';
import type { PresenceEntry } from '../types';

export type PresenceBadgeProps = {
  /** Shu suhbatni ochgan boshqa xodimlar (`usePresence().viewers`). */
  viewers: readonly PresenceEntry[];
  /** Hozir yozayotgan boshqa xodimlar (`usePresence().typers`). */
  typers: readonly PresenceEntry[];
  /**
   * `compact` — ro'yxat qatori («Ism ochgan» / «Ism yozyapti»);
   * `full` — chat tagidagi ogohlantirish («… ikkalangiz yozmang», 2.14.3).
   */
  variant?: 'compact' | 'full';
};

/** Bir nechta ism: «Ali, Vali». `name` bo'sh bo'lsa umumiy «Xodim». */
function joinNames(list: readonly PresenceEntry[], fallback: string): string {
  return [...new Set(list.map((e) => e.name?.trim() || fallback))].join(', ');
}

/**
 * «Kim ochgan / kim yozyapti» (F.6.3, 2.14). Yozish belgisi ochganlik belgisidan ustun.
 * Hech kim bo'lmasa hech narsa chizilmaydi. `role="status"`: ekran o'qish moslamasi o'zgarishni aytadi.
 */
export function PresenceBadge({ viewers, typers, variant = 'compact' }: PresenceBadgeProps) {
  const { t } = useTranslation('conversations');
  const fallback = t('presence.someone');
  const full = variant === 'full';
  const typing = typers.length > 0;
  if (!typing && viewers.length === 0) return null;
  const text = typing
    ? t(full ? 'presence.typingFull' : 'presence.typing', { names: joinNames(typers, fallback) })
    : t(full ? 'presence.viewingFull' : 'presence.viewing', {
        names: joinNames(viewers, fallback),
      });
  // Ixcham (ro'yxat qatori, maket `sh-kim`): faqat ikonka, matn `title`da va ekran o'qish moslamasi uchun.
  return (
    <span
      className="presence-badge"
      data-kind={typing ? 'typing' : 'viewing'}
      data-variant={variant}
      role="status"
      title={full ? undefined : text}
    >
      <Icon name={typing ? 'pencil' : 'eye'} />
      {full ? <span>{text}</span> : <span className="ui-visually-hidden">{text}</span>}
    </span>
  );
}
