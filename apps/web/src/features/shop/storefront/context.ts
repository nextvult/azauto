import type { ShopConfig } from '@azauto/shared';
import { createContext, useContext } from 'react';
import { useTranslation } from 'react-i18next';
import { useCart } from './cart';
import { showNotice } from './notice';
import { useErrorText, type ShopSession } from './session';

export type EnabledConfig = Extract<ShopConfig, { enabled: true }>;

export type ShopContextValue = { config: EnabledConfig; session: ShopSession };

export const ShopContext = createContext<ShopContextValue | null>(null);

export function useShop(): ShopContextValue {
  const v = useContext(ShopContext);
  if (!v) throw new Error('ShopContext yo‘q');
  return v;
}

/** Savatchaga qo'shish + holat xabari. */
export function useAddToCart() {
  const { session } = useShop();
  const cart = useCart(session.signedIn);
  const { t } = useTranslation('shopfront');
  const errorText = useErrorText();
  return {
    saving: cart.saving,
    add: async (productId: string, qty = 1) => {
      try {
        await cart.add(productId, qty);
        showNotice(t('cart.added'));
      } catch (e) {
        showNotice(errorText(e), 'error');
      }
    },
  };
}
