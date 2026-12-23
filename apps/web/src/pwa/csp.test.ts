import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyCsp, buildCsp, injectCspMeta, inlineScriptBodies } from './csp';

const sha256 = (s: string) => createHash('sha256').update(s, 'utf8').digest('base64');
const indexHtml = readFileSync(join(process.cwd(), 'index.html'), 'utf8');
const formHtml = readFileSync(join(process.cwd(), 'form.html'), 'utf8');

function directive(csp: string, name: string): string {
  return (
    csp
      .split(';')
      .map((d) => d.trim())
      .find((d) => d.startsWith(`${name} `)) ?? ''
  );
}

describe('CSP meta (T5 xavfsizlik, production)', () => {
  it('faqat src siz inline skriptlar olinadi', () => {
    const html =
      '<script>a()</script><script type="module" src="/x.js"></script><script>  </script>' +
      '<SCRIPT data-x="1">b()</SCRIPT>';
    expect(inlineScriptBodies(html)).toEqual(['a()', 'b()']);
  });

  it("script-src: 'self' + xesh; unsafe-inline/unsafe-eval yo'q; object-src none", () => {
    const csp = buildCsp('app', ['abc=']);
    expect(directive(csp, 'script-src')).toBe("script-src 'self' 'sha256-abc='");
    expect(csp).not.toMatch(/unsafe-eval/);
    expect(directive(csp, 'script-src')).not.toMatch(/unsafe-inline/);
    // X-5: uslublar ham faqat fayldan (React `style={{}}` CSSOM orqali — CSP to'smaydi).
    expect(directive(csp, 'style-src')).toBe("style-src 'self'");
    expect(directive(csp, 'object-src')).toBe("object-src 'none'");
    expect(directive(csp, 'base-uri')).toBe("base-uri 'self'");
    expect(directive(csp, 'connect-src')).toBe("connect-src 'self'");
    expect(directive(csp, 'worker-src')).toBe("worker-src 'self'");
    // Meta'da ishlamaydigan direktivalar qo'yilmaydi.
    expect(csp).not.toMatch(/frame-ancestors|report-uri|sandbox/);
  });

  it("ochiq forma: worker va media yo'q", () => {
    const csp = buildCsp('form', []);
    expect(directive(csp, 'script-src')).toBe("script-src 'self'");
    expect(directive(csp, 'worker-src')).toBe("worker-src 'none'");
    expect(directive(csp, 'media-src')).toBe("media-src 'none'");
  });

  it("meta charset'dan keyin, skriptlardan oldin; ikkinchi marta qo'shilmaydi", () => {
    const html = '<html><head>\n<meta charset="UTF-8" />\n<script>x()</script></head></html>';
    const out = injectCspMeta(html, "default-src 'self'");
    const meta = out.indexOf('http-equiv="Content-Security-Policy"');
    expect(meta).toBeGreaterThan(out.indexOf('charset'));
    expect(meta).toBeLessThan(out.indexOf('<script>'));
    expect(injectCspMeta(out, 'x')).toBe(out);
  });

  it('index.html: tema skriptining aynan xeshi siyosatda (miltillashsiz tema buzilmaydi)', () => {
    const bodies = inlineScriptBodies(indexHtml);
    expect(bodies).toHaveLength(1);
    const out = applyCsp(indexHtml, 'app', sha256);
    expect(out).toContain(`'sha256-${sha256(bodies[0] ?? '')}'`);
  });

  it("form.html: inline skript yo'q — script-src faqat 'self'", () => {
    expect(inlineScriptBodies(formHtml)).toEqual([]);
    expect(applyCsp(formHtml, 'form', sha256)).toContain("script-src 'self';");
  });
});
