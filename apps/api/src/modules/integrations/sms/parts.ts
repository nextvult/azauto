/**
 * SMS bo'laklari (9.9): GSM-7 — 160 belgi (ko'p bo'lakda 153), UCS-2 — 70 (ko'p bo'lakda 67).
 * GSM-7 kengaytma belgilari (`^{}\[~]|€`) ikki o'rin egallaydi.
 */

const GSM7 =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞ\u001bÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?' +
  '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM7_EXT = '^{}\\[~]|€\f';

const BASIC = new Set(GSM7);
const EXT = new Set(GSM7_EXT);

export interface SmsParts {
  encoding: 'GSM7' | 'UCS2';
  units: number;
  parts: number;
}

export function smsParts(text: string): SmsParts {
  let gsm = true;
  let units = 0;
  for (const ch of text) {
    if (BASIC.has(ch)) units += 1;
    else if (EXT.has(ch)) units += 2;
    else {
      gsm = false;
      break;
    }
  }
  if (gsm) return { encoding: 'GSM7', units, parts: units <= 160 ? 1 : Math.ceil(units / 153) };
  // UCS-2: UTF-16 kod birliklari (emoji — 2 ta).
  const u = text.length;
  return { encoding: 'UCS2', units: u, parts: u <= 70 ? 1 : Math.ceil(u / 67) };
}
