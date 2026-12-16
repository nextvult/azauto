// Segment almashganda `:id` sahifadan ro'yxatga qaytish (F.9.5.3) — bir martalik istisno.
let keepRouteOnce = false;

/**
 * Keyingi segment almashuvida joriy sahifada qolish (masalan mijoz kartasidagi «Optom bo'limida
 * qidirish» — aynan shu kartani boshqa bo'limda ochish uchun). Bir martalik.
 */
export function keepRouteOnNextSegmentSwitch(): void {
  keepRouteOnce = true;
}

/** Istisno kutyaptimi (o'chirmaydi): `RouteGuards` eski segment sahifasini yashirish-yashirmaslikni biladi. */
export function isKeepRoutePending(): boolean {
  return keepRouteOnce;
}

/** `SegmentListRedirect` chaqiradi: istisno bo'lsa `true` qaytaradi va uni o'chiradi. */
export function consumeKeepRoute(): boolean {
  const keep = keepRouteOnce;
  keepRouteOnce = false;
  return keep;
}
