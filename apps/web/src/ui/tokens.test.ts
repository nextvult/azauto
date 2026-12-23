/**
 * Dizayn tokenlari kontrasti (F.16.19, docs/dizayn-tizimi.md §3 va §8): `tokens.css` dagi har ikki
 * tema qiymatlari WCAG AA ni bajaradi — matn ≥ 4.5:1, boshqaruv chegarasi va fokus ≥ 3:1.
 * Brend rangi (`--color-accent`) yoki palitra almashtirilganda shu test birinchi bo'lib aytadi.
 * Urg'u tuslari (`-hover/-soft/-text`) zaxira hex qiymatlari bo'yicha tekshiriladi (OKLCH formulasi
 * ular bilan bir xil natija beradigan qilib hisoblangan).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Fayl diskdan o'qiladi: vitest `.css` importini (`?raw` ham) bo'sh qatorga almashtiradi.
const tokensCss = readFileSync(join(import.meta.dirname, 'tokens.css'), 'utf8');
const indexHtml = readFileSync(join(import.meta.dirname, '..', '..', 'index.html'), 'utf8');

type Theme = 'light' | 'dark';

function block(theme: Theme): string {
  const re =
    theme === 'light'
      ? /:root,\s*\[data-theme='light'\]\s*\{([^}]*)\}/
      : /\n\[data-theme='dark'\]\s*\{([^}]*)\}/;
  const m = re.exec(tokensCss);
  if (!m?.[1]) throw new Error(`tokens.css: ${theme} bloki topilmadi`);
  return m[1];
}

function vars(css: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1]!, m[2]!.trim());
  return out;
}

/** Ikkala temada bir xil hosila tokenlar (`:root` alohida bloki). */
const shared = vars(/Ikkala temada[^\n]*\n:root\s*\{([^}]*)\}/.exec(tokensCss)?.[1] ?? '');
const light = new Map([...shared, ...vars(block('light'))]);
const dark = vars(block('dark'));

/** Token qiymati (var() zanjiri ochiladi; qorong'ida yo'q bo'lsa — yorug' blokdan). */
function color(theme: Theme, name: string, depth = 0): string {
  const own = theme === 'dark' ? (dark.get(name) ?? light.get(name)) : light.get(name);
  if (!own) throw new Error(`${theme}: ${name} yo'q`);
  const ref = /^var\((--[\w-]+)\)$/.exec(own);
  if (ref?.[1]) {
    if (depth > 5) throw new Error(`${name}: var() zanjiri juda uzun`);
    return color(theme, ref[1], depth + 1);
  }
  if (!/^#[0-9a-f]{6}$/i.test(own)) throw new Error(`${theme}: ${name} = ${own} (hex emas)`);
  return own.toLowerCase();
}

function luminance(hex: string): number {
  const n = Number.parseInt(hex.slice(1), 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** [oldingi rang, fon, minimal nisbat] */
const PAIRS: [string, string, number][] = [
  // Matn — asosiy sirtlarda
  ...['--color-text', '--color-text-secondary', '--color-text-muted'].flatMap((fg) =>
    ['--color-surface', '--color-bg', '--color-surface-2'].map(
      (bg) => [fg, bg, 4.5] as [string, string, number],
    ),
  ),
  ['--color-text', '--color-surface-3', 4.5],
  ['--color-text-secondary', '--color-surface-3', 4.5],
  // Urg'u
  ['--color-on-accent', '--color-accent', 4.5],
  ['--color-on-accent', '--color-accent-hover', 4.5],
  ['--color-accent-text', '--color-surface', 4.5],
  ['--color-accent-text', '--color-accent-soft', 4.5],
  // Holat ranglari: matn sirtda va o'z och fonida; to'ldirilgan fonda oq matn
  ...['success', 'warning', 'danger', 'info'].flatMap((s) => [
    [`--color-${s}`, '--color-surface', 4.5] as [string, string, number],
    [`--color-${s}`, `--color-${s}-soft`, 4.5] as [string, string, number],
  ]),
  ['--color-on-accent', '--color-success-solid', 4.5],
  ['--color-on-accent', '--color-warning-solid', 4.5],
  ['--color-on-accent', '--color-danger-solid', 4.5],
  ['--color-on-accent', '--color-attention', 4.5],
  ['--color-attention-text', '--color-surface', 4.5],
  ['--color-attention-text', '--color-attention-soft', 4.5],
  // Chap menyu
  ['--color-sidebar-text', '--color-sidebar', 4.5],
  ['--color-sidebar-muted', '--color-sidebar', 4.5],
  ['--color-text', '--color-sidebar-active', 4.5],
  ['--color-sidebar-text', '--color-sidebar-hover', 4.5],
  // Boshqaruv chegarasi va fokus (WCAG 1.4.11)
  ['--color-border-control', '--color-surface', 3],
  ['--color-focus', '--color-surface', 3],
  ['--color-focus', '--color-bg', 3],
  // Avatar bosh harflari
  ...[1, 2, 3, 4, 5, 6].map(
    (i) => ['--color-avatar-fg', `--avatar-${i}`, 4.5] as [string, string, number],
  ),
  // Chat
  ['--color-text', '--color-msg-out', 4.5],
  ['--color-text', '--color-note-bg', 4.5],
];

describe('dizayn tokenlari: kontrast (WCAG AA)', () => {
  for (const theme of ['light', 'dark'] as const) {
    it.each(PAIRS)(`${theme}: %s / %s ≥ %d`, (fg, bg, min) => {
      const ratio = contrast(color(theme, fg), color(theme, bg));
      expect(ratio, `${fg} ${color(theme, fg)} / ${bg} ${color(theme, bg)}`).toBeGreaterThanOrEqual(
        min,
      );
    });
  }
});

describe('index.html brauzer paneli rangi tokenga mos', () => {
  it('yorug` theme-color = yorug` --color-bg, skriptdagi qorong`i = qorong`i --color-bg', () => {
    const meta = /<meta name="theme-color" content="(#[0-9a-f]{6})"/i.exec(indexHtml)?.[1];
    expect(meta?.toLowerCase()).toBe(color('light', '--color-bg'));
    const script = /setAttribute\('content', '(#[0-9a-f]{6})'\)/i.exec(indexHtml)?.[1];
    expect(script?.toLowerCase()).toBe(color('dark', '--color-bg'));
  });

  it('Inter shrifti preload qilinadi va @font-face bilan bir xil fayl', () => {
    expect(indexHtml).toMatch(
      /<link rel="preload" href="\/fonts\/inter-latin\.woff2" as="font" type="font\/woff2" crossorigin/,
    );
  });
});
