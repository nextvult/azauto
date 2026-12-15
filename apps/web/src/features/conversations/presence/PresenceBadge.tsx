import { useTranslation } from 'react-i18next';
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
  if (typers.length > 0) {
    return (
      <span className="presence-badge" data-kind="typing" data-variant={variant} role="status">
        {t(full ? 'presence.typingFull' : 'presence.typing', {
          names: joinNames(typers, fallback),
        })}
      </span>
    );
  }
  if (viewers.length > 0) {
    return (
      <span className="presence-badge" data-kind="viewing" data-variant={variant} role="status">
        {t(full ? 'presence.viewingFull' : 'presence.viewing', {
          names: joinNames(viewers, fallback),
        })}
      </span>
    );
  }
  return null;
}
