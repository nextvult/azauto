import type { ComposeMode } from '@azauto/shared';
import type { UploadedFile } from './types';

// Qoralama (2.13, manba 2.3-8): asosiy joy — server (`PUT …/draft`, 1 s debounce). Bu xotiradagi
// nusxa faqat shu tab ichida suhbatlar orasida almashganda darhol (so'rovsiz) tiklash uchun:
// fayl nomlari, `@mention` id'lari va iqtibos matni serverdagi qoralamada yo'q.

export type ReplyRef = { id: string; text: string | null; authorLabel: string };

export type ComposerDraft = {
  mode: ComposeMode;
  text: string;
  targetKey: string | null;
  replyTo: ReplyRef | null;
  files: UploadedFile[];
  mentions: Array<{ id: string; name: string }>;
  templateId: string | null;
};

const drafts = new Map<string, ComposerDraft>();

export function getLocalDraft(clientId: string): ComposerDraft | undefined {
  return drafts.get(clientId);
}

export function setLocalDraft(clientId: string, d: ComposerDraft): void {
  drafts.set(clientId, d);
}

export function clearLocalDraft(clientId: string): void {
  drafts.delete(clientId);
}

export function resetForTests(): void {
  drafts.clear();
}
