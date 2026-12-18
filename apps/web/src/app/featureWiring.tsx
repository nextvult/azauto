import { type ComponentType, lazy, type ReactNode, Suspense } from 'react';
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
// | Doska ostidagi izoh `Legend` (deals)          | tasks `DealTaskLegend` (maket `.sv-oyoq`)         |
// | Vazifa kartochkasi `MARK_LOST` (tasks)        | deals «❌ Sotilmadi» → yo'qotish oynasi (3.6.7)    |
// | Mijoz kartasi presence/chat/tasks (clients)   | conversations `PresenceBadge`, `ChatView`; tasks  |
// | Mijoz kartasi orders («Xaridlar»)              | orders `ClientPurchases` (4.16.1)                 |
// | Mijoz kartasi headerActions                   | — (4-modul: prays/takliflar hali ulanmagan)        |
// | Chat sarlavhasi murojaat amallari (conv.)     | deals `DealQuickActions` (manba 2.1)              |
// | Mijozlar ro'yxati ommaviy amallari (clients)  | tasks `BulkTaskButton` (`tasks.bulk`, 3.9)         |
// | TopBar qo'ng'irog'i, menyu sanoqlari (app)    | notifications — `layout/featureSlots.tsx`          |

/** Slot ichidagi matnlar xom kalit bo'lib miltillamasin: namespace komponent bilan birga. */
const ns = (list: string[]) => loadNamespaces(list).catch(() => undefined);

/** Mijoz kartasi slotiga keladigan props'ning bizga kerakli qismi (`clients/card/slotRegistry`). */
type ClientCardSlotProps = { clientId: string; dealId: string | null };

/**
 * Slot komponenti darhol (registrga), ichi esa lazy: yuklanguncha `fallback` (joyni egallaydigan
 * skelet) chiziladi. O'z `Suspense` chegarasi bor — sahifa darajasidagi spinner'ga chiqib ketmaydi.
 */
export function lazySlot<P extends object>(
  load: () => Promise<ComponentType<P>>,
  fallback: ReactNode,
): (props: P) => ReactNode {
  const Inner = lazy(async () => ({ default: await load() }));
  return function LazySlot(props: P) {
    return (
      <Suspense fallback={fallback}>
        <Inner {...props} />
      </Suspense>
    );
  };
}

export const FEATURE_WIRING: readonly FeatureRealtimeLoader[] = [
  // Savdo doskasi kartochkasi: asosiy vazifa (bosilsa vazifa oynasi).
  async () => {
    const [board, tasks] = await Promise.all([
      import('@/features/deals/board/slots'),
      import('@/features/tasks'),
      ns(['tasks']),
    ]);
    return board.registerBoardSlots({
      // Doska ostidagi izoh: «Vazifa yo'q», «Muddati o'tgan», «Keyingi vazifa» belgilari.
      Legend: tasks.DealTaskLegend,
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

  // Mijoz kartasi (manba 6.1, 6.8): kim ishlayapti, yozishma, vazifa qatori, xaridlar. Slotlar registr
  // yuklanishi bilan DARHOL ulanadi, og'ir chunk'lar (chat, vazifalar) esa fonda yuklanadi:
  // sekin tarmoqda karta chizilib chat hali kelmagan bo'lsa joyida skelet turadi (bo'sh joy va
  // keyin sakrash emas).
  async () => {
    const chunks = {
      chat: Promise.all([
        import('@/features/conversations/chat/ChatPane'),
        ns(['chat', 'conversations']),
      ]).then(([m]) => m),
      presence: Promise.all([
        import('@/features/conversations/presence/PresenceBadge'),
        import('@/features/conversations/presence/usePresence'),
        ns(['conversations']),
      ]).then(([badge, presence]) => ({ badge, presence })),
      tasks: Promise.all([import('@/features/tasks'), ns(['tasks'])]).then(([m]) => m),
      orders: Promise.all([
        import('@/features/orders/components/ClientPurchases'),
        ns(['orders']),
      ]).then(([m]) => m),
    };
    // Chunk yuklanmasa slot lazy'si xatoni o'zi ko'rsatadi; bu yerda «unhandled rejection» bo'lmasin.
    for (const c of Object.values(chunks)) c.catch(() => undefined);
    const card = await import('@/features/clients/card/slotRegistry');
    const offs = [
      card.registerClientCardSlot(
        'presence',
        lazySlot(async () => {
          const { badge, presence } = await chunks.presence;
          return function CardPresence({ clientId }: ClientCardSlotProps) {
            const p = presence.usePresence(clientId);
            return <badge.PresenceBadge viewers={p.viewers} typers={p.typers} />;
          };
        }, null),
      ),
      card.registerClientCardSlot(
        'chat',
        lazySlot(
          async () => {
            const chat = await chunks.chat;
            return function CardChat({ clientId }: ClientCardSlotProps) {
              return <chat.ChatView clientId={clientId} embedded />;
            };
          },
          <span className="ui-skeleton slot-skeleton slot-skeleton--fill" aria-hidden="true" />,
        ),
      ),
      card.registerClientCardSlot(
        'tasks',
        lazySlot(
          async () => {
            const tasks = await chunks.tasks;
            return function CardTasks({ clientId, dealId }: ClientCardSlotProps) {
              return <tasks.ClientTasksPanel clientId={clientId} dealId={dealId} />;
            };
          },
          <span className="ui-skeleton slot-skeleton slot-skeleton--row" aria-hidden="true" />,
        ),
      ),
      // O'ng ustun «Xaridlar» (tz/06 4.16.1, manba 04): buyurtmalar va saqlangan takliflar.
      card.registerClientCardSlot(
        'orders',
        lazySlot(
          async () => {
            const orders = await chunks.orders;
            return function CardPurchases({ clientId }: ClientCardSlotProps) {
              return <orders.ClientPurchases clientId={clientId} />;
            };
          },
          <span className="ui-skeleton slot-skeleton slot-skeleton--fill" aria-hidden="true" />,
        ),
      ),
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
