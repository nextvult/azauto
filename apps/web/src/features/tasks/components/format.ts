import type { TFunction } from 'i18next';
import type { DueLabel, DueRelative } from '../due';
import type { TaskAutoLine, TaskCardData } from '../types';

/** `task.auto.awaitingReply` → `awaitingReply` (kalit `tasks:autoLine.<qism>`). */
function lineKey(code: string): string {
  return code.replace(/^task\.auto\./, '');
}

/** Avtomatik qator matni xodim tilida (3.12.3); noma'lum kod — qoida nomi, u ham yo'q bo'lsa kodning o'zi. */
export function autoLineText(line: TaskAutoLine, t: TFunction): string {
  const key = `autoLine.${lineKey(line.code)}`;
  if (t(key, { defaultValue: '' }) !== '') return t(key, line.params as Record<string, string>);
  const kind = `autoKinds.${line.kind}`;
  return t(kind, { defaultValue: line.code });
}

/** Matn ko'rsatish tartibi (3.6.7): `text` → `autoLines` («·» bilan) → tur nomi. */
export function taskText(
  task: Pick<TaskCardData, 'text' | 'autoLines' | 'type'>,
  t: TFunction,
): string {
  if (task.text) return task.text;
  if (task.autoLines.length) return task.autoLines.map((l) => autoLineText(l, t)).join(' · ');
  return t(`types.${task.type}`);
}

/** Muddat yozuvi (kichik harf bilan boshlanadi; kartochkada CSS bosh harf qiladi). */
export function dueText(label: DueLabel, t: TFunction): string {
  if (label.kind === 'date') {
    const month = t(`months.${label.month}`, { defaultValue: '' });
    return month
      ? t('due.dayMonth', { day: label.day, month, time: label.time })
      : t('due.date', { date: label.date, time: label.time });
  }
  return t(`due.${label.kind}`, { time: label.time });
}

/** Ikkinchi qator: «4 soat 40 daq o'tdi», «10 daqiqadan keyin» (maket `.vz-mudd span`). */
export function dueRelativeText(rel: DueRelative | null, t: TFunction): string {
  if (!rel) return '';
  return t(`relative.${rel.kind}`, rel);
}

/** Mas'ul avatari uchun bosh harflar (ism-familiya → «IF»); faqat bezak, to'liq ism yonida. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0], parts.at(-1)] : [parts[0]];
  return letters
    .map((p) => (p ? Array.from(p)[0] : ''))
    .join('')
    .toUpperCase();
}
