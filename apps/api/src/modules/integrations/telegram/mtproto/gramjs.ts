import { createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { randomInt } from 'node:crypto';
import type * as TP from 'teleproto';
import { logger } from '../../../../lib/logger.js';
import {
  LOGGED_OUT_CODES,
  MtprotoError,
  type MtprotoClient,
  type MtprotoClientOptions,
  type TgMediaInfo,
  type TgMessageInfo,
  type TgPeerRef,
  type TgSendInput,
  type TgStickerInfo,
  type TgUpdate,
  type TgUserInfo,
} from './client.js';

/**
 * `MtprotoClient` ning haqiqiy amalga oshirilishi: `teleproto` (GramJS'ning faol davomi, API bir
 * xil: `TelegramClient`, `StringSession`, `Api`). Kutubxona faqat shu faylda; dinamik yuklanadi,
 * shuning uchun api/worker jarayonlari va testlar uni xotiraga olmaydi.
 *
 * `random_id` uchun xom `messages.sendMessage` / `messages.sendMedia` ishlatiladi (yuqori darajali
 * `sendMessage` tasodifiy ID yaratadi — idempotentlik yo'qoladi).
 */

type Mod = typeof TP;
type TgClient = InstanceType<Mod['TelegramClient']>;
type BigInteger = ReturnType<Mod['helpers']['returnBigInt']>;

let modP: Promise<Mod> | null = null;
function load(): Promise<Mod> {
  modP ??= import('teleproto').then((m) => (m as unknown as { default?: Mod }).default ?? m);
  return modP;
}

const s = (v: unknown): string | null =>
  v === undefined || v === null
    ? null
    : typeof v === 'string'
      ? v
      : // `big-integer` / `bigint` / son — hammasida `toString()` o'nlik satr beradi.
        (v as { toString(): string }).toString();

function wrap(err: unknown): never {
  throw MtprotoError.from(err) ?? err;
}

export async function createGramJsClient(o: MtprotoClientOptions): Promise<MtprotoClient> {
  const mod = await load();
  const { Api, helpers, password, events } = mod;
  const big = (v: string | number): BigInteger => helpers.returnBigInt(v);
  const session = new mod.sessions.StringSession(o.session);
  const client: TgClient = new mod.TelegramClient(session, o.apiId, o.apiHash, {
    connectionRetries: 5,
    autoReconnect: true,
    catchUp: true,
  });
  try {
    client.setLogLevel('error' as never);
  } catch {
    /* eski versiyada yo'q */
  }
  const handlers: Array<(u: TgUpdate) => void> = [];
  const emit = (u: TgUpdate) => {
    for (const h of handlers) {
      try {
        h(u);
      } catch (err) {
        logger.warn({ err }, 'MTProto hodisa ishlovchisi xato berdi');
      }
    }
  };
  // Kirish ma'lumoti (`access_hash`) kesh: foydalanuvchiga ID bo'yicha yozish uchun.
  const hashes = new Map<string, string>();

  const userOf = (u: unknown): TgUserInfo | null => {
    const x = u as {
      className?: string;
      id?: unknown;
      accessHash?: unknown;
      username?: string;
      firstName?: string;
      lastName?: string;
      phone?: string;
      bot?: boolean;
      self?: boolean;
    };
    if (!x || x.className !== 'User') return null;
    const id = s(x.id)!;
    const accessHash = s(x.accessHash);
    if (accessHash) hashes.set(id, accessHash);
    return {
      id,
      accessHash,
      username: x.username ?? null,
      firstName: x.firstName ?? null,
      lastName: x.lastName ?? null,
      phone: x.phone ?? null,
      isBot: !!x.bot,
      isSelf: !!x.self,
    };
  };

  const peerOf = (p: unknown): { id: string; type: 'user' | 'chat' | 'channel' } | null => {
    const x = p as { className?: string; userId?: unknown; chatId?: unknown; channelId?: unknown };
    if (!x) return null;
    if (x.className === 'PeerUser') return { id: s(x.userId)!, type: 'user' };
    if (x.className === 'PeerChat') return { id: s(x.chatId)!, type: 'chat' };
    if (x.className === 'PeerChannel') return { id: s(x.channelId)!, type: 'channel' };
    return null;
  };

  const mediaOf = (m: unknown): TgMediaInfo | null => {
    const x = m as {
      className?: string;
      document?: {
        className?: string;
        mimeType?: string;
        size?: unknown;
        attributes?: Array<{ className?: string; voice?: boolean; fileName?: string }>;
      };
      geo?: { className?: string; lat?: number; long?: number };
      title?: string;
      phoneNumber?: string;
      firstName?: string;
      lastName?: string;
    };
    if (!x?.className) return null;
    switch (x.className) {
      case 'MessageMediaPhoto':
        return { kind: 'IMAGE', mime: 'image/jpeg', name: null, size: null };
      case 'MessageMediaDocument': {
        const d = x.document;
        if (!d || d.className !== 'Document') return null;
        const attrs = d.attributes ?? [];
        const fileName = attrs.find((a) => a.className === 'DocumentAttributeFilename')?.fileName;
        const audio = attrs.find((a) => a.className === 'DocumentAttributeAudio');
        const kind: TgMediaInfo['kind'] = attrs.some(
          (a) => a.className === 'DocumentAttributeSticker',
        )
          ? 'STICKER'
          : audio?.voice
            ? 'VOICE'
            : audio
              ? 'AUDIO'
              : attrs.some((a) => a.className === 'DocumentAttributeVideo')
                ? 'VIDEO'
                : (d.mimeType ?? '').startsWith('image/')
                  ? 'IMAGE'
                  : 'FILE';
        return { kind, mime: d.mimeType ?? null, name: fileName ?? null, size: Number(d.size) };
      }
      case 'MessageMediaGeo':
      case 'MessageMediaVenue':
      case 'MessageMediaGeoLive':
        if (x.geo?.className !== 'GeoPoint') return null;
        return {
          kind: 'LOCATION',
          location: { lat: x.geo.lat!, lng: x.geo.long!, label: x.title ?? null },
        };
      case 'MessageMediaContact':
        return {
          kind: 'CONTACT',
          contact: {
            name: [x.firstName, x.lastName].filter(Boolean).join(' ') || (x.phoneNumber ?? ''),
            phone: x.phoneNumber ?? '',
          },
        };
      default:
        return null;
    }
  };

  const messageOf = (m: unknown, sender?: unknown): TgMessageInfo | null => {
    const x = m as {
      className?: string;
      id: number;
      out?: boolean;
      date: number;
      message?: string;
      peerId?: unknown;
      editDate?: number;
      replyTo?: { replyToMsgId?: number };
      groupedId?: unknown;
      media?: unknown;
    };
    if (x?.className !== 'Message') return null;
    const peer = peerOf(x.peerId);
    if (!peer) return null;
    return {
      peerId: peer.id,
      peerType: peer.type,
      id: x.id,
      out: !!x.out,
      date: x.date,
      text: x.message ?? '',
      editDate: x.editDate ?? null,
      replyToMsgId: x.replyTo?.replyToMsgId ?? null,
      groupedId: s(x.groupedId),
      media: mediaOf(x.media),
      sender: sender ? userOf(sender) : null,
    };
  };

  async function inputPeer(p: TgPeerRef): Promise<unknown> {
    if (p.userId) {
      const hash = p.accessHash ?? hashes.get(p.userId);
      if (hash) return new Api.InputPeerUser({ userId: big(p.userId), accessHash: big(hash) });
      try {
        return await client.getInputEntity(big(p.userId));
      } catch {
        /* keshda yo'q — username bilan urinib ko'riladi */
      }
    }
    if (p.username) return await client.getInputEntity(p.username);
    throw new MtprotoError('PEER_ID_INVALID');
  }

  /** Javobdan yangi xabar ID'si (`random_id` bo'yicha). */
  function sentId(res: unknown, randomId: string): number | null {
    const r = res as {
      className?: string;
      id?: number;
      updates?: Array<{ className?: string; id?: number; randomId?: unknown; message?: unknown }>;
    };
    if (r?.className === 'UpdateShortSentMessage' && typeof r.id === 'number') return r.id;
    for (const u of r?.updates ?? []) {
      if (u.className === 'UpdateMessageID' && s(u.randomId) === randomId) return u.id ?? null;
    }
    for (const u of r?.updates ?? []) {
      if (u.className === 'UpdateNewMessage') {
        const msg = u.message as { id?: number } | undefined;
        if (typeof msg?.id === 'number') return msg.id;
      }
    }
    return null;
  }

  // --- Hodisalar ---
  client.addEventHandler(async (ev: unknown) => {
    const e = ev as { message: unknown; isPrivate?: boolean };
    const raw = e.message as { getSender?: () => Promise<unknown> };
    const sender = await raw.getSender?.().catch(() => null);
    const msg = messageOf(e.message, sender);
    if (msg) emit({ kind: 'message', message: msg });
  }, new events.NewMessage({}));
  client.addEventHandler(async (ev: unknown) => {
    const e = ev as { message: unknown };
    const raw = e.message as { getSender?: () => Promise<unknown> };
    const sender = await raw.getSender?.().catch(() => null);
    const msg = messageOf(e.message, sender);
    if (msg) emit({ kind: 'edited', message: msg });
  }, new events.EditedMessage({}));
  client.addEventHandler((ev: unknown) => {
    const e = ev as { deletedIds: number[]; peer?: unknown };
    const peer = peerOf(e.peer);
    emit({ kind: 'deleted', peerId: peer?.id ?? null, ids: e.deletedIds });
  }, new events.DeletedMessage({}));
  client.addEventHandler(
    (u: unknown) => {
      const x = u as { className?: string; peer?: unknown; maxId?: number };
      if (x.className !== 'UpdateReadHistoryOutbox') return;
      const peer = peerOf(x.peer);
      if (peer?.type === 'user') emit({ kind: 'readOutbox', peerId: peer.id, maxId: x.maxId ?? 0 });
    },
    new events.Raw({ types: [Api.UpdateReadHistoryOutbox] }),
  );

  const api: MtprotoClient = {
    async connect() {
      await client.connect().catch(wrap);
    },
    async disconnect() {
      await client.disconnect().catch(() => undefined);
    },
    isConnected: () => !!client.connected,
    exportSession: () => client.session.save() as unknown as string,

    async sendCode(phone) {
      try {
        const r = (await client.invoke(
          new Api.auth.SendCode({
            phoneNumber: phone,
            apiId: o.apiId,
            apiHash: o.apiHash,
            settings: new Api.CodeSettings({}),
          }),
        )) as { phoneCodeHash?: string };
        if (!r.phoneCodeHash) throw new MtprotoError('SEND_CODE_UNAVAILABLE');
        return { phoneCodeHash: r.phoneCodeHash };
      } catch (err) {
        wrap(err);
      }
    },

    async signIn(input) {
      try {
        const r = (await client.invoke(
          new Api.auth.SignIn({
            phoneNumber: input.phone,
            phoneCodeHash: input.phoneCodeHash,
            phoneCode: input.code,
          }),
        )) as { className?: string; user?: unknown };
        const user = userOf(r.user);
        if (!user) throw new MtprotoError('SIGN_UP_REQUIRED');
        return { user };
      } catch (err) {
        const e = MtprotoError.from(err);
        if (e?.code === 'SESSION_PASSWORD_NEEDED') {
          const pwd = (await client.invoke(new Api.account.GetPassword())) as { hint?: string };
          return { needPassword: true as const, hint: pwd.hint ?? null };
        }
        wrap(err);
      }
    },

    async checkPassword(pass) {
      try {
        const pwd = await client.invoke(new Api.account.GetPassword());
        const srp = await password.computeCheck(pwd, pass);
        const r = (await client.invoke(new Api.auth.CheckPassword({ password: srp }))) as {
          user?: unknown;
        };
        const user = userOf(r.user);
        if (!user) throw new MtprotoError('SIGN_UP_REQUIRED');
        return { user };
      } catch (err) {
        wrap(err);
      }
    },

    async getMe() {
      try {
        const me = userOf(await client.getMe());
        if (!me) throw new MtprotoError('AUTH_KEY_UNREGISTERED');
        return me;
      } catch (err) {
        wrap(err);
      }
    },

    async logOut() {
      await client.invoke(new Api.auth.LogOut()).catch(wrap);
    },

    async resolvePhone(phone) {
      const digits = phone.replace(/\D/g, '');
      try {
        const r = (await client.invoke(new Api.contacts.ResolvePhone({ phone: digits }))) as {
          users?: unknown[];
        };
        const u = (r.users ?? []).map(userOf).find((x) => x && !x.isBot);
        if (u) return u;
      } catch (err) {
        const e = MtprotoError.from(err);
        if (e && LOGGED_OUT_CODES.has(e.code)) throw e;
        if (e?.code === 'FLOOD_WAIT') throw e;
        // PHONE_NOT_OCCUPIED va h.k. — kontakt sifatida import qilib ko'riladi.
      }
      try {
        const r = (await client.invoke(
          new Api.contacts.ImportContacts({
            contacts: [
              new Api.InputPhoneContact({
                clientId: big(randomInt(1, 2_000_000_000)),
                phone: digits,
                firstName: `+${digits}`,
                lastName: '',
              }),
            ],
          }),
        )) as { users?: unknown[] };
        return (r.users ?? []).map(userOf).find((x) => x && !x.isBot) ?? null;
      } catch (err) {
        wrap(err);
      }
    },

    async sendMessage(input: TgSendInput) {
      try {
        const peer = await inputPeer(input.peer);
        const randomId = big(input.randomId);
        const replyTo = input.replyToMsgId
          ? new Api.InputReplyToMessage({ replyToMsgId: input.replyToMsgId })
          : undefined;
        let media: unknown = null;
        if (input.location) {
          media = new Api.InputMediaGeoPoint({
            geoPoint: new Api.InputGeoPoint({ lat: input.location.lat, long: input.location.lng }),
          });
        } else if (input.sticker) {
          media = new Api.InputMediaDocument({
            id: new Api.InputDocument({
              id: big(input.sticker.id),
              accessHash: big(input.sticker.accessHash),
              fileReference: Buffer.from(input.sticker.fileReference, 'base64url'),
            }),
          });
        } else if (input.file) {
          const f = input.file;
          const size = f.size || (await stat(f.path)).size;
          const uploaded = await client.uploadFile({
            file: new mod.client.uploads.CustomFile(f.name, size, f.path),
            workers: 1,
          });
          media =
            f.kind === 'IMAGE'
              ? new Api.InputMediaUploadedPhoto({ file: uploaded })
              : new Api.InputMediaUploadedDocument({
                  file: uploaded,
                  mimeType: f.mime,
                  attributes: [
                    new Api.DocumentAttributeFilename({ fileName: f.name }),
                    ...(f.kind === 'VOICE'
                      ? [new Api.DocumentAttributeAudio({ voice: true, duration: 0 })]
                      : []),
                  ],
                });
        }
        const res = media
          ? await client.invoke(
              new Api.messages.SendMedia({
                peer: peer as never,
                media: media as never,
                message: input.text ?? '',
                randomId,
                ...(replyTo ? { replyTo } : {}),
              }),
            )
          : await client.invoke(
              new Api.messages.SendMessage({
                peer: peer as never,
                message: input.text ?? '',
                randomId,
                noWebpage: false,
                ...(replyTo ? { replyTo } : {}),
              }),
            );
        const id = sentId(res, input.randomId);
        return id === null ? null : { id };
      } catch (err) {
        wrap(err);
      }
    },

    async getHistory(p, limit) {
      try {
        const peer = await inputPeer(p);
        const r = (await client.invoke(
          new Api.messages.GetHistory({ peer: peer as never, limit, offsetId: 0, addOffset: 0 }),
        )) as { messages?: unknown[]; users?: unknown[] };
        const users = new Map(
          (r.users ?? [])
            .map(userOf)
            .filter((u): u is TgUserInfo => !!u)
            .map((u) => [u.id, u]),
        );
        const out: TgMessageInfo[] = [];
        for (const m of r.messages ?? []) {
          const msg = messageOf(m);
          if (!msg) continue;
          msg.sender = msg.out ? null : (users.get(msg.peerId) ?? null);
          out.push(msg);
        }
        return out;
      } catch (err) {
        wrap(err);
      }
    },

    async downloadMedia(p, messageId, toPath) {
      try {
        const peer = await inputPeer(p);
        const list = await client.getMessages(peer as never, { ids: messageId });
        const msg = list[0];
        if (!msg?.media) throw new MtprotoError('MEDIA_EMPTY');
        const buf = await client.downloadMedia(msg, {});
        if (!buf || typeof buf === 'string') throw new MtprotoError('MEDIA_EMPTY');
        await new Promise<void>((resolve, reject) => {
          const w = createWriteStream(toPath);
          w.on('error', reject);
          w.end(buf, resolve);
        });
        return { size: buf.length };
      } catch (err) {
        wrap(err);
      }
    },

    async listStickers() {
      try {
        const out: TgStickerInfo[] = [];
        const take = (
          docs: unknown[] | undefined,
          packs?: Array<{ emoticon?: string; documents?: unknown[] }>,
        ) => {
          const emojiOf = new Map<string, string>();
          for (const p of packs ?? [])
            for (const d of p.documents ?? []) if (p.emoticon) emojiOf.set(s(d)!, p.emoticon);
          for (const d of docs ?? []) {
            const x = d as {
              className?: string;
              id?: unknown;
              accessHash?: unknown;
              fileReference?: Buffer;
            };
            if (x.className !== 'Document') continue;
            const id = s(x.id)!;
            if (out.some((o) => o.id === id)) continue;
            out.push({
              id,
              accessHash: s(x.accessHash)!,
              fileReference: Buffer.from(x.fileReference ?? []).toString('base64url'),
              emoji: emojiOf.get(id) ?? null,
            });
          }
        };
        const fav = (await client.invoke(new Api.messages.GetFavedStickers({ hash: big(0) }))) as {
          stickers?: unknown[];
          packs?: Array<{ emoticon?: string; documents?: unknown[] }>;
        };
        take(fav.stickers, fav.packs);
        const recent = (await client.invoke(
          new Api.messages.GetRecentStickers({ hash: big(0) }),
        )) as { stickers?: unknown[]; packs?: Array<{ emoticon?: string; documents?: unknown[] }> };
        take(recent.stickers, recent.packs);
        return out;
      } catch (err) {
        wrap(err);
      }
    },

    async catchUp() {
      await client.catchUp().catch((err: unknown) => {
        const e = MtprotoError.from(err);
        if (e && LOGGED_OUT_CODES.has(e.code)) emit({ kind: 'loggedOut', code: e.code });
      });
    },

    onUpdate(h) {
      handlers.push(h);
    },
  };
  return api;
}
