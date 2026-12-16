import { registerCleanupJob } from '../../lib/registries.js';
import { domainEvents } from '../../lib/domainEvents.js';
import { CLEANUP_KEY } from './images.service.js';
import { installLinkFilter } from './search.service.js';
import { invalidateStats } from './stats.service.js';

/** Kross-katalog ro'yxatdan o'tishlari (8.9, 8.12). */

let registered = false;

export function registerCatalog(): void {
  if (registered) return;
  registered = true;
  installLinkFilter();
  registerCleanupJob({
    key: CLEANUP_KEY,
    module: 8,
    everyHours: 24,
    description:
      'Kartochkaga ham, zavod qatoriga ham biriktirilmagan, 24 soatdan eski katalog rasmlari va fayllari',
  });
  // 4-modul tovari o'zgarsa katalog hisoblagichi keshi eskiradi.
  domainEvents.on(
    'product.changed',
    async () => {
      await invalidateStats();
    },
    { id: '8.catalog.product_changed', mode: 'afterCommit' },
  );
}
