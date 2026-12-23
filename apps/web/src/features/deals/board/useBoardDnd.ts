import { useCallback, useEffect, useRef, useState, type DragEvent } from 'react';

// F.8.5: sudrash va tashlash (headless). `@dnd-kit` o'rnatilmagan va `src/ui` da sudrash o'rami
// yo'q, shuning uchun HTML5 drag hodisalari bilan. Klaviatura va telefon uchun ko'chirish
// kartochka menyusidan («Bosqichga o'tkazish»), sudrashga tayanmaydi.

/** Brauzerlararo: `dataTransfer` ga ham yoziladi (Firefox sudrashni boshlashi uchun shart). */
const MIME = 'application/x-azauto-deal';

export type DragCard = { dealId: string; fromColumn: string };

/** Tashlangan kartochka belgisi turadigan vaqt: `FRESH_MS` bilan teng (animatsiya almashib qolmasin). */
const DROP_MS = 1600;

/**
 * Sudrash rasmi: kartochka nusxasi biroz qiyshaygan, kattaroq va chuqur soyali (`.deal-card-ghost`).
 * Brauzer rasmni `dragstart` dan keyin oladi, nusxa keyingi kadrda o'chiriladi.
 */
function setGhost(e: DragEvent) {
  const el = e.currentTarget;
  const dt = e.dataTransfer;
  if (!dt || typeof dt.setDragImage !== 'function' || !(el instanceof HTMLElement)) return;
  const r = el.getBoundingClientRect();
  const ghost = el.cloneNode(true) as HTMLElement;
  ghost.classList.add('deal-card-ghost');
  ghost.style.width = `${r.width}px`;
  document.body.append(ghost);
  dt.setDragImage(ghost, e.clientX - r.left, e.clientY - r.top);
  requestAnimationFrame(() => ghost.remove());
}

export function useBoardDnd(o: {
  enabled: boolean;
  onDrop: (card: DragCard, toColumn: string) => void;
}) {
  const dragging = useRef<DragCard | null>(null);
  const [overColumn, setOverColumn] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [droppedId, setDroppedId] = useState<string | null>(null);

  useEffect(() => {
    if (!droppedId) return;
    const timer = setTimeout(() => setDroppedId(null), DROP_MS);
    return () => clearTimeout(timer);
  }, [droppedId]);

  const end = useCallback(() => {
    dragging.current = null;
    setDraggingId(null);
    setOverColumn(null);
  }, []);

  const cardProps = useCallback(
    (card: DragCard, draggable: boolean) =>
      o.enabled && draggable
        ? {
            draggable: true,
            onDragStart: (e: DragEvent) => {
              dragging.current = card;
              setDraggingId(card.dealId);
              e.dataTransfer?.setData(MIME, card.dealId);
              if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
              setGhost(e);
            },
            onDragEnd: end,
          }
        : {},
    [o.enabled, end],
  );

  const { onDrop } = o;
  const columnProps = useCallback(
    (column: string, accepts: boolean) =>
      o.enabled && accepts
        ? {
            onDragOver: (e: DragEvent) => {
              if (!dragging.current) return;
              e.preventDefault();
              if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
              setOverColumn(column);
            },
            onDragLeave: (e: DragEvent) => {
              if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
              setOverColumn((c) => (c === column ? null : c));
            },
            onDrop: (e: DragEvent) => {
              const card = dragging.current;
              end();
              if (!card) return;
              e.preventDefault();
              if (card.fromColumn === column) return;
              setDroppedId(card.dealId);
              onDrop(card, column);
            },
          }
        : {},
    [o.enabled, end, onDrop],
  );

  return { cardProps, columnProps, overColumn, draggingId, droppedId };
}
