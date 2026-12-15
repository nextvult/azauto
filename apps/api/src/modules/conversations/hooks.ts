import type { Locale } from '@azauto/shared';
import { prisma } from '../../lib/prisma.js';
import { emitMessageUpdated } from './conv.events.js';

/**
 * Keyingi modullar ulanadigan nuqtalar (2.15, 2.12.5, 2.5.3; S.1.3 — registr). Ulanmagan bo'lsa
 * servis xato tashlamaydi, «ulanmagan» natija qaytaradi.
 */

// --- AI tugmalari (2.15.1) ---

export interface MessageAssistant {
  suggestReply(i: {
    clientId: string;
    userId: string;
    hint?: string;
    targetKey?: string;
  }): Promise<{ text: string }>;
  summarize(i: {
    clientId: string;
    userId: string;
  }): Promise<{ text: string; pendingTranscriptions?: number }>;
  extractClientData(i: {
    clientId: string;
    userId: string;
  }): Promise<{ applied: Record<string, unknown> }>;
}

let assistant: MessageAssistant | null = null;
export function registerMessageAssistant(impl: MessageAssistant | null): void {
  assistant = impl;
}
export const getMessageAssistant = () => assistant;

// --- Ovoz → matn (2.15.4) ---

export interface Transcriber {
  request(i: { messageId: string; userId: string | null; manual: boolean }): Promise<void>;
}
let transcriber: Transcriber | null = null;
export function registerTranscriber(impl: Transcriber | null): void {
  transcriber = impl;
}
export const getTranscriber = () => transcriber;

/** `setMessageTranscript` (2.15.4): natija va `message.updated`. */
export async function setMessageTranscript(
  messageId: string,
  r: {
    status: 'PENDING' | 'DONE' | 'FAILED';
    text?: string | null;
    analysis?: string | null;
    error?: string | null;
    provider?: string | null;
  },
): Promise<void> {
  const data = {
    status: r.status,
    text: r.text ?? null,
    analysis: r.analysis ?? null,
    error: r.error ?? null,
    provider: r.provider ?? null,
  };
  await prisma.messageTranscript.upsert({
    where: { messageId },
    create: { messageId, ...data },
    update: data,
  });
  await emitMessageUpdated(undefined, messageId, {
    transcript: { status: r.status, text: data.text, analysis: data.analysis, error: data.error },
  });
}

// --- Shablon o'zgaruvchilari (2.12.5) ---

export type TemplateVariableResolver = (ctx: {
  clientId: string;
  userId: string;
  locale: Locale;
}) => Promise<string | null>;
const templateVariables = new Map<string, TemplateVariableResolver>();
export function registerTemplateVariable(name: string, resolver: TemplateVariableResolver): void {
  templateVariables.set(name, resolver);
}
export const getTemplateVariables = () => templateVariables;

// --- Inbox qidiruv resolver'lari (2.5.3): masalan 4-modul `Z1234` ---

export type InboxSearchResolver = (q: string) => Promise<string[]>;
const searchResolvers: InboxSearchResolver[] = [];
export function registerInboxSearchResolver(fn: InboxSearchResolver): () => void {
  searchResolvers.push(fn);
  return () => {
    const i = searchResolvers.indexOf(fn);
    if (i >= 0) searchResolvers.splice(i, 1);
  };
}
export const getInboxSearchResolvers = () => searchResolvers;
