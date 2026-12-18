import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { chromium, type Browser } from 'playwright-core';
import { env } from '../config/env.js';
import { AppError } from './errors.js';
import { logger } from './logger.js';

/**
 * HTML → PDF (S.2.9, 7.10.3). Loyihada PDF dvigateli bitta: Playwright + Chromium (headless).
 * - har jarayonda bitta brauzer, har ish uchun yangi kontekst; 100 ishdan keyin qayta ishga tushadi;
 * - tarmoq yopiq: `data:` dan boshqa hamma so'rov bloklanadi (SSRF yo'q, tashqi resurs yo'q);
 * - shrift loyihadagi Noto Sans (`assets/fonts`), tizim shriftiga tayanilmaydi;
 * - ish vaqti 30 soniya.
 */

const RENDER_TIMEOUT_MS = 30_000;
const RESTART_AFTER = 100;

let browser: Promise<Browser> | null = null;
let rendered = 0;

async function getBrowser(): Promise<Browser> {
  if (browser && rendered >= RESTART_AFTER) {
    const old = browser;
    browser = null;
    rendered = 0;
    void old.then((b) => b.close()).catch(() => undefined);
  }
  browser ??= chromium
    .launch({
      headless: true,
      ...(env.PDF_CHROMIUM_PATH ? { executablePath: env.PDF_CHROMIUM_PATH } : {}),
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'],
    })
    .catch((err: unknown) => {
      browser = null;
      throw err;
    });
  return browser;
}

let fontCss: string | null = null;
/** Noto Sans `@font-face` (data URI): kirill va o'zbek lotin harflari bir xil chiqadi. */
export function pdfFontFaceCss(): string {
  if (!fontCss) {
    const b64 = readFileSync(new URL('../../assets/fonts/NotoSans.ttf', import.meta.url)).toString(
      'base64',
    );
    fontCss =
      `@font-face{font-family:'Noto Sans';font-weight:100 900;font-style:normal;` +
      `src:url(data:font/ttf;base64,${b64}) format('truetype');}`;
  }
  return fontCss;
}

/** HTML matn ekranlash: shablonlarga faqat shu orqali qiymat qo'yiladi. */
export function esc(v: string | number | null | undefined): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export async function renderHtmlToPdf(input: {
  html: string;
  pageSize?: 'A4' | 'A5';
  landscape?: boolean;
}): Promise<Readable> {
  const b = await getBrowser();
  rendered += 1;
  const context = await b.newContext({ javaScriptEnabled: false });
  try {
    await context.route('**/*', (route) => {
      const url = route.request().url();
      return url.startsWith('data:') || url === 'about:blank' ? route.continue() : route.abort();
    });
    const page = await context.newPage();
    page.setDefaultTimeout(RENDER_TIMEOUT_MS);
    await page.setContent(input.html, { waitUntil: 'load', timeout: RENDER_TIMEOUT_MS });
    const pdf = await page.pdf({
      format: input.pageSize ?? 'A4',
      landscape: input.landscape ?? false,
      printBackground: true,
      margin: { top: '12mm', bottom: '14mm', left: '12mm', right: '12mm' },
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate:
        '<div style="font-size:8px;width:100%;text-align:center;color:#666">' +
        '<span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    });
    return Readable.from(pdf);
  } catch (err) {
    logger.error({ err }, 'renderHtmlToPdf xato');
    throw new AppError('INTERNAL', { message: 'PRINT_RENDER_FAILED' });
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** Worker to'xtaganda va testlarda. */
export async function closePdfBrowser(): Promise<void> {
  const b = browser;
  browser = null;
  rendered = 0;
  if (b) await (await b.catch(() => null))?.close();
}
