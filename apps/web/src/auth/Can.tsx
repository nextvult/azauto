import type { Permission } from '@azauto/shared';
import {
  Children,
  cloneElement,
  isValidElement,
  type JSX,
  type ReactElement,
  type ReactNode,
} from 'react';
import { usePermissions } from '@/auth/usePermission';

type DisableableProps = { disabled?: boolean; 'aria-disabled'?: boolean | 'true' | 'false' };

/**
 * F.7.2 / F.7.4: ruxsatsiz amal standart holatda yashiriladi. `fallback="disable"` —
 * ruxsat yo'qligini bilish foydali joyda (masalan eksport) bola o'chirilgan holatda ko'rsatiladi.
 * Massiv berilsa hammasi kerak (AND).
 */
export function Can(props: {
  permission: Permission | Permission[];
  fallback?: 'hide' | 'disable';
  children: ReactNode;
}): JSX.Element | null {
  const list = Array.isArray(props.permission) ? props.permission : [props.permission];
  const allowed = usePermissions(list);
  if (allowed) return <>{props.children}</>;
  if (props.fallback !== 'disable') return null;
  return (
    <>
      {Children.map(props.children, (child) =>
        isValidElement(child)
          ? cloneElement(child as ReactElement<DisableableProps>, {
              disabled: true,
              'aria-disabled': true,
            })
          : child,
      )}
    </>
  );
}
