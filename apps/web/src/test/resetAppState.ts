/**
 * Testlar orasida global holatni tozalash. Boshqa agentlarning modullari (authStore, segment,
 * networkActivity…) `import.meta.glob` orqali XAVFSIZ topiladi: fayl hali yo'q bo'lsa — o'tkazib yuboriladi,
 * funksiya xato bersa (skelet) — e'tiborsiz. Modul o'z holatini tozalash uchun `resetForTests()`
 * eksport qilsa, u ham avtomatik chaqiriladi.
 */
import { vi } from 'vitest';
import { resetHotkeys } from '@/lib/hotkeys';
import { clearAppStorage } from '@/lib/storage';
import { resetHistoryBack } from '@/ui/historyBack';
import { toastStore } from '@/ui/toast';

type AnyModule = Record<string, unknown>;

const loaders = import.meta.glob<AnyModule>([
  '/src/auth/authStore.ts',
  '/src/auth/refresh.ts',
  '/src/auth/session.ts',
  '/src/auth/broadcast.ts',
  '/src/api/client.ts',
  '/src/api/networkActivity.ts',
  '/src/api/version.ts',
  '/src/api/queryClient.ts',
  '/src/app/segmentStore.ts',
  '/src/app/preferences.ts',
  '/src/realtime/socket.ts',
  '/src/realtime/registry.ts',
  '/src/realtime/sounds.ts',
  '/src/lib/autosave.ts',
  // PWA (F.13): o'rnatish taklifi, push obunasi, SW yangilanishi.
  '/src/pwa/install.ts',
  '/src/pwa/push.ts',
  '/src/pwa/update.ts',
  // Feature registrlari va modul holati (slotlar, ovoz, presence, chat qoralamasi…).
  '/src/app/navBadges.ts',
  '/src/features/clients/card/slotRegistry.ts',
  '/src/features/clients/list/bulkActions.ts',
  '/src/features/conversations/realtime.ts',
  '/src/features/conversations/presence/channel.ts',
  '/src/features/conversations/presence/store.ts',
  '/src/features/conversations/chat/draftStore.ts',
  '/src/features/conversations/chat/pending.ts',
  '/src/features/conversations/chat/slots.ts',
  '/src/features/deals/realtime.ts',
  '/src/features/deals/board/slots.ts',
  '/src/features/notifications/open.ts',
  '/src/features/notifications/sound.ts',
  '/src/features/tasks/slots.ts',
]);

const loaded = new Map<string, AnyModule>();

/** setup.ts afterEach'da chaqiradi: mavjud modullarni yuklab keshlaydi. */
export async function loadResettableModules(): Promise<void> {
  await Promise.all(
    Object.entries(loaders).map(async ([path, load]) => {
      if (loaded.has(path)) return;
      try {
        loaded.set(path, await load());
      } catch {
        // modul hali yozilmagan/sintaksis xato — o'tkazib yuboriladi
      }
    }),
  );
}

function call(mod: AnyModule | undefined, name: string, ...args: unknown[]): void {
  const fn = mod?.[name];
  if (typeof fn !== 'function') return;
  try {
    (fn as (...a: unknown[]) => unknown)(...args);
  } catch {
    // skelet `throw` qilishi mumkin
  }
}

function callMethod(mod: AnyModule | undefined, objName: string, method: string): void {
  const obj = mod?.[objName];
  if (obj && typeof obj === 'object') call(obj as AnyModule, method);
}

/** authStore, segment, socket, navbat, xotira, toast, qisqartmalar va taymerlarni tozalaydi. */
export function resetAppState(): void {
  const m = (p: string) => loaded.get(p);
  call(m('/src/realtime/socket.ts'), 'disconnectSocket');
  call(m('/src/realtime/socket.ts'), 'setSocketFactory', null);
  call(m('/src/lib/autosave.ts'), 'clearAutosaveQueue');
  call(m('/src/auth/authStore.ts'), 'clearSession');
  callMethod(m('/src/api/networkActivity.ts'), 'networkActivity', 'reset');
  callMethod(m('/src/api/version.ts'), 'versionStore', 'reset');
  for (const mod of loaded.values()) call(mod, 'resetForTests');

  clearAppStorage();
  toastStore.clear();
  resetHistoryBack();
  resetHotkeys();
  vi.clearAllTimers();
  vi.useRealTimers();
}
