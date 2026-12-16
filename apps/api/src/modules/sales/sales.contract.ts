import { dailyStats } from './crosssell.service.js';
import { ensureWarehouse } from './catalog.service.js';
import { cancelOrder, confirmExternal, createExternal } from './orders.lifecycle.js';
import { findByNumber } from './orders.service.js';
import { removeMissingExternal, upsertFromExternal } from './products.service.js';
import {
  getDeliveryContext,
  payrollLines,
  salesDayStats,
  upsertExternalBalances,
} from './purchases.service.js';

/**
 * 4-modulning boshqa modullar uchun kanonik nomlari (S.3.5). Faqat yupqa to'plamlar: amalga
 * oshirish o'z servis fayllarida, bu yerda nom → funksiya. Keyingi modullar shu nomlar bilan
 * chaqiradi (`orders.payrollLines`, `clientBalances.upsertExternal`, …).
 */

export const orders = {
  payrollLines,
  salesDayStats,
  getDeliveryContext,
  createExternal,
  confirmExternal,
  cancel: cancelOrder,
  findByNumber,
};

export const clientBalances = { upsertExternal: upsertExternalBalances };

export const products = { upsertFromExternal, removeMissingExternal };

export const warehouses = { ensure: ensureWarehouse };

export const crossSell = { dailyStats };

export { fx } from './fx.service.js';
export { invoices, registerPaymentProvider } from './invoices.service.js';
export { productLookup } from './lookup.service.js';
export { getClientBalance, getReconciliation } from './purchases.service.js';
export { receipts } from './receipts.service.js';
export { matchListLines, registerOrderListParser } from './wholesale.service.js';
