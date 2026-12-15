import {
  CHANNELS,
  SEGMENTS,
  templateCommand,
  type TemplateCreateBody,
  type TemplatePatchBody,
} from '@azauto/shared';
import { z } from 'zod';
import type { QuickReply } from '../types';

// Forma sxemasi (2.12.1–2.12.2). Buyruq qoidasi shared `templateCommand` dan (trim, «/» olib tashlanadi,
// kichik harf, `^[\p{L}\p{N}_-]{1,32}$`); qolgan maydonlar `templateCreateBody` bilan bir xil chegaralar.

export const QUICK_REPLY_TEXT_MAX = 4000;
export const QUICK_REPLY_NAME_MAX = 100;

export const quickReplyForm = z
  .object({
    command: templateCommand,
    name: z.string().trim().min(1).max(QUICK_REPLY_NAME_MAX),
    /** `''` — ikkala segment (`null`). */
    segment: z.union([z.literal(''), z.enum(SEGMENTS)]),
    textUz: z.string().max(QUICK_REPLY_TEXT_MAX),
    textRu: z.string().max(QUICK_REPLY_TEXT_MAX),
    channels: z.array(z.enum(CHANNELS)),
  })
  // 2.12.1: kamida bitta til matni bo'sh emas (`TEMPLATE_TEXT_REQUIRED`).
  .refine((v) => v.textUz.trim() !== '' || v.textRu.trim() !== '', { path: ['textUz'] });

export type QuickReplyFormInput = z.input<typeof quickReplyForm>;
export type QuickReplyFormValues = z.output<typeof quickReplyForm>;

export const EMPTY_FORM: QuickReplyFormInput = {
  command: '',
  name: '',
  segment: '',
  textUz: '',
  textRu: '',
  channels: [],
};

export function formFrom(reply: QuickReply | null): QuickReplyFormInput {
  if (!reply) return EMPTY_FORM;
  return {
    command: reply.command,
    name: reply.name,
    segment: reply.segment ?? '',
    textUz: reply.textUz,
    textRu: reply.textRu,
    channels: reply.channels,
  };
}

export function createBody(v: QuickReplyFormValues): TemplateCreateBody {
  return {
    segment: v.segment === '' ? null : v.segment,
    command: v.command,
    name: v.name,
    textUz: v.textUz,
    textRu: v.textRu,
    channels: v.channels,
  };
}

/** Faqat o'zgargan maydonlar + `version` (A.5.4). Hech narsa o'zgarmasa `null`. */
export function patchBody(reply: QuickReply, v: QuickReplyFormValues): TemplatePatchBody | null {
  const next = createBody(v);
  const changes: Omit<TemplatePatchBody, 'version'> = {};
  if (next.command !== reply.command) changes.command = next.command;
  if (next.name !== reply.name) changes.name = next.name;
  if (next.segment !== reply.segment) changes.segment = next.segment;
  if (next.textUz !== reply.textUz) changes.textUz = next.textUz;
  if (next.textRu !== reply.textRu) changes.textRu = next.textRu;
  const sameChannels =
    next.channels.length === reply.channels.length &&
    next.channels.every((c) => reply.channels.includes(c));
  if (!sameChannels) changes.channels = next.channels;
  return Object.keys(changes).length > 0 ? { ...changes, version: reply.version } : null;
}
