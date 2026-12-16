import { isIPv4, isIPv6 } from 'node:net';
import { haversineMeters } from '@azauto/shared';
import { getSetting } from '../settings/settings.service.js';

/**
 * Davomat zonasi (5.6): do'kon internetlari (IP) va joylashuvlari (GPS).
 * Admin ro'yxati tarmoq bo'yicha (IPv4 `/24`, IPv6 `/64`), o'rganish esa aniq IP bo'yicha (5.8.2).
 */

/** `::ffff:1.2.3.4` → `1.2.3.4`; bo'sh yoki noto'g'ri → `null`. */
export function normalizeIp(ip: string | null | undefined): string | null {
  if (!ip) return null;
  let v = ip.trim();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(v);
  if (mapped) v = mapped[1]!;
  if (isIPv4(v)) return v;
  if (isIPv6(v)) return v.toLowerCase();
  return null;
}

function ipv6Groups(ip: string): number[] {
  const [head, tail] = ip.split('::') as [string, string | undefined];
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  // IPv4 qo'shimchali IPv6 (`::1.2.3.4`) — oxirgi ikki guruh.
  const expand = (parts: string[]) =>
    parts.flatMap((p) => {
      if (p.includes('.')) {
        const o = p.split('.').map(Number);
        return [(o[0]! << 8) | o[1]!, (o[2]! << 8) | o[3]!];
      }
      return [parseInt(p || '0', 16)];
    });
  const he = expand(h);
  const te = expand(t);
  const fill: number[] =
    tail === undefined
      ? []
      : Array.from({ length: Math.max(0, 8 - he.length - te.length) }, () => 0);
  return [...he, ...fill, ...te];
}

/** 5.6.2: bir tarmoqdami (IPv4 birinchi 3 okteti, IPv6 birinchi 64 biti). */
export function sameNetwork(a: string, b: string): boolean {
  const x = normalizeIp(a);
  const y = normalizeIp(b);
  if (!x || !y) return false;
  if (isIPv4(x) && isIPv4(y))
    return x.split('.').slice(0, 3).join('.') === y.split('.').slice(0, 3).join('.');
  if (isIPv6(x) && isIPv6(y)) {
    const gx = ipv6Groups(x);
    const gy = ipv6Groups(y);
    return gx.slice(0, 4).every((g, i) => g === gy[i]);
  }
  return false;
}

export interface ZoneConfig {
  networks: Array<{
    ip: string;
    label?: string | null | undefined;
    addedAt: string;
    addedById: string | null;
  }>;
  locations: Array<{ id: string; name: string; lat: number; lng: number }>;
  radiusMeters: number;
  accuracyCap: number;
  configured: boolean;
}

export async function zoneConfig(): Promise<ZoneConfig> {
  const [networks, locations, radiusMeters, accuracyCap] = await Promise.all([
    getSetting('attendance.officeNetworks'),
    getSetting('attendance.officeLocations'),
    getSetting('attendance.radiusMeters'),
    getSetting('attendance.gpsAccuracyCapMeters'),
  ]);
  return {
    networks,
    locations,
    radiusMeters,
    accuracyCap,
    configured: networks.length > 0 || locations.length > 0,
  };
}

export function inConfiguredNetwork(cfg: Pick<ZoneConfig, 'networks'>, ip: string | null): boolean {
  if (!ip) return false;
  return cfg.networks.some((n) => sameNetwork(n.ip, ip));
}

export interface GpsCheck {
  /** Joylar sozlanmagan bo'lsa `null`. */
  nearest: { id: string; name: string } | null;
  distanceM: number | null;
  ok: boolean;
}

/** 5.6.3: `masofa ≤ radius + min(aniqlik ?? 0, cap)`; eng yaqin joy olinadi. */
export function checkGps(
  cfg: Pick<ZoneConfig, 'locations' | 'radiusMeters' | 'accuracyCap'>,
  p: { lat: number; lng: number; accuracy?: number | null | undefined },
): GpsCheck {
  if (!cfg.locations.length) return { nearest: null, distanceM: null, ok: false };
  let best: { loc: ZoneConfig['locations'][number]; d: number } | null = null;
  for (const loc of cfg.locations) {
    const d = haversineMeters(p, loc);
    if (!best || d < best.d) best = { loc, d };
  }
  const allowed = cfg.radiusMeters + Math.min(p.accuracy ?? 0, cfg.accuracyCap);
  return {
    nearest: { id: best!.loc.id, name: best!.loc.name },
    distanceM: Math.round(best!.d),
    ok: best!.d <= allowed,
  };
}
