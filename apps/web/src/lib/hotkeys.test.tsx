import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { isTypingTarget, useEscStack, useHotkey } from './hotkeys';

function Search({ onOpen }: { onOpen: () => void }) {
  useHotkey('mod+k', onOpen);
  return <input aria-label="matn" />;
}

describe('hotkeys (F.12.5)', () => {
  it('Ctrl+K — qidiruv, matn maydonida ham ishlaydi', async () => {
    const onOpen = vi.fn();
    render(<Search onOpen={onOpen} />);
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(onOpen).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByLabelText('matn'));
    await userEvent.keyboard('{Control>}k{/Control}');
    expect(onOpen).toHaveBeenCalledTimes(2);
    await userEvent.keyboard('k');
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('Esc steki: eng ustkisi, keyin pastkisi; o’chiq ishtirok etmaydi', async () => {
    const calls: string[] = [];
    function Layer({ name, enabled = true }: { name: string; enabled?: boolean }) {
      useEscStack(() => calls.push(name), enabled);
      return null;
    }
    const { rerender } = render(
      <>
        <Layer name="past" />
        <Layer name="ust" />
        <Layer name="ochiq-emas" enabled={false} />
      </>,
    );
    await userEvent.keyboard('{Escape}');
    expect(calls).toEqual(['ust']);
    rerender(<Layer name="past" />);
    await userEvent.keyboard('{Escape}');
    expect(calls).toEqual(['ust', 'past']);
  });

  it('stek bo’sh bo’lsa useHotkey(escape) ishlaydi', async () => {
    const onEsc = vi.fn();
    function C() {
      useHotkey('escape', onEsc);
      return null;
    }
    render(<C />);
    await userEvent.keyboard('{Escape}');
    expect(onEsc).toHaveBeenCalledTimes(1);
  });

  it('isTypingTarget: input/textarea/contenteditable', () => {
    const input = document.createElement('input');
    const box = document.createElement('input');
    box.type = 'checkbox';
    const div = document.createElement('div');
    expect(isTypingTarget(input)).toBe(true);
    expect(isTypingTarget(document.createElement('textarea'))).toBe(true);
    expect(isTypingTarget(box)).toBe(false);
    expect(isTypingTarget(div)).toBe(false);
  });
});
