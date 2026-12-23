import { Skeleton, SkeletonGroup } from '@/ui';

/** Pufakchalar: [chiquvchimi, kengligi px, balandligi px] — haqiqiy tarixga o'xshash aralash. */
const BUBBLES: ReadonlyArray<readonly [boolean, number, number]> = [
  [false, 260, 52],
  [true, 300, 70],
  [true, 220, 52],
  [false, 240, 52],
];

/** Tarix skeleti (`.chat-history` o'rnida): sana belgisi va pufakchalar. */
export function ChatHistorySkeleton({ label }: { label?: string }) {
  return (
    <SkeletonGroup className="chat-history chat-skeleton__history" label={label} gap={8}>
      <Skeleton width={56} height={10} style={{ justifySelf: 'center', margin: '6px 0' }} />
      {BUBBLES.map(([out, w, h], i) => (
        <Skeleton
          key={i}
          shape="block"
          width={w}
          height={h}
          style={{ justifySelf: out ? 'end' : 'start', maxWidth: '74%', borderRadius: 12 }}
        />
      ))}
    </SkeletonGroup>
  );
}

/**
 * Suhbat oynasi yuklanayotganda: haqiqiy `.chat` tuzilishi — sarlavha (`.chat-header`, o'sha
 * balandlik), tarix va yozish maydoni. Markazdagi spinner o'rniga; ma'lumot kelganda sakramaydi.
 */
export function ChatSkeleton({ embedded = false, label }: { embedded?: boolean; label?: string }) {
  return (
    <SkeletonGroup
      className="chat"
      label={label}
      gap={0}
      style={{ display: 'flex', flexDirection: 'column' }}
    >
      <div className="chat-header" data-embedded={embedded || undefined}>
        <Skeleton
          shape={embedded ? 'block' : 'circle'}
          width={embedded ? 30 : 32}
          height={embedded ? 30 : 32}
        />
        <div className="chat-header-main" style={{ display: 'grid', gap: 6 }}>
          <Skeleton width={180} height={14} />
          <Skeleton width={120} height={10} />
        </div>
      </div>
      <ChatHistorySkeleton />
      <div className="chat-composer">
        <Skeleton shape="block" height={80} style={{ borderRadius: 12 }} />
      </div>
    </SkeletonGroup>
  );
}
