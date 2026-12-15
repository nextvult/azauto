import type { TFunction } from 'i18next';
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
