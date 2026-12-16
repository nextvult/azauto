import type { Channel } from '@azauto/shared';
import type { IconName } from './icons';

/** Kanal ikonkasi (brend rangi yo'q — maket qoidasi: hamma kanal neytral, shakl farqlaydi). */
export function channelIcon(channel: Channel | null | undefined): IconName {
  switch (channel) {
    case 'TELEGRAM':
    case 'TELEGRAM_BUSINESS':
      return 'telegram';
    case 'INSTAGRAM':
      return 'instagram';
    case 'WHATSAPP':
      return 'whatsapp';
    case 'MESSENGER':
      return 'messenger';
    case 'SMS':
      return 'sms';
    case 'PHONE':
      return 'phone';
    case 'FORM':
      return 'file';
    default:
      return 'chat';
  }
}

/** Ism-familiyadan bosh harflar (avatar): «Ali Karimov» → «AK», «Ali» → «A». */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words
    .slice(0, 2)
    .map((w) => [...w][0] ?? '')
    .join('');
  return letters.toUpperCase();
}
