import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { lazySlot } from './featureWiring';

describe('lazySlot', () => {
  it("chunk yuklanguncha joyida skelet, keyin komponent (sahifa Suspense'iga chiqmaydi)", async () => {
    let resolve!: (c: (p: { name: string }) => ReactNode) => void;
    const Slot = lazySlot<{ name: string }>(
      () => new Promise((r) => (resolve = r)),
      <span data-testid="skeleton" className="ui-skeleton" />,
    );
    render(<Slot name="Ali" />);
    expect(screen.getByTestId('skeleton')).toBeInTheDocument();
    await act(async () => resolve(({ name }) => <p>salom {name}</p>));
    expect(await screen.findByText('salom Ali')).toBeInTheDocument();
    expect(screen.queryByTestId('skeleton')).not.toBeInTheDocument();
  });
});
