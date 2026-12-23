import { lazy, type ComponentType } from 'react';

/**
 * Lazy komponent + oldindan yuklash. Modul yuklanib bo'lgach komponent to'g'ridan-to'g'ri chiziladi
 * (`React.lazy` birinchi chizishda bir lahza `Suspense` ga tushmaydi) — bosqichlar orasida
 * miltillash yo'q. Bosqich chunk'i (va CSS'i) oyna ochilishi bilan fonda yuklanadi.
 */
export function preloadable<P extends object>(
  load: () => Promise<ComponentType<P>>,
): { Component: ComponentType<P>; preload: () => Promise<unknown> } {
  let loaded: ComponentType<P> | null = null;
  let pending: Promise<ComponentType<P>> | null = null;
  const preload = () =>
    (pending ??= load().then(
      (c) => (loaded = c),
      (e: unknown) => {
        pending = null; // keyingi urinishda qayta yuklansin
        throw e;
      },
    ));
  const Lazy = lazy(() => preload().then((c) => ({ default: c })));
  function Component(props: P) {
    const C = loaded;
    return C ? <C {...props} /> : <Lazy {...props} />;
  }
  return { Component, preload };
}
