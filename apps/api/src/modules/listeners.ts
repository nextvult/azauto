/**
 * Modullar ichki hodisa tinglovchilarini shu yerda ro'yxatdan o'tkazadi
 * (`domainEvents.on(...)`). API ham, worker ham chaqiradi: async tinglovchilar ro'yxati ikkala
 * jarayonda bir xil bo'lishi kerak (emit tomoni job yaratadi, worker bajaradi).
 *
 * 0-modulning o'z tinglovchisi yo'q; u `session.revoked`, `user.*`, `settings.updated`
 * hodisalarini chiqaradi. Keyingi modullar: `import { register as registerX } from './x/x.listeners.js'`.
 */
import { registerCrm } from './clients/crm.listeners.js';
import { registerConversations } from './conversations/conversations.listeners.js';
import { registerSales } from './sales/sales.listeners.js';
import { registerTasks } from './tasks/tasks.listeners.js';
// --- 8-modul ---
import { registerDelivery } from './delivery/delivery.listeners.js';
import { registerCatalog } from './catalog/catalog.listeners.js';
import { registerShop } from './shop/shop.listeners.js';

let registered = false;

export function registerListeners(): void {
  if (registered) return;
  registered = true;
  registerCrm();
  registerConversations();
  registerTasks();
  registerSales();
  // --- 8-modul ---
  registerDelivery();
  registerCatalog();
  registerShop();
}
