import type { Permission } from '@azauto/shared';
import { screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { server } from '@/test';
import { renderWithProviders } from '@/test/renderWithProviders';
import { Button } from '@/ui';
import { makeClientCounts, makeClientListItem } from '../testing/factories';
import { clientCountsHandler, clientsListHandler, usersHandler } from '../testing/handlers';
import { registerClientsBulkAction, type ClientsBulkActionProps } from './bulkActions';
import ClientsPage from './ClientsPage';

const clientHeight = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'clientHeight');
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', {
    configurable: true,
    get: () => 800,
  });
});
afterAll(() => {
  if (clientHeight) Object.defineProperty(HTMLElement.prototype, 'clientHeight', clientHeight);
});

function Extra({ clientIds, onDone }: ClientsBulkActionProps) {
  return <Button onClick={onDone}>{`Qo'shimcha (${clientIds.length})`}</Button>;
}

function setup(permissions: Permission[]) {
  server.use(
    clientsListHandler([makeClientListItem({ name: 'Ali' }), makeClientListItem({ name: 'Vali' })]),
    clientCountsHandler(makeClientCounts()),
    usersHandler([]),
  );
  return renderWithProviders(<ClientsPage />, { route: '/clients', permissions });
}

describe("Mijozlar ro'yxati: boshqa modul qo'shgan ommaviy amal (slot)", () => {
  it("ruxsat bo'lsa tanlash yoqiladi va amal tanlangan mijozlar bilan chiziladi; onDone tanlovni tozalaydi", async () => {
    const off = registerClientsBulkAction({
      key: 'extra',
      permission: 'tasks.bulk',
      Component: Extra,
    });
    const { user } = setup(['tasks.bulk']);
    await screen.findByRole('link', { name: 'Ali' });
    await user.click(screen.getByRole('checkbox', { name: 'Ali — tanlash' }));
    await user.click(screen.getByRole('checkbox', { name: 'Vali — tanlash' }));
    await user.click(screen.getByRole('button', { name: "Qo'shimcha (2)" }));
    expect(screen.queryByRole('button', { name: /Qo'shimcha/ })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Ali — tanlash' })).not.toBeChecked();
    off();
  });

  it("ruxsat bo'lmasa amal ham, tanlash katagi ham yo'q", async () => {
    const off = registerClientsBulkAction({
      key: 'extra',
      permission: 'tasks.bulk',
      Component: Extra,
    });
    setup([]);
    await screen.findByRole('link', { name: 'Ali' });
    expect(screen.queryByRole('checkbox')).toBeNull();
    off();
  });
});
