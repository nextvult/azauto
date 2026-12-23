import { useSyncExternalStore } from 'react';

/** F.13.4: `available` — yengil panel (yopsa bo'ladi); `required` — majburiy, mutatsiyalar bloklanadi. */
export type VersionState = 'none' | 'available' | 'required';

let state: VersionState = 'none';
/** Oxirgi ko'rilgan server versiyasi (`X-App-Version`). */
let serverVersion: string | null = null;
/** Xodim yopgan versiya: shu versiya uchun panel qayta chiqmaydi, yangisi kelsa chiqadi. */
let dismissedVersion: string | null = null;
const listeners = new Set<() => void>();

function set(next: VersionState): void {
  if (next === state) return;
  state = next;
  for (const cb of listeners) cb();
}

/** Yig'ilgan frontend versiyasi (`VITE_APP_VERSION`, S.2.13). */
export function clientVersion(): string | undefined {
  const v: unknown = import.meta.env.VITE_APP_VERSION;
  return typeof v === 'string' && v.trim() ? v.trim() : undefined;
}

const VERSION_RE = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/;

export function isValidVersion(v: string): boolean {
  return VERSION_RE.test(v.trim());
}

/** Semver solishtirish (major.minor.patch, prerelease < release) — backend `lib/version.ts` bilan bir xil. */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const m = VERSION_RE.exec(v.trim());
    return {
      nums: [Number(m?.[1] ?? 0), Number(m?.[2] ?? 0), Number(m?.[3] ?? 0)],
      pre: m?.[4],
    };
  };
  const pa = parse(a);
  const pb = parse(b);
  for (let i = 0; i < 3; i++) {
    const d = (pa.nums[i] ?? 0) - (pb.nums[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  if (pa.pre === pb.pre) return 0;
  if (pa.pre === undefined) return 1;
  if (pb.pre === undefined) return -1;
  return pa.pre < pb.pre ? -1 : 1;
}

/** apiClient har javobda chaqiradi: `X-App-Version`, `X-Min-Client-Version` (F.16.7). */
export function observeVersionHeaders(headers: Headers): void {
  if (state === 'required') return;
  const current = clientVersion();
  if (!current) return;
  const min = headers.get('X-Min-Client-Version')?.trim();
  if (min && isValidVersion(min) && isValidVersion(current) && compareVersions(min, current) > 0) {
    set('required');
    return;
  }
  const app = headers.get('X-App-Version')?.trim();
  if (!app) return;
  serverVersion = app;
  if (app === current) set('none');
  else if (app !== dismissedVersion) set('available');
}

/** `426 CLIENT_OUTDATED` keldi (F.13.4). */
export function markClientOutdated(): void {
  set('required');
}

/** Service worker yangilanishi (F.13.4, 1-manba) — PWA qatlami chaqiradi. */
export function markUpdateAvailable(): void {
  if (state === 'none') set('available');
}

export const versionStore = {
  get: (): VersionState => state,
  /** Faqat yengil panel yopiladi; majburiy holat yopilmaydi. */
  dismiss: (): void => {
    if (state !== 'available') return;
    dismissedVersion = serverVersion;
    set('none');
  },
  subscribe: (cb: () => void): (() => void) => {
    listeners.add(cb);
    return () => listeners.delete(cb);
  },
  reset: (): void => {
    serverVersion = null;
    dismissedVersion = null;
    set('none');
  },
};

export function useVersionState(): VersionState {
  return useSyncExternalStore(versionStore.subscribe, versionStore.get);
}
