import {
  canAccessCrm,
  ROLE_PERMISSIONS,
  ROLE_SEGMENT,
  ROLES,
  type Role,
  type Segment,
} from '@azauto/shared';
import type { TaskOwnerOption } from '../types';

function isRole(v: string): v is Role {
  return (ROLES as readonly string[]).includes(v);
}

/**
 * Vazifa egasi bo'la oladigan xodim (3.5.2): faol, CRM roli, roli segmentga mos yoki hamma
 * vazifani ko'ra oladigan (`tasks.readAll`). Server ham tekshiradi (`TASK_OWNER_INVALID`).
 */
export function canOwnTasks(o: TaskOwnerOption, segment: Segment): boolean {
  if (!o.isActive || !isRole(o.role) || !canAccessCrm(o.role)) return false;
  return ROLE_SEGMENT[o.role] === segment || ROLE_PERMISSIONS[o.role].has('tasks.readAll');
}
