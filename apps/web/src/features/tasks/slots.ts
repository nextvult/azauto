import { createElement, Fragment, type ReactNode } from 'react';
import type { TaskCardData } from './types';

/**
 * Boshqa feature'lar (savdo doskasi) kartochkaga o'z tugmasini qo'shishi uchun slot. Masalan
 * `actions` ichida `MARK_LOST` («❌ Sotilmadi») bo'lsa, murojaatni yo'qotish oynasini ochadigan
 * tugma. `features/tasks` boshqa feature'ni import qilmaydi: ro'yxatdan o'tkazishni `app/` qiladi.
 */
export type TaskCardAction = (task: TaskCardData) => ReactNode;

const actions = new Set<TaskCardAction>();

export function registerTaskCardAction(render: TaskCardAction): () => void {
  actions.add(render);
  return () => actions.delete(render);
}

export function renderTaskCardActions(task: TaskCardData): ReactNode[] {
  // Har slot o'z `key` i bilan (React ro'yxat ogohlantirishi bo'lmasin).
  return [...actions].map((render, i) => createElement(Fragment, { key: i }, render(task)));
}

export function resetForTests(): void {
  actions.clear();
}
