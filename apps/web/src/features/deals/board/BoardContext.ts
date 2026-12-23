import { createContext, useContext } from 'react';
import type { PipelineStage } from '@/app/bootQueries';
import type { DealCard } from '../types';
import type { DragCard } from './useBoardDnd';

/** Oyna orqali bajariladigan amallar (F.8.5: yopish amallari oynada). */
export type DealActionKind = 'win' | 'lose' | 'spam' | 'reopen' | 'amount';

export type BoardActions = {
  stages: readonly PipelineStage[];
  stageName: (stage: PipelineStage) => string;
  moveTo: (card: DealCard, fromColumn: string, toStageId: string) => void;
  openAction: (kind: DealActionKind, card: DealCard) => void;
  markUnread: (card: DealCard) => void;
  cardDragProps: (card: DragCard, draggable: boolean) => object;
  draggingId: string | null;
  /** Hozirgina boshqa ustunga tashlangan kartochka (joyiga «tushish» animatsiyasi uchun). */
  droppedId?: string | null;
  currency: string | undefined;
  /** Kompaniya vaqt zonasi (`company.timezone`). */
  timeZone: string;
};

const Ctx = createContext<BoardActions | null>(null);
export const BoardActionsProvider = Ctx.Provider;

export function useBoardActions(): BoardActions {
  const v = useContext(Ctx);
  if (!v) throw new Error('BoardActionsProvider topilmadi');
  return v;
}
