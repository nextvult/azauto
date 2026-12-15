import type { FeatureRealtimeLoader } from '@/app/realtimeFeatures';
import { loadNamespaces } from '@/i18n';

// Feature'lararo ulanish (F.3.1: `features/A` `features/B` ni import qilmaydi). Hamma ulash SHU
// faylda, feature kodi faqat lazy `import()` bilan. Har qator — slot/registrga komponent ulaydi va
// o'chirish funksiyasini qaytaradi; kirgan sessiyada bir marta ishlaydi (`providers.tsx` →
// `useFeatureRealtime(FEATURE_WIRING)`), chiqishda o'chiriladi.
//
// | Joy (egasi)                                   | Ulanadi (manba)                                   |
// |-----------------------------------------------|---------------------------------------------------|
// | Doska kartochkasi «asosiy vazifa» (deals)     | tasks `DealMainTask` (1.6.4, 3.11)                |
// | Vazifa kartochkasi `MARK_LOST` (tasks)        | deals «❌ Sotilmadi» → yo'qotish oynasi (3.6.7)    |
// | Mijoz kartasi presence/chat/tasks (clients)   | conversations `PresenceBadge`, `ChatView`; tasks  |
// | Mijoz kartasi orders/headerActions            | — (4-modul)                                       |
// | Chat sarlavhasi murojaat amallari (conv.)     | deals `DealQuickActions` (manba 2.1)              |
// | Mijozlar ro'yxati ommaviy amallari (clients)  | tasks `BulkTaskButton` (`tasks.bulk`, 3.9)         |
// | TopBar qo'ng'irog'i, menyu sanoqlari (app)    | notifications — `layout/featureSlots.tsx`          |

/** Slot ichidagi matnlar xom kalit bo'lib miltillamasin: namespace komponent bilan birga. */
const ns = (list: string[]) => loadNamespaces(list).catch(() => undefined);

export const FEATURE_WIRING: readonly FeatureRealtimeLoader[] = [
  // Savdo doskasi kartochkasi: asosiy vazifa (bosilsa vazifa oynasi).
  async () => {
    const [board, tasks] = await Promise.all([
      import('@/features/deals/board/slots'),
      import('@/features/tasks'),
      ns(['tasks']),
    ]);
    return board.registerBoardSlots({
      PrimaryTask: function BoardPrimaryTask({ card }) {
        const p = card.primaryTask;
        return (
          <tasks.DealMainTask
            primaryTask={p?.dueAt ? { dueAt: p.dueAt, isOverdue: p.isOverdue } : null}
            clientId={card.clientId}
            dealId={card.dealId}
            compact
          />
        );
      },
    });
  },

  // Vazifa kartochkasi: `actions: ['MARK_LOST']` → «❌ Sotilmadi».
  async () => {
    const [tasks, deals] = await Promise.all([
      import('@/features/tasks'),
      import('@/features/deals/actions/DealByIdActions'),
      ns(['deals']),
    ]);
    return tasks.registerTaskCardAction((task) =>
      task.actions.includes('MARK_LOST') && task.dealId ? (
        <deals.MarkLostButton dealId={task.dealId} clientName={task.client.name ?? ''} />
      ) : null,
    );
  },

  // Mijoz kartasi (manba 6.1, 6.8): kim ishlayapti, yozishma, vazifa qatori.
  async () => {
    const [card, chat, badge, presence, tasks] = await Promise.all([
      import('@/features/clients/card/slotRegistry'),
      import('@/features/conversations/chat/ChatPane'),
      import('@/features/conversations/presence/PresenceBadge'),
      import('@/features/conversations/presence/usePresence'),
      import('@/features/tasks'),
      ns(['chat', 'conversations', 'tasks']),
    ]);
    const offs = [
      card.registerClientCardSlot('presence', function CardPresence({ clientId }) {
        const p = presence.usePresence(clientId);
        return <badge.PresenceBadge viewers={p.viewers} typers={p.typers} />;
      }),
      card.registerClientCardSlot('chat', function CardChat({ clientId }) {
        return <chat.ChatView clientId={clientId} embedded />;
      }),
      card.registerClientCardSlot('tasks', function CardTasks({ clientId, dealId }) {
        return <tasks.ClientTasksPanel clientId={clientId} dealId={dealId} />;
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  },

  // Chat sarlavhasi: ochiq murojaatni yopish amallari.
  async () => {
    const [slots, deals] = await Promise.all([
      import('@/features/conversations/chat/slots'),
      import('@/features/deals/actions/DealByIdActions'),
      ns(['deals']),
    ]);
    return slots.registerChatDealActions(deals.DealQuickActions);
  },

  // Mijozlar ro'yxati: ommaviy «Vazifa qo'yish».
  async () => {
    const [bulk, tasks] = await Promise.all([
      import('@/features/clients/list/bulkActions'),
      import('@/features/tasks'),
      ns(['tasks']),
    ]);
    return bulk.registerClientsBulkAction({
      key: 'tasks.bulk',
      permission: 'tasks.bulk',
      Component: tasks.BulkTaskButton,
    });
  },
];
