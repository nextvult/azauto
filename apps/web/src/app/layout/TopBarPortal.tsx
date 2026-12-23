import { type ReactNode, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { getTopBarSlot, subscribeTopBarSlot } from '@/app/layout/topBarSlot';

/**
 * Yuqori paneldagi sahifa joyi (nomdan o'ngda, qidiruvdan oldin): sahifa darajasidagi kichik
 * almashtirgich (masalan sozlamalardagi «Dona | Optom» `Segmented`) alohida qator ochib mazmunni
 * pastga surmasin. Sahifa `<TopBarPortal>…</TopBarPortal>` bilan shu joyga chizadi; sahifa
 * yopilsa (unmount) joy bo'shaydi. Telefonda ham ishlaydi (nom qisqaradi).
 */
export function TopBarPortal({ children }: { children: ReactNode }): ReactNode {
  const el = useSyncExternalStore(subscribeTopBarSlot, getTopBarSlot, () => null);
  return el ? createPortal(children, el) : null;
}
