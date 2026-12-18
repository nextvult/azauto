import type {
  ChannelAccountView,
  ChannelAdapter,
  OutboundSendRequest,
  RawWebhookRequest,
  SendResult,
} from '../../conversations/channels.js';
import { asObj } from './common.js';
import { fetchCdnMedia, metaCapabilities } from './instagram.js';
import { parseMessagingItem, sendDirect } from './messaging.js';

/**
 * Facebook Messenger (9.7). Kiruvchi `page` hodisalari sof `parseWebhook` bilan 2-modul
 * `inbound` oqimidan o'tadi; chiquvchi — Send API (24 soat / 7 kun `HUMAN_AGENT`).
 */

export async function sendMessenger(req: OutboundSendRequest): Promise<SendResult> {
  if (!req.to.identity) {
    // Lead Ads orqali kelgan (faqat telefoni bor) mijoz — darhol (9.30, 5-qaror).
    return { ok: false, reason: 'NO_ADDRESS', retryable: false, detail: 'MSG_NO_IDENTITY' };
  }
  return sendDirect(req, { id: req.to.identity.externalId });
}

export const messengerAdapter: ChannelAdapter = {
  channel: 'MESSENGER',
  capabilities: (a: ChannelAccountView) => ({
    ...metaCapabilities(a),
    deletedContentPolicy: 'MARK',
  }),
  send: sendMessenger,
  preflight(req) {
    return req.to.identity
      ? { ok: true, warnings: [] }
      : { ok: false, reason: 'NO_ADDRESS', detail: 'MSG_NO_IDENTITY' };
  },
  parseWebhook(req: RawWebhookRequest, account: ChannelAccountView) {
    return Promise.resolve(parseMessagingItem(asObj(asObj(req.body).item), account));
  },
  fetchMedia: (ref) => fetchCdnMedia(ref),
};
