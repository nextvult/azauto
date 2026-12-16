import type { Channel } from '@azauto/shared';
import type { ClientsIconName } from './icons';

const CHANNEL_ICON: Record<Channel, ClientsIconName> = {
  TELEGRAM: 'telegram',
  TELEGRAM_BUSINESS: 'telegram',
  INSTAGRAM: 'instagram',
  MESSENGER: 'messenger',
  WHATSAPP: 'whatsapp',
  SMS: 'sms',
  PHONE: 'phone',
  FORM: 'file',
  TEST: 'chat',
};

/** Kanal belgisi (maket `.kanal`): ikonka; noma'lum kanal — umumiy chat ikonkasi. */
export const channelIcon = (channel: Channel): ClientsIconName => CHANNEL_ICON[channel] ?? 'chat';

/** Avatar bosh harflari (maket «RE»): ism-familiyaning birinchi harflari, ko'pi bilan 2 ta. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts
    .slice(0, 2)
    .map((p) => Array.from(p)[0] ?? '')
    .join('');
  return (letters || '#').toUpperCase();
}
