import { describe, expect, it } from 'vitest';
import { getSlot } from '@/features/clients/card/slotRegistry';
import { FEATURE_WIRING } from './featureWiring';

describe('featureWiring', () => {
  it("har qator yuklanadi, slotni ulaydi va o'chirish funksiyasi bilan qaytaradi", async () => {
    const offs = await Promise.all(FEATURE_WIRING.map((load) => load()));
    expect(offs.every((off) => typeof off === 'function')).toBe(true);
    expect(getSlot('chat')).toBeDefined();
    expect(getSlot('tasks')).toBeDefined();
    expect(getSlot('presence')).toBeDefined();
    expect(getSlot('orders')).toBeDefined();
    // Prays/takliflar tugmalari hali ulanmagan: bo'sh qoladi.
    expect(getSlot('headerActions')).toBeUndefined();
    for (const off of offs) off();
    expect(getSlot('chat')).toBeUndefined();
    expect(getSlot('orders')).toBeUndefined();
  });
});
