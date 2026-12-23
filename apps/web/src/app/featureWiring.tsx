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
// | Vazifa kartochkasi `MARK_LOST` (tasks)        | deals «❌ Sotilmadi» → yo'qotish oynasi (3.6.7)    |
// | Mijoz kartasi presence/chat/tasks (clients)   | conversations `PresenceBadge`, `ChatView`; tasks  |
// | Mijoz kartasi orders («Xaridlar»)              | orders `ClientPurchases` (4.16.1)                 |
// | Mijoz kartasi headerActions                   | — (4-modul: prays/takliflar hali ulanmagan)        |
// | Chat sarlavhasi murojaat amallari (conv.)     | deals `DealQuickActions` (manba 2.1)              |
// | Mijozlar ro'yxati ommaviy amallari (clients)  | tasks `BulkTaskButton` (`tasks.bulk`, 3.9)         |
// | TopBar qo'ng'irog'i, menyu sanoqlari (app)    | notifications — `layout/featureSlots.tsx`          |
// | Doska kartochkasi zanjir qadami (deals)       | automation `ChainStep` (6.6.3, F.8.2)              |
// | Vazifa kartochkasi «SMS eslatma» (tasks)      | automation `ReminderSmsAction` (6.6.16)            |
// | Mijoz kartasi automation (clients)            | automation `ClientAutomationBlock` (6.7)           |
// | Mijoz kartasi shopAccount (clients)           | shop `ShopAccountPanel` (8.3.1)                    |
// | Chat yozish maydoni AI tugmalari (conv.)      | integrations `ComposerAi` ✨ 📝 🔎 (2.15.1, 9.12.6) |
// | Chat xabari ostida (conv.)                    | integrations `MessageAssist` 📝 🤖 🎯 (9.11, 9.13)  |
// | Mijoz kartasi telephony (clients)             | integrations `ClientCall` 📞 (9.10.5, 9.10.6)      |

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

  // 6-modul: doska kartochkasida «Qayta aloqa» qadami (6.6.3), vazifa oynasida «SMS eslatma»
  // (6.6.16, faqat «Xariddan keyingi aloqa»), mijoz kartasida «Avtomatika» bloki (6.7).
  async () => {
    const [board, tasks, card] = await Promise.all([
      import('@/features/deals/board/slots'),
      import('@/features/tasks'),
      import('@/features/clients/card/slotRegistry'),
    ]);
    const automation = Promise.all([import('@/features/automation'), ns(['automation'])]).then(
      ([m]) => m,
    );
    automation.catch(() => undefined);
    const Chain = lazySlot(async () => (await automation).ChainStep, null);
    const Sms = lazySlot(async () => (await automation).ReminderSmsAction, null);
    const offs = [
      board.registerBoardSlots({
        ChainStep: function BoardChainStep({ card: c }) {
          return <Chain dealId={c.dealId} />;
        },
      }),
      tasks.registerTaskCardAction((task) =>
        task.autoKind === 'PURCHASE_REMINDER' ? <Sms taskId={task.id} /> : null,
      ),
      card.registerClientCardSlot(
        'automation',
        lazySlot(async () => {
          const m = await automation;
          return function CardAutomation({ clientId }: ClientCardSlotProps) {
            return <m.ClientAutomationBlock clientId={clientId} />;
          };
        }, null),
      ),
    ];
    return () => {
      for (const off of offs) off();
    };
  },

  // 8-modul: optom mijozning do'kon hisobi (mijoz kartasi «Do'kon» tabi, 8.3.1).
  async () => {
    const card = await import('@/features/clients/card/slotRegistry');
    return card.registerClientCardSlot(
      'shopAccount',
      lazySlot(async () => {
        const [m] = await Promise.all([import('@/features/shop'), ns(['shop'])]);
        return function CardShopAccount({
          clientId,
          segment,
        }: ClientCardSlotProps & { segment: 'RETAIL' | 'WHOLESALE' }) {
          return <m.ShopAccountPanel clientId={clientId} segment={segment} />;
        };
      }, null),
    );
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

  // 9-modul: chatdagi AI tugmalari va ovoz/qo'ng'iroq ostidagi bloklar, kartadagi qo'ng'iroq.
  async () => {
    const [slots, card] = await Promise.all([
      import('@/features/conversations/chat/slots'),
      import('@/features/clients/card/slotRegistry'),
    ]);
    const chunk = Promise.all([import('@/features/integrations/chat'), ns(['integrations'])]).then(
      ([m]) => m,
    );
    chunk.catch(() => undefined);
    const Ai = lazySlot(async () => (await chunk).ComposerAi, null);
    const Assist = lazySlot(async () => (await chunk).MessageAssist, null);
    const Call = lazySlot(async () => (await chunk).ClientCall, null);
    const offs = [
      slots.registerChatComposerTools(Ai),
      slots.registerChatMessageExtra(function ChatMessageAssist({
        message: m,
        transcriberAvailable,
      }) {
        const payload = m.payload;
        return (
          <Assist
            messageId={m.id}
            type={m.type}
            hasFile={!!m.file}
            callId={typeof payload.callId === 'string' ? payload.callId : null}
            ownerId={
              typeof payload.answeredById === 'string'
                ? payload.answeredById
                : (m.author?.id ?? null)
            }
            transcript={m.transcript}
            transcriberAvailable={transcriberAvailable}
          />
        );
      }),
      card.registerClientCardSlot('telephony', function CardTelephony({ clientId }) {
        return <Call clientId={clientId} />;
      }),
    ];
    return () => {
      for (const off of offs) off();
    };
  },
];
