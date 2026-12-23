import type { DashIconName } from './icons';

/** Kanal kodi (shared `CHANNELS`) → ikonka; noma'lum/forma — hujjat belgisi (maket «Ariza (Sayt)»). */
export function channelIcon(channel: string | null | undefined): DashIconName {
  switch (channel) {
    case 'INSTAGRAM':
      return 'instagram';
    case 'TELEGRAM':
    case 'TELEGRAM_BUSINESS':
      return 'telegram';
    case 'WHATSAPP':
      return 'whatsapp';
    case 'MESSENGER':
      return 'messenger';
    case 'SMS':
      return 'sms';
    case 'PHONE':
      return 'phone';
    default:
      return 'file';
  }
}
