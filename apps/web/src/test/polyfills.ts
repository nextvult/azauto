/**
 * jsdom'da yo'q brauzer API'lari (setup.ts ulaydi): matchMedia, IntersectionObserver,
 * ResizeObserver, BroadcastChannel. Testlar ularni boshqarishi uchun yordamchilar ham shu yerda.
 */

// --- matchMedia: `setViewportWidth(n)` bilan boshqariladi (F.14.4, 680 px) ---
let viewportWidth = 1280;
const mqlListeners = new Set<() => void>();

function evaluate(query: string): boolean {
  const max = /max-width:\s*(\d+)px/.exec(query);
  const min = /min-width:\s*(\d+)px/.exec(query);
  if (max && viewportWidth > Number(max[1])) return false;
  if (min && viewportWidth < Number(min[1])) return false;
  if (/prefers-color-scheme:\s*dark/.test(query)) return true;
  if (/display-mode:\s*standalone/.test(query)) return false;
  return Boolean(max || min);
}

export function setViewportWidth(width: number): void {
  viewportWidth = width;
  for (const fn of [...mqlListeners]) fn();
}

function matchMedia(query: string): MediaQueryList {
  const handlers = new Map<EventListenerOrEventListenerObject, () => void>();
  const mql = {
    media: query,
    get matches() {
      return evaluate(query);
    },
    onchange: null,
    addEventListener(_type: string, l: EventListenerOrEventListenerObject) {
      const fn = () => {
        const ev = { matches: evaluate(query), media: query } as MediaQueryListEvent;
        if (typeof l === 'function') l(ev);
        else l.handleEvent(ev);
      };
      handlers.set(l, fn);
      mqlListeners.add(fn);
    },
    removeEventListener(_type: string, l: EventListenerOrEventListenerObject) {
      const fn = handlers.get(l);
      if (fn) mqlListeners.delete(fn);
      handlers.delete(l);
    },
    addListener(l: EventListenerOrEventListenerObject) {
      mql.addEventListener('change', l);
    },
    removeListener(l: EventListenerOrEventListenerObject) {
      mql.removeEventListener('change', l);
    },
    dispatchEvent: () => true,
  };
  return mql as unknown as MediaQueryList;
}

// --- IntersectionObserver: `triggerIntersection(el, true)` bilan qo'lda ---
const observers = new Set<MockIntersectionObserver>();
class MockIntersectionObserver implements IntersectionObserver {
  readonly root = null;
  readonly rootMargin = '0px';
  readonly thresholds = [0];
  readonly scrollMargin = '0px';
  readonly elements = new Set<Element>();
  constructor(private readonly cb: IntersectionObserverCallback) {
    observers.add(this);
  }
  observe(el: Element) {
    this.elements.add(el);
  }
  unobserve(el: Element) {
    this.elements.delete(el);
  }
  disconnect() {
    this.elements.clear();
    observers.delete(this);
  }
  takeRecords(): IntersectionObserverEntry[] {
    return [];
  }
  fire(el: Element, isIntersecting: boolean) {
    const entry = {
      target: el,
      isIntersecting,
      intersectionRatio: isIntersecting ? 1 : 0,
    } as IntersectionObserverEntry;
    this.cb([entry], this);
  }
}

/** Element ko'rindi/yo'qoldi (useInfiniteScroll testlari, F.5.4). */
export function triggerIntersection(el: Element, isIntersecting = true): void {
  for (const o of [...observers]) if (o.elements.has(el)) o.fire(el, isIntersecting);
}

class MockResizeObserver implements ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

// --- BroadcastChannel: bir jarayon ichida, bir xil nomli boshqa nusxalarga (F.4.5, T8) ---
const channels = new Map<string, Set<MockBroadcastChannel>>();
class MockBroadcastChannel extends EventTarget implements BroadcastChannel {
  onmessage: ((this: BroadcastChannel, ev: MessageEvent) => unknown) | null = null;
  onmessageerror: ((this: BroadcastChannel, ev: MessageEvent) => unknown) | null = null;
  private closed = false;
  constructor(readonly name: string) {
    super();
    const set = channels.get(name) ?? new Set();
    set.add(this);
    channels.set(name, set);
  }
  postMessage(message: unknown): void {
    if (this.closed) throw new Error('BroadcastChannel yopilgan');
    for (const other of channels.get(this.name) ?? []) {
      if (other === this) continue;
      queueMicrotask(() => other.deliver(message));
    }
  }
  deliver(data: unknown) {
    if (this.closed) return;
    const ev = new MessageEvent('message', { data });
    this.onmessage?.call(this, ev);
    this.dispatchEvent(ev);
  }
  close(): void {
    this.closed = true;
    channels.get(this.name)?.delete(this);
  }
}

/** Boshqa tabdan xabar keldi (T8): shu nomli hamma kanalga yetkaziladi. */
export function broadcastFromOtherTab(name: string, message: unknown): void {
  for (const ch of channels.get(name) ?? []) queueMicrotask(() => ch.deliver(message));
}

/** `navigator.onLine` ni o'zgartirib `online`/`offline` hodisasini yuboradi (F.10, T23). */
export function setOnline(online: boolean): void {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => online });
  window.dispatchEvent(new Event(online ? 'online' : 'offline'));
}

export function installPolyfills(): void {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: matchMedia,
  });
  Object.assign(globalThis, {
    IntersectionObserver: MockIntersectionObserver,
    ResizeObserver: MockResizeObserver,
    BroadcastChannel: MockBroadcastChannel,
  });
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
  // jsdom «Not implemented: window.scrollTo» (Shell'dagi `ScrollRestoration`) — jim no-op.
  Object.defineProperty(window, 'scrollTo', {
    configurable: true,
    writable: true,
    value: () => {},
  });
}

export function resetPolyfills(): void {
  viewportWidth = 1280;
  mqlListeners.clear();
  observers.clear();
  for (const set of channels.values()) for (const ch of set) ch.close();
  channels.clear();
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true });
}
