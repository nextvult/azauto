/**
 * Avatar (dizayn tizimi §4.15): 16 / 24 / 32 / 40 px, dumaloq. Rasm bo'lmasa — 2 ta bosh harf,
 * fon nomdan tanlanadigan 6 ta past to'yinganlikdagi tusdan biri (`--avatar-1…6`). Ixtiyoriy onlayn
 * nuqtasi va kanal belgisi. Bezak: ma'no yonidagi matnda (ism) — shuning uchun `aria-hidden`; yolg'iz
 * ishlatilsa `label` bering (`role="img"`).
 */
import './blocks.css';
import type { ReactNode } from 'react';
import { avatarInitials, avatarTint } from './avatarInitials';

export type AvatarProps = {
  /** Ism (bosh harflar va tus shundan). */
  name: string;
  /** Rasm manzili (`object-fit: cover`). */
  src?: string | null;
  size?: 16 | 24 | 32 | 40;
  /** Onlayn nuqtasi (8 px, yashil). */
  online?: boolean;
  /** Kanal belgisi (o'ng pastda 14 px doira ichida; ikonka yoki rasm). */
  channel?: ReactNode;
  /** Ekran o'quvchi nomi — avatar yolg'iz turgan bo'lsa (tarjima qilingan). */
  label?: string;
  className?: string;
};

export function Avatar({ name, src, size = 32, online, channel, label, className }: AvatarProps) {
  return (
    <span
      className={className ? `ui-avatar ${className}` : 'ui-avatar'}
      data-size={size === 32 ? undefined : String(size)}
      data-tint={src ? undefined : avatarTint(name)}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    >
      {src ? <img className="ui-avatar__img" src={src} alt="" /> : avatarInitials(name)}
      {online && <span className="ui-avatar__online" />}
      {channel && <span className="ui-avatar__channel">{channel}</span>}
    </span>
  );
}
