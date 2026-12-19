import type { Permission } from '@azauto/shared';
import { prisma, type Db } from '../../lib/prisma.js';
import { getAdapter, loadAccounts } from './channels.js';
import { fileContentUrl, fileSelect, signFileToken, type FileRow } from '../files/files.service.js';
import { getBasicUsers } from '../users/users.service.js';
import type { MessageRow } from './append.js';

/** Xabar DTO (2.6.2) va suhbat qatori (2.5.2). Ro'yxatlarda N+1 yo'q (A.7). */

export interface Viewer {
  userId: string;
  sessionId: string;
  permissions: ReadonlySet<Permission>;
}

export const canSeeAdminNotes = (v: Viewer | null) =>
  !!v && v.permissions.has('messages.adminNotes');
/** `failDetail` faqat adminga (2.6.2). */
const isAdmin = (v: Viewer | null) => !!v && v.permissions.has('clients.readAll');

function fileDto(f: FileRow | undefined, viewer: Viewer | null) {
  if (!f || f.deletedAt) return null;
  const t = viewer && f.status === 'READY' ? signFileToken(f.id, viewer) : null;
  return {
    id: f.id,
    name: f.originalName,
    mime: f.mime,
    size: Number(f.sizeBytes),
    kind: f.kind,
    status: f.status,
    url: t ? fileContentUrl(f.id, t) : null,
    previewUrl: t && f.previewKey ? fileContentUrl(f.id, t, 'preview') : null,
    width: f.width,
    height: f.height,
    durationSec: f.durationSec,
  };
}

export type MessageDto = Awaited<ReturnType<typeof toMessageDtos>>[number];

/**
 * Xabarlar DTO'si. `viewer = null` — socket uchun (havola sessiyaga bog'langan, shuning uchun
 * `file.url` bo'lmaydi; frontend `GET …/messages?after=` bilan oladi).
 */
export async function toMessageDtos(rows: MessageRow[], viewer: Viewer | null, db: Db = prisma) {
  if (!rows.length) return [];
  const userIds = new Set<string>();
  for (const r of rows) {
    if (r.userId) userIds.add(r.userId);
    if (r.ownerIdAtSend) userIds.add(r.ownerIdAtSend);
  }
  const fileIds = [...new Set(rows.map((r) => r.fileId).filter((x): x is string => !!x))];
  const replyIds = [...new Set(rows.map((r) => r.replyToId).filter((x): x is string => !!x))];
  const accountIds = [
    ...new Set(rows.map((r) => r.channelAccountId).filter((x): x is string => !!x)),
  ];
  const ids = rows.map((r) => r.id);
  const [users, files, replies, accounts, transcripts] = await Promise.all([
    getBasicUsers([...userIds], db),
    fileIds.length
      ? db.file.findMany({ where: { id: { in: fileIds } }, select: fileSelect })
      : Promise.resolve([]),
    replyIds.length
      ? db.message.findMany({
          where: { id: { in: replyIds } },
          select: {
            id: true,
            clientId: true,
            type: true,
            text: true,
            authorType: true,
            clientDeletedAt: true,
          },
        })
      : Promise.resolve([]),
    accountIds.length ? loadAccounts(db, { ids: accountIds }) : Promise.resolve([]),
    db.messageTranscript.findMany({ where: { messageId: { in: ids } } }),
  ]);
  const userName = new Map(users.map((u) => [u.id, u.name]));
  const fileMap = new Map(files.map((f) => [f.id, f]));
  const replyMap = new Map(replies.map((m) => [m.id, m]));
  const accMap = new Map(accounts.map((a) => [a.id, a]));
  const trMap = new Map(transcripts.map((t) => [t.messageId, t]));
  const policyOf = (accountId: string | null) => {
    const a = accountId ? accMap.get(accountId) : undefined;
    const ad = a ? getAdapter(a.channel) : null;
    return a && ad ? ad.capabilities(a).deletedContentPolicy : 'MARK';
  };

  return rows.map((r) => {
    const payload = (r.payload ?? {}) as Record<string, unknown>;
    const hidden = !!r.clientDeletedAt && policyOf(r.channelAccountId) === 'HIDE';
    const acc = r.channelAccountId ? accMap.get(r.channelAccountId) : undefined;
    // Boshqa mijoz xabari iqtibos qilinmaydi; admin izohi matni ruxsatsiz ko'rinmaydi.
    const repRow = r.replyToId ? replyMap.get(r.replyToId) : undefined;
    const rep = repRow && repRow.clientId === r.clientId ? repRow : undefined;
    const repHidden =
      !!rep && (!!rep.clientDeletedAt || (rep.type === 'ADMIN_NOTE' && !canSeeAdminNotes(viewer)));
    const tr = trMap.get(r.id);
    const { warnings, ...rest } = payload as { warnings?: string[] };
    return {
      id: r.id,
      clientId: r.clientId,
      dealId: r.dealId,
      direction: r.direction,
      type: r.type,
      authorType: r.authorType,
      author: r.userId ? { id: r.userId, name: userName.get(r.userId) ?? null } : null,
      channel: r.channel,
      account: acc ? { id: acc.id, name: acc.name } : null,
      address: r.address,
      text: hidden ? null : r.text,
      payload: hidden ? {} : rest,
      clientDeleted: !!r.clientDeletedAt,
      editedAt: r.editedAt,
      file: hidden ? null : fileDto(r.fileId ? fileMap.get(r.fileId) : undefined, viewer),
      replyTo: rep
        ? {
            id: rep.id,
            type: rep.type,
            text: repHidden ? null : (rep.text?.slice(0, 100) ?? null),
            authorType: rep.authorType,
          }
        : null,
      forwardedFromId: r.forwardedFromId,
      mentions: r.mentions,
      status: r.status,
      failReason: r.failReason,
      ...(isAdmin(viewer) ? { failDetail: r.failDetail } : {}),
      attempts: r.attempts,
      purpose: r.purpose,
      sentAt: r.sentAt,
      deliveredAt: r.deliveredAt,
      readAt: r.readAt,
      failedAt: r.failedAt,
      occurredAt: r.occurredAt,
      batchId: r.batchId,
      starred: !!r.starredAt,
      ownerAtSend: r.ownerIdAtSend
        ? { id: r.ownerIdAtSend, name: userName.get(r.ownerIdAtSend) ?? null }
        : null,
      transcript: tr
        ? { status: tr.status, text: tr.text, analysis: tr.analysis, error: tr.error }
        : null,
      warnings: warnings ?? [],
    };
  });
}

// --- Suhbat qatori (2.5.2) ---

export type ConversationRow = NonNullable<
  Awaited<ReturnType<typeof prisma.conversation.findUnique>>
>;

export interface PresenceEntry {
  userId: string;
  name: string | null;
  expiresAt: string;
}
export interface Presence {
  viewers: PresenceEntry[];
  typers: PresenceEntry[];
}

export async function toConversationRows(
  convs: ConversationRow[],
  opts: { userId?: string; presence?: Map<string, Presence>; db?: Db } = {},
) {
  const db = opts.db ?? prisma;
  if (!convs.length) return [];
  const ids = convs.map((c) => c.clientId);
  const [clients, stars, owners] = await Promise.all([
    db.client.findMany({
      where: { id: { in: ids } },
      select: { id: true, number: true, name: true, avatarUrl: true },
    }),
    opts.userId
      ? db.clientStar.findMany({
          where: { userId: opts.userId, clientId: { in: ids } },
          select: { clientId: true },
        })
      : Promise.resolve([]),
    getBasicUsers(
      convs.map((c) => c.ownerId).filter((x): x is string => !!x),
      db,
    ),
  ]);
  const cMap = new Map(clients.map((c) => [c.id, c]));
  const starred = new Set(stars.map((s) => s.clientId));
  const ownerName = new Map(owners.map((u) => [u.id, u.name]));
  return convs.map((c) => {
    const cl = cMap.get(c.clientId);
    return {
      clientId: c.clientId,
      clientNumber: cl?.number ?? null,
      name: cl?.name ?? null,
      avatarUrl: cl?.avatarUrl ?? null,
      ...(opts.userId ? { starred: starred.has(c.clientId) } : {}),
      segment: c.segment,
      ownerId: c.ownerId,
      ownerName: c.ownerId ? (ownerName.get(c.ownerId) ?? null) : null,
      activeDealId: c.activeDealId,
      activeDealStatus: c.activeDealStatus,
      needsReply: c.needsReply,
      unreadCount: c.unreadCount,
      lastReadAt: c.lastReadAt,
      channel: c.lastMessageChannel ?? c.channels[0] ?? null,
      channels: c.channels,
      lastMessage: {
        id: c.lastMessageId,
        type: c.lastMessageType,
        preview: c.lastMessagePreview,
        direction: c.lastMessageDirection,
        authorType: c.lastMessageAuthorType,
        channel: c.lastMessageChannel,
        status: c.lastMessageStatus,
        at: c.lastMessageAt,
      },
      lastInboundAt: c.lastInboundAt,
      lastInboundPreview: c.lastInboundPreview,
      lastInboundChannel: c.lastInboundChannel,
      ...(opts.presence
        ? { presence: opts.presence.get(c.clientId) ?? { viewers: [], typers: [] } }
        : {}),
    };
  });
}
