import { createElement, useSyncExternalStore } from 'react';
import {
  getSlot,
  slotsVersion,
  subscribeSlots,
  type ClientCardSlotName,
  type ClientCardSlotProps,
} from './slotRegistry';

/** Nomlangan slot (slotRegistry.ts): ulanmagan bo'lsa hech narsa chizilmaydi. */
export function ClientCardSlot({
  name,
  ...props
}: ClientCardSlotProps & { name: ClientCardSlotName }) {
  useSyncExternalStore(subscribeSlots, slotsVersion, slotsVersion);
  const component = getSlot(name);
  if (!component) return null;
  return (
    <div className="client-card__slot" data-slot={name}>
      {createElement(component, props)}
    </div>
  );
}
