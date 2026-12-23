import { describe, expect, it } from 'vitest';
import { PREVIEW_MAX, truncatePreview } from './preview';

describe('truncatePreview (2.5.2: 70 belgi)', () => {
  it("qisqa matn o'zgarmaydi, bo'shliqlar siqiladi", () => {
    expect(truncatePreview('  Salom\n  dunyo  ')).toBe('Salom dunyo');
  });

  it("uzun matn 70 belgiga (oxirida «…») qirqiladi, emoji bo'linmaydi", () => {
    const out = truncatePreview('a'.repeat(80));
    expect([...out]).toHaveLength(PREVIEW_MAX);
    expect(out.endsWith('…')).toBe(true);
    const emoji = truncatePreview('😀'.repeat(80));
    expect([...emoji].every((c) => c === '😀' || c === '…')).toBe(true);
  });
});
