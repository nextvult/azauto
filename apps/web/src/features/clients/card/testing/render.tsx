import type { Permission, Segment } from '@azauto/shared';
import { screen } from '@testing-library/react';
import type { HttpHandler } from 'msw';
import type { CustomField } from '@/app/bootQueries';
import {
  createCustomFieldsHandlers,
  createSettingsHandlers,
  makeCompanySettings,
  server,
  type AuthUser,
} from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import type { PublicSettings } from '@/app/bootQueries';
import ClientCardPage from '../ClientCardPage';
import { createCardHandlers, createCardStore, type CardStore } from './handlers';

export type RenderCardOptions = {
  store?: Partial<CardStore>;
  defs?: CustomField[];
  settings?: PublicSettings;
  permissions?: Permission[];
  user?: AuthUser;
  segment?: Segment;
  route?: string;
  /** Kartaning ichki sahifasi (URL bo'lagi: `extra`, `cars`, …). */
  tab?: string;
  /** Karta handler'laridan ustun turadigan qo'shimcha javoblar (xato holatlari). */
  handlers?: HttpHandler[];
};

/** `/clients/:id` sahifasi soxta backend bilan (F.15.0.3). */
export function renderCard(o: RenderCardOptions = {}) {
  const store = createCardStore(o.store);
  server.use(
    ...createCardHandlers(store),
    ...createCustomFieldsHandlers(o.defs ?? []),
    ...(o.settings ? createSettingsHandlers(makeCompanySettings(o.settings)) : []),
  );
  if (o.handlers?.length) server.use(...o.handlers);
  const r = renderWithProviders(<ClientCardPage />, {
    route: o.route ?? `/clients/${store.card.id}${o.tab ? `/${o.tab}` : ''}`,
    path: '/clients/:id/:tab?',
    ...(o.permissions ? { permissions: o.permissions } : {}),
    ...(o.user ? { user: o.user } : {}),
    ...(o.segment ? { segment: o.segment } : {}),
  });
  return { ...r, store };
}

/** Karta yuklanib, ism maydoni chiqqach. */
export async function nameInput(): Promise<HTMLInputElement> {
  return screen.findByLabelText<HTMLInputElement>('Ism', {}, { timeout: 3000 });
}

export const patchCalls = (store: CardStore, path: string) =>
  store.calls.filter((c) => c.method === 'PATCH' && c.path === path);
