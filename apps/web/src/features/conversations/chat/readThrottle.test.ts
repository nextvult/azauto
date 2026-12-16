import { afterEach, describe, expect, it } from 'vitest';
import { READ_THROTTLE_MS, resetReadThrottleForTests, takeReadSlot } from './readThrottle';

afterEach(resetReadThrottleForTests);

describe('readThrottle (B-15)', () => {
  it("bir mijoz uchun throttle ichida ikkinchi so'rov yo'q, boshqa mijozga ta'sir qilmaydi", () => {
    expect(takeReadSlot('a', 10_000)).toBe(true);
    expect(takeReadSlot('a', 10_000 + READ_THROTTLE_MS - 1)).toBe(false);
    expect(takeReadSlot('b', 10_001)).toBe(true);
    expect(takeReadSlot('a', 10_000 + READ_THROTTLE_MS)).toBe(true);
  });
});
