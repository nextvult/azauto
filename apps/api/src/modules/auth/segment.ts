import { ROLE_SEGMENT, SEGMENTS, type Permission, type Role, type Segment } from '@azauto/shared';
import { getSetting } from '../settings/settings.service.js';

/**
 * Segmentni aniqlash (0.2.1, 0.2.2, 0.4.2). Rolga qotirilgan segment bo'lsa — shu.
 * Aks holda `segment.switch` ruxsati bo'lsa so'ralgan (`X-Segment`) segment, yoqilgan bo'lsa.
 * Ruxsatsiz xodimning `X-Segment`i e'tiborga olinmaydi.
 */
export async function resolveSegment(
  role: Role,
  permissions: ReadonlySet<Permission>,
  requested: string | undefined,
): Promise<Segment> {
  const fixed = ROLE_SEGMENT[role];
  if (fixed) return fixed;
  const enabled = await getSetting('company.segments');
  if (
    requested &&
    permissions.has('segment.switch') &&
    (SEGMENTS as readonly string[]).includes(requested) &&
    enabled.includes(requested as Segment)
  ) {
    return requested as Segment;
  }
  const fallback: Segment = enabled.includes('RETAIL') ? 'RETAIL' : (enabled[0] ?? 'RETAIL');
  return fallback;
}

/** Rolni berish mumkinmi: rol segmenti o'chiq bo'lsa yo'q (0.2.2). */
export async function isRoleAllowed(role: Role): Promise<boolean> {
  const fixed = ROLE_SEGMENT[role];
  if (!fixed) return true;
  return (await getSetting('company.segments')).includes(fixed);
}
