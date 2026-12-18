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
// --- 5-modul ---
import { registerStaff } from './staff/staff.listeners.js';
// --- 7-modul ---
import { registerModule7 } from './module7.js';
// --- 8-modul ---
import { registerShop } from './shop/shop.listeners.js';
// --- 6-modul ---
import { registerAutomation } from './automation/automation.listeners.js';
// --- 9-modul ---
import { registerIntegrations } from './integrations/index.js';

let registered = false;

export function registerListeners(): void {
  if (registered) return;
  registered = true;
  registerCrm();
  registerConversations();
  registerTasks();
  registerSales();
  // --- 5-modul ---
  registerStaff();
  // --- 7-modul ---
  registerModule7();
  // --- 8-modul ---
  registerShop();
  // --- 6-modul ---
  registerAutomation();
  // --- 9-modul ---
  registerIntegrations();
}
