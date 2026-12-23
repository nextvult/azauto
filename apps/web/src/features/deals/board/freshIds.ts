import { useEffect, useState } from 'react';
import type { DealCard } from '../types';

/** Yangi kartochka urg'u foni bilan «yonib» turadigan vaqt (board.css `deal-glow`). */
export const FRESH_MS = 1600;
const EMPTY: ReadonlySet<string> = new Set();

type State = { cards: readonly DealCard[]; seen: ReadonlySet<string>; fresh: ReadonlySet<string> };

/**
 * Ustunga jonli kelgan (realtime, boshqa ustundan ko'chgan) kartochkalar. Birinchi chizilishdagilar va
 * ro'yxat OXIRIGA qo'shilganlar (keyingi sahifa) yangi hisoblanmaydi — faqat avval ko'rilgan
 * kartochkalar orasiga yoki tepasiga kelganlar. Bo'sh ustunga kelgan har kartochka — yangi.
 */
export function useFreshIds(cards: readonly DealCard[]): ReadonlySet<string> {
  const [state, setState] = useState<State>(() => ({
    cards,
    seen: new Set(cards.map((c) => c.dealId)),
    fresh: EMPTY,
  }));

  let current = state;
  if (state.cards !== cards) {
    // Oldingi render ma'lumotidan hosila (React: «storing information from previous renders»).
    const { seen } = state;
    let lastSeen = -1;
    cards.forEach((c, i) => {
      if (seen.has(c.dealId)) lastSeen = i;
    });
    const added = cards.filter((c, i) => !seen.has(c.dealId) && (seen.size === 0 || i < lastSeen));
    const kept = [...state.fresh].filter((id) => cards.some((c) => c.dealId === id));
    const fresh =
      added.length === 0 && kept.length === state.fresh.size
        ? state.fresh
        : new Set([...kept, ...added.map((c) => c.dealId)]);
    current = { cards, seen: new Set(cards.map((c) => c.dealId)), fresh };
    setState(current);
  }

  const { fresh } = current;
  useEffect(() => {
    if (fresh.size === 0) return;
    const timer = setTimeout(() => setState((s) => ({ ...s, fresh: EMPTY })), FRESH_MS);
    return () => clearTimeout(timer);
  }, [fresh]);

  return fresh;
}
