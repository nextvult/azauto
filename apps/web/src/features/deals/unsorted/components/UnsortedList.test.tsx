import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeUnsortedCard } from '../testing/factories';
import { UnsortedList, VIRTUALIZE_AFTER } from './UnsortedList';

const ROW = 96;
const cards = (n: number) => Array.from({ length: n }, () => makeUnsortedCard());

/** jsdom'da o'lcham yo'q: aylanish konteyneri 400px deb o'lchanadi. */
let restore: Array<() => void> = [];
function mockLayout(height: number) {
  const define = (
    name: 'clientHeight' | 'clientWidth' | 'offsetHeight' | 'offsetWidth',
    value: number,
  ) => {
    const orig = Object.getOwnPropertyDescriptor(HTMLElement.prototype, name);
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, value });
    restore.push(() => {
      if (orig) Object.defineProperty(HTMLElement.prototype, name, orig);
      else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
    });
  };
  // virtual-core o'lchamni `clientHeight/clientWidth` dan oladi (v3.21).
  define('clientHeight', height);
  define('clientWidth', 600);
  // qator o'lchami (measureElement) konteynerdan alohida: har qator 96px.
  define('offsetHeight', ROW);
  define('offsetWidth', 600);
  const rect = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = () =>
    ({ width: 600, height: ROW, top: 0, left: 0, right: 600, bottom: ROW, x: 0, y: 0 }) as DOMRect;
  restore.push(() => {
    HTMLElement.prototype.getBoundingClientRect = rect;
  });
}

beforeEach(() => mockLayout(400));
afterEach(() => {
  restore.forEach((fn) => fn());
  restore = [];
});

describe('UnsortedList (F.14.2 virtualizatsiya)', () => {
  it("50 tagacha: hamma qator oddiy ro'yxatda chiziladi", () => {
    const list = cards(VIRTUALIZE_AFTER);
    render(
      <UnsortedList
        items={list}
        label="Ro'yxat"
        renderRow={(c) => <span>{c.clientName}</span>}
        onNearEnd={() => {}}
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(VIRTUALIZE_AFTER);
  });

  it("50 dan ko'p: faqat ko'rinadigan qatorlar DOM'da; oxiriga yaqin bo'lmasa keyingi sahifa so'ralmaydi", () => {
    const list = cards(120);
    const onNearEnd = vi.fn();
    render(
      <UnsortedList
        items={list}
        label="Ro'yxat"
        renderRow={(c) => <span>{c.clientName}</span>}
        onNearEnd={onNearEnd}
      />,
    );
    const rendered = screen.getAllByRole('listitem');
    expect(rendered.length).toBeGreaterThan(0);
    expect(rendered.length).toBeLessThan(40);
    expect(screen.getByText(list[0]!.clientName)).toBeInTheDocument();
    expect(screen.queryByText(list[119]!.clientName)).not.toBeInTheDocument();
    expect(onNearEnd).not.toHaveBeenCalled();
  });

  it("oxiriga yaqinlashganda keyingi sahifa so'raladi", () => {
    // Konteyner butun ro'yxatdan baland: oxirgi qatorlar ko'rinadi.
    restore.forEach((fn) => fn());
    restore = [];
    mockLayout(60 * ROW + 100);
    const list = cards(60);
    const onNearEnd = vi.fn();
    render(
      <UnsortedList
        items={list}
        label="Ro'yxat"
        renderRow={(c) => <span>{c.clientName}</span>}
        onNearEnd={onNearEnd}
      />,
    );
    expect(screen.getByText(list[59]!.clientName)).toBeInTheDocument();
    expect(onNearEnd).toHaveBeenCalled();
  });
});
