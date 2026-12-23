import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formatDocumentTitle, useDocumentMeta, useDocumentTitleOverride } from './useDocumentMeta';

function Page(props: { title: string; company?: unknown; override?: string | null }) {
  useDocumentMeta({ title: props.title, company: props.company });
  return props.override !== undefined ? <Override name={props.override} /> : null;
}
function Override({ name }: { name: string | null }) {
  useDocumentTitleOverride(name);
  return null;
}

describe('useDocumentMeta', () => {
  let og: HTMLMetaElement;
  let themeColor: HTMLMetaElement;
  beforeEach(() => {
    og = document.createElement('meta');
    og.setAttribute('property', 'og:title');
    og.content = 'CRM';
    themeColor = document.createElement('meta');
    themeColor.name = 'theme-color';
    themeColor.content = '#000000';
    document.head.append(og, themeColor);
  });
  afterEach(() => {
    og.remove();
    themeColor.remove();
  });

  it('format: «sahifa — kompaniya», bo‘sh va takroriy qismlarsiz', () => {
    expect(formatDocumentTitle(['Savdo', 'Avto'])).toBe('Savdo — Avto');
    expect(formatDocumentTitle(['', ' Avto '])).toBe('Avto');
    expect(formatDocumentTitle(['CRM', 'CRM'])).toBe('CRM');
    expect(formatDocumentTitle([null, undefined])).toBe('');
  });

  it('kompaniya nomi sozlamadan; yo‘q bo‘lsa ilova nomi (og:title)', () => {
    const { rerender } = render(<Page title="Savdo" company="Avto Plus" />);
    expect(document.title).toBe('Savdo — Avto Plus');
    rerender(<Page title="Kirish" company={undefined} />);
    expect(document.title).toBe('Kirish — CRM');
  });

  it('sahifa obyekti nomi (mijoz ismi) marshrut nomi o‘rniga; yopilganda qaytadi', () => {
    const { rerender } = render(<Page title="Mijozlar" company="Avto" override="Ali Valiyev" />);
    expect(document.title).toBe('Ali Valiyev — Avto');
    rerender(<Page title="Mijozlar" company="Avto" />);
    expect(document.title).toBe('Mijozlar — Avto');
  });
});
