import { resetReadThrottleForTests } from '../chat/readThrottle';
import { resetForTests as resetChannel } from '../presence/channel';
import { resetForTests as resetStore } from '../presence/store';
import { resetForTests as resetRealtime } from '../realtime';

/**
 * Feature holatini tozalaydi (presence sanoqlari, taymerlar, store, realtime obunalar).
 * `@/test` ning `resetAppState` i bu modullarni bilmaydi: testlar `afterEach` da chaqiradi.
 */
export function resetConversationsState(): void {
  resetChannel();
  resetStore();
  resetRealtime();
  resetReadThrottleForTests();
}
