import { z } from 'zod';
import { CHANNELS } from './crm.js';
import { SEGMENTS } from './roles.js';

/**
 * 2-modul (Suhbatlar: inbox, xabarlar, fayllar) umumiy turlari va so'rov sxemalari.
 * tz/04-modul-2-suhbatlar.md, shartnoma S.3.3, S.4.1.
 */

export const MESSAGE_DIRECTIONS = ['IN', 'OUT', 'INTERNAL'] as const;
export type MessageDirection = (typeof MESSAGE_DIRECTIONS)[number];

export const MESSAGE_TYPES = [
  'TEXT',
  'IMAGE',
  'VIDEO',
  'AUDIO',
  'VOICE',
  'FILE',
  'STICKER',
  'LOCATION',
  'CONTACT',
  'CALL',
  'EVENT',
  'NOTE',
  'ADMIN_NOTE',
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

/** Faylli turlar (2.3.2): `fileId` majburiy. */
export const FILE_MESSAGE_TYPES = ['IMAGE', 'VIDEO', 'AUDIO', 'VOICE', 'FILE', 'STICKER'] as const;

export const MESSAGE_AUTHOR_TYPES = ['USER', 'CLIENT', 'AI', 'AUTO', 'SYSTEM', 'EXTERNAL'] as const;
export type MessageAuthorType = (typeof MESSAGE_AUTHOR_TYPES)[number];

export const MESSAGE_STATUSES = ['QUEUED', 'SENT', 'DELIVERED', 'READ', 'FAILED'] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Holat faqat oldinga o'zgaradi (2.3.5). `FAILED` alohida qoida bilan. */
export const MESSAGE_STATUS_RANK: Record<Exclude<MessageStatus, 'FAILED'>, number> = {
  QUEUED: 0,
  SENT: 1,
  DELIVERED: 2,
  READ: 3,
};

export const COMPOSE_MODES = ['MESSAGE', 'NOTE', 'ADMIN_NOTE'] as const;
export type ComposeMode = (typeof COMPOSE_MODES)[number];

/** `failReason` kodlari (2.3.5). Adapter yangisini qo'sha oladi (satr). */
export const FAIL_REASONS = [
  'WINDOW_EXPIRED',
  'COMMENT_REPLY_EXPIRED',
  'NO_ADDRESS',
  'RECIPIENT_NOT_FOUND',
  'CHANNEL_DISCONNECTED',
  'CONTENT_UNSUPPORTED',
  'TEXT_NOT_APPROVED',
  'INSUFFICIENT_BALANCE',
  'QUIET_HOURS',
  'RATE_LIMITED',
  'NETWORK_ERROR',
  'PROVIDER_ERROR',
  'CLIENT_DELETED',
  'UNCONFIRMED',
] as const;
export type FailReason = (typeof FAIL_REASONS)[number] | (string & {});

/** Avto va tizim xabari maqsadi (2.3.1, S.9.5-1). */
export const MESSAGE_PURPOSES = [
  'STAGE_AUTO_MESSAGE',
  'NIGHT_AUTOREPLY',
  'STALE_LEAD_FINAL',
  'FORM_SMS',
  'ORDER_DELIVERED',
  'REMINDER_SMS',
  'TG_NOT_FOUND',
  'RECEIPT_CONFIRMED',
] as const;
export type MessagePurpose = (typeof MESSAGE_PURPOSES)[number] | (string & {});

/** Chatdagi hodisa qatorlari kodlari (`EVENT.payload.code`). Matnni frontend tarjima qiladi. */
export const MESSAGE_EVENT_CODES = [
  'INTERVENTION',
  'FORM_SUBMITTED',
  'COMPLAINT_CREATED',
  'PRODUCT_REQUEST_CREATED',
  'SEGMENT_MOVED',
  'TASK_COMPLETED',
  'INVOICE_PAID',
  'INVOICE_REFUNDED',
] as const;

export const CALL_RESULTS = ['RINGING', 'ANSWERED', 'MISSED', 'NO_ANSWER', 'BUSY'] as const;
export type CallResult = (typeof CALL_RESULTS)[number];

// --- Fayllar (2.11, S.2.4) ---

export const FILE_KINDS = ['IMAGE', 'VIDEO', 'AUDIO', 'VOICE', 'FILE', 'STICKER'] as const;
export type FileKind = (typeof FILE_KINDS)[number];
export const FILE_STATUSES = ['PENDING', 'READY', 'FAILED'] as const;
export type FileStatus = (typeof FILE_STATUSES)[number];
export const FILE_PURPOSES = [
  'CHAT_UPLOAD',
  'INBOUND_MEDIA',
  'CALL_RECORDING',
  'AUTO_MESSAGE',
  'PRICE_LIST',
  'SHOP_BANNER',
  'APK',
  'SYSTEM',
] as const;
export type FilePurpose = (typeof FILE_PURPOSES)[number];
export const FILE_VISIBILITIES = ['PRIVATE', 'PUBLIC'] as const;
export type FileVisibility = (typeof FILE_VISIBILITIES)[number];

/** 2.11.3: bajariladigan fayllar rad etiladi. */
export const FORBIDDEN_FILE_EXTENSIONS = [
  'exe',
  'msi',
  'bat',
  'cmd',
  'com',
  'scr',
  'ps1',
  'vbs',
  'jar',
  'sh',
] as const;

/** 2.11.4: brauzerda ochiladigan (`inline`) turlar. Qolganlari (svg, html ham) `attachment`. */
export function isInlineMime(mime: string): boolean {
  return (
    ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'].includes(mime) ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/')
  );
}

// --- Inbox ---

export const INBOX_FILTERS = ['ALL', 'UNSORTED', 'NEEDS_REPLY', 'MINE', 'STARRED'] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];

export const INTERVENTION_KINDS = ['MESSAGE', 'CALL'] as const;
export type InterventionKind = (typeof INTERVENTION_KINDS)[number];

export const TRANSCRIPT_STATUSES = ['PENDING', 'DONE', 'FAILED'] as const;

/** 2.8.4: standart sabablar (sozlama standarti). */
export const DEFAULT_INTERVENTION_REASONS = [
  {
    code: 'OWNER_AWAY',
    nameUz: "Mas'ul joyida yo'q",
    nameRu: 'Ответственного нет на месте',
    requiresComment: false,
  },
  {
    code: 'OWNER_OFF_HOURS',
    nameUz: "Mas'ul ish vaqtida emas",
    nameRu: 'Ответственный не в рабочее время',
    requiresComment: false,
  },
  {
    code: 'OWNER_BUSY',
    nameUz: "Mas'ul band",
    nameRu: 'Ответственный занят',
    requiresComment: false,
  },
  {
    code: 'OWNER_ASKED',
    nameUz: "Mas'ulning iltimosiga ko'ra",
    nameRu: 'По просьбе ответственного',
    requiresComment: false,
  },
  {
    code: 'CLIENT_ASKED',
    nameUz: "Mijoz shu xodimni so'radi",
    nameRu: 'Клиент попросил этого сотрудника',
    requiresComment: false,
  },
  { code: 'OTHER', nameUz: 'Boshqa sabab', nameRu: 'Другая причина', requiresComment: true },
];

// --- `payload` sxemalari (2.3.2). Noma'lum kalitlar olib tashlanadi (z.object standarti). ---

const latLng = { lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) };
export const locationInput = z
  .object({ ...latLng, label: z.string().trim().max(200).optional() })
  .strict();
export type LocationInput = z.infer<typeof locationInput>;

const durationPayload = z.object({ durationSec: z.number().int().min(0).optional() });
export const messagePayloadSchemas = {
  TEXT: z.object({
    igComment: z
      .object({
        commentId: z.string(),
        postUrl: z.string().optional(),
        mediaType: z.string().optional(),
      })
      .optional(),
    storyReply: z.object({ storyUrl: z.string() }).optional(),
    adCard: z
      .object({
        title: z.string().optional(),
        imageUrl: z.string().optional(),
        url: z.string().optional(),
      })
      .optional(),
  }),
  IMAGE: z.object({ width: z.number().int().optional(), height: z.number().int().optional() }),
  VIDEO: durationPayload,
  AUDIO: durationPayload,
  VOICE: durationPayload,
  FILE: z.object({}),
  STICKER: z.object({ externalStickerId: z.string().optional(), emoji: z.string().optional() }),
  LOCATION: z.object({ ...latLng, label: z.string().optional() }),
  CONTACT: z.object({ name: z.string(), phones: z.array(z.string()) }),
  CALL: z.object({
    callId: z.string(),
    result: z.enum(CALL_RESULTS),
    durationSec: z.number().int().min(0).optional(),
    answeredById: z.string().optional(),
  }),
  EVENT: z.object({ code: z.string(), params: z.record(z.string(), z.unknown()).default({}) }),
  NOTE: z.object({}),
  ADMIN_NOTE: z.object({}),
} satisfies Record<MessageType, z.ZodType>;

/** Umumiy qo'shimchalar (hamma turda bo'lishi mumkin): ogohlantirishlar, platforma, sandbox. */
const commonPayload = z.object({
  warnings: z.array(z.string()).optional(),
  source: z.literal('PLATFORM').optional(),
  sandbox: z.boolean().optional(),
});

/** Turga xos payloadni tekshirish va tozalash. */
export function parseMessagePayload(type: MessageType, payload: unknown): Record<string, unknown> {
  const base = commonPayload.parse(payload ?? {});
  const own = messagePayloadSchemas[type].parse(payload ?? {}) as Record<string, unknown>;
  return { ...own, ...Object.fromEntries(Object.entries(base).filter(([, v]) => v !== undefined)) };
}

// --- So'rov sxemalari ---

const uuid = z.uuid();
const version = z.number().int().min(0);
const booleanString = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((v) => v === true || v === 'true');
const csvList = <T extends readonly [string, ...string[]]>(values: T) =>
  z
    .string()
    .transform((s) =>
      s
        .split(',')
        .map((x) => x.trim())
        .filter(Boolean),
    )
    .pipe(z.array(z.enum(values)).min(1));

export const conversationsQuery = z.object({
  filter: z.enum(INBOX_FILTERS).default('ALL'),
  q: z.string().trim().max(100).optional(),
  ownerId: z.union([uuid, z.literal('none')]).optional(),
  channel: z.enum(CHANNELS).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().min(1).max(500).optional(),
});
export type ConversationsQuery = z.infer<typeof conversationsQuery>;

export const messagesQuery = z
  .object({
    limit: z.coerce.number().int().min(1).max(100).default(50),
    before: z.string().min(1).max(200).optional(),
    after: z.string().min(1).max(200).optional(),
    around: uuid.optional(),
    types: csvList(MESSAGE_TYPES).optional(),
    starred: booleanString.optional(),
  })
  .refine((q) => [q.before, q.after, q.around].filter(Boolean).length <= 1, {
    error: 'ONLY_ONE_CURSOR',
    path: ['before'],
  });
export type MessagesQuery = z.infer<typeof messagesQuery>;

export const messageSearchQuery = z.object({ q: z.string().trim().min(2).max(100) });

export const targetRef = z
  .object({
    channel: z.enum(CHANNELS),
    accountId: uuid,
    identityId: uuid.optional(),
    address: z.string().trim().min(1).max(100).optional(),
  })
  .strict();
export type TargetRef = z.infer<typeof targetRef>;

export const interventionReasonInput = z
  .object({ code: z.string().min(1).max(32), comment: z.string().trim().max(500).optional() })
  .strict();

export const sendMessageBody = z
  .object({
    clientMessageId: uuid,
    mode: z.enum(COMPOSE_MODES).default('MESSAGE'),
    text: z.string().max(10_000).optional(),
    fileIds: z.array(uuid).max(10).optional(),
    location: locationInput.optional(),
    sticker: z
      .union([
        z.object({ accountId: uuid, externalStickerId: z.string().min(1).max(200) }).strict(),
        z.object({ fileId: uuid }).strict(),
      ])
      .optional(),
    replyToId: uuid.optional(),
    target: targetRef.optional(),
    expectedOwnerId: uuid.nullable().optional(),
    interventionReason: interventionReasonInput.optional(),
    mentions: z.array(uuid).max(50).optional(),
    templateId: uuid.optional(),
  })
  .strict();
export type SendMessageBody = z.infer<typeof sendMessageBody>;

export const forwardMessageBody = z
  .object({
    toClientId: uuid,
    target: targetRef.optional(),
    clientMessageId: uuid,
    expectedOwnerId: uuid.nullable().optional(),
    interventionReason: interventionReasonInput.optional(),
  })
  .strict();
export type ForwardMessageBody = z.infer<typeof forwardMessageBody>;

export const draftPutBody = z
  .object({
    mode: z.enum(COMPOSE_MODES).default('MESSAGE'),
    text: z.string().max(10_000).default(''),
    replyToId: uuid.nullable().optional(),
    fileIds: z.array(uuid).max(10).default([]),
    targetKey: z.string().max(300).nullable().optional(),
  })
  .strict();
export type DraftPutBody = z.infer<typeof draftPutBody>;

/** 2.12.2: `trim`, kichik harf, `^[\p{L}\p{N}_-]{1,32}$`. */
export const templateCommand = z
  .string()
  .transform((s) => s.trim().replace(/^\//, '').toLowerCase())
  .pipe(z.string().regex(/^[\p{L}\p{N}_-]{1,32}$/u, { error: 'COMMAND_FORMAT' }));

export const templateCreateBody = z
  .object({
    segment: z.enum(SEGMENTS).nullable().default(null),
    command: templateCommand,
    name: z.string().trim().min(1).max(100),
    textUz: z.string().max(4000).default(''),
    textRu: z.string().max(4000).default(''),
    channels: z.array(z.enum(CHANNELS)).max(CHANNELS.length).default([]),
    position: z.number().int().min(0).max(100_000).optional(),
  })
  .strict();
export type TemplateCreateBody = z.infer<typeof templateCreateBody>;

export const templatePatchBody = z
  .object({
    segment: z.enum(SEGMENTS).nullable().optional(),
    command: templateCommand.optional(),
    name: z.string().trim().min(1).max(100).optional(),
    textUz: z.string().max(4000).optional(),
    textRu: z.string().max(4000).optional(),
    channels: z.array(z.enum(CHANNELS)).max(CHANNELS.length).optional(),
    position: z.number().int().min(0).max(100_000).optional(),
    version,
  })
  .strict();
export type TemplatePatchBody = z.infer<typeof templatePatchBody>;

export const templateOrderBody = z.object({ ids: z.array(uuid).min(1).max(1000) }).strict();
export const templateRenderBody = z.object({ clientId: uuid }).strict();

export const interventionsQuery = z.object({
  userId: uuid.optional(),
  ownerId: uuid.optional(),
  clientId: uuid.optional(),
  kind: z.enum(INTERVENTION_KINDS).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: uuid.optional(),
});
export type InterventionsQuery = z.infer<typeof interventionsQuery>;

export const channelAccountCreateBody = z
  .object({
    channel: z.literal('TEST'),
    name: z.string().trim().min(1).max(100),
    externalAccountId: z.string().trim().min(1).max(200).optional(),
    leadSourceId: uuid.nullable().optional(),
    isDefault: z.boolean().default(false),
    isActive: z.boolean().default(true),
    config: z.record(z.string(), z.unknown()).default({}),
  })
  .strict();
export type ChannelAccountCreateBody = z.infer<typeof channelAccountCreateBody>;

export const channelAccountPatchBody = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    leadSourceId: uuid.nullable().optional(),
    isDefault: z.boolean().optional(),
    isActive: z.boolean().optional(),
    config: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type ChannelAccountPatchBody = z.infer<typeof channelAccountPatchBody>;

export const aiSuggestBody = z
  .object({ hint: z.string().max(1000).optional(), targetKey: z.string().max(300).optional() })
  .strict();

// --- TEST kanali simulyatsiyasi (2.10.5) ---

export const testInboundBody = z
  .object({
    accountId: uuid,
    from: z
      .object({
        externalId: z.string().min(1).max(200),
        username: z.string().max(100).optional(),
        displayName: z.string().max(200).optional(),
        phone: z.string().max(50).optional(),
        avatarUrl: z
          .string()
          .max(2000)
          .refine((v) => /^https?:\/\//i.test(v), { error: 'URL_SCHEME' })
          .optional(),
      })
      .strict(),
    type: z.enum(MESSAGE_TYPES).default('TEXT'),
    text: z.string().max(10_000).optional(),
    fileId: uuid.optional(),
    location: locationInput.optional(),
    contact: z
      .object({ name: z.string(), phones: z.array(z.string()) })
      .strict()
      .optional(),
    replyToExternalId: z.string().max(200).optional(),
    externalId: z.string().min(1).max(200).optional(),
    albumId: z.string().max(200).optional(),
    at: z.coerce.date().optional(),
    echo: z.boolean().optional(),
    platformAuto: z.boolean().optional(),
    phones: z.array(z.string()).max(10).optional(),
  })
  .strict();
export type TestInboundBody = z.infer<typeof testInboundBody>;

export const testStatusBody = z
  .object({
    messageId: uuid,
    status: z.enum(['DELIVERED', 'READ', 'FAILED']),
    reason: z.string().max(50).optional(),
  })
  .strict();
export const testReadUpToBody = z
  .object({ accountId: uuid, externalId: z.string().min(1).max(200), at: z.coerce.date() })
  .strict();
export const testEditBody = z
  .object({ accountId: uuid, externalId: z.string().min(1).max(200), text: z.string().max(10_000) })
  .strict();
export const testDeleteBody = z
  .object({ accountId: uuid, externalId: z.string().min(1).max(200) })
  .strict();
export const testOutboxQuery = z.object({ accountId: uuid });
