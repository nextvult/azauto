import type { QueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/auth/authStore';
import { registerRealtimeHandlers } from '@/realtime/registry';
import { conversationKeys } from '../keys';
import type { Message } from '../types';
import { listMessages } from './api';
import { findMessage, patchMessage, upsertMessages, type MessagesData } from './messageCache';
import { holdIfSending, patchHeld } from './pending';
import { updateMessages } from './queries';

// F.6.2: `message.created` / `message.updated` → ochiq chat keshi. Server bu hodisalarni faqat
// `conv:{clientId}` xonasiga yuboradi (chat ochilganda `conversation.join`), shuning uchun kesh
// faqat ochiq suhbat uchun bor; yo'q bo'lsa hech narsa qilinmaydi (ochilganda yangidan olinadi).

const cached = (qc: QueryClient, clientId: string) =>
  qc.getQueryData<MessagesData>(conversationKeys.messages(clientId));

/**
 * Socket'dagi xabarda imzolangan havola yo'q (TZ 2-modul qaror 26): faylli xabar API orqali
 * qayta olinadi (`around=id`) va faqat shu xabar yangilanadi — qo'shnilari ro'yxatga qo'shilmaydi.
 */
export async function refreshMessage(qc: QueryClient, clientId: string, id: string) {
  try {
    const page = await listMessages(clientId, { around: id });
    const fresh = page.items.find((m) => m.id === id);
    if (fresh) updateMessages(qc, clientId, (d) => upsertMessages(d, [fresh]));
  } catch {
    // Havola olinmadi: pufak «fayl yuklanmoqda» holatida qoladi, keyingi ochilishda tuzaladi.
  }
}

const needsUrl = (m: Message) => !!m.file && !m.file.url && m.file.status === 'READY';

export function registerChatRealtime(): () => void {
  return registerRealtimeHandlers({
    // Mijoz ismi o'zgardi (kartada yoki boshqa xodim): ochiq chat sarlavhasi eski ismda qolmasin.
    // `exact` — xabarlar keshi (`detail(id)` ostida) qayta olinmaydi.
    'client.updated': ({ clientId, fields }, { queryClient }) => {
      if (!fields.includes('name')) return;
      const key = conversationKeys.detail(clientId);
      if (!queryClient.getQueryData(key)) return;
      void queryClient.invalidateQueries({ queryKey: key, exact: true });
    },
    'message.created': (payload, { queryClient }) => {
      const msg = payload as unknown as Message;
      if (!msg.id || !cached(queryClient, msg.clientId)) return;
      const me = useAuthStore.getState().user?.id;
      // O'z xabarim POST javobidan oldin keldi — javob optimistic'ni almashtiradi (pending.ts).
      if (holdIfSending(msg, me)) return;
      updateMessages(queryClient, msg.clientId, (d) => upsertMessages(d, [msg]));
      const now = findMessage(cached(queryClient, msg.clientId), msg.id);
      if (now && needsUrl(now)) void refreshMessage(queryClient, msg.clientId, msg.id);
    },
    'message.updated': ({ clientId, messageId, changes }, { queryClient }) => {
      if (patchHeld(clientId, messageId, changes ?? {})) return;
      if (!findMessage(cached(queryClient, clientId), messageId)) return;
      if (!changes) {
        void refreshMessage(queryClient, clientId, messageId);
        return;
      }
      updateMessages(queryClient, clientId, (d) => patchMessage(d, messageId, changes));
      const m = findMessage(cached(queryClient, clientId), messageId);
      // Fayl tayyor bo'ldi (kiruvchi media) yoki qo'ng'iroq yozuvi qo'shildi — havola kerak.
      if (m && ('fileId' in changes || ('file' in changes && needsUrl(m)))) {
        void refreshMessage(queryClient, clientId, messageId);
      }
    },
  });
}
