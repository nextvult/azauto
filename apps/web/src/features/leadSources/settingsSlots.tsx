import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useOutletContext } from 'react-router';

/**
 * Sozlamalar layout'ining joylari (`features/settings` `SettingsLayout` `<Outlet context>`):
 * feature'lararo import yo'q, shakl shu yerda takrorlanadi. Layout'siz (testda) — joyida chiziladi.
 */
type SettingsSlots = {
  headerActions: HTMLElement | null;
  headBadge: HTMLElement | null;
  headActions: HTMLElement | null;
};

export function SettingsSlot({
  name,
  children,
}: {
  name: keyof SettingsSlots;
  children: ReactNode;
}) {
  const slots = useOutletContext<SettingsSlots | undefined>();
  if (!slots) return <>{children}</>;
  const target = slots[name];
  return target ? createPortal(children, target) : null;
}
