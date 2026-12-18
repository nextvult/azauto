import { createReadStream } from 'node:fs';

/**
 * Oqimli CSV o'qish (7.9.2): fayl xotiraga to'liq yuklanmaydi.
 * - Kodlash: UTF-8 (BOM olinadi); UTF-8 emas bo'lsa (`TextDecoder` `fatal`) — `windows-1251`.
 * - Ajratuvchi sarlavha qatoridan: `,`, `;` yoki tab (qaysi biri ko'p bo'lsa). Qo'shtirnoq `"`.
 */

export const csvLimits = {
  /** Bitta katak (belgi). Oshsa qator `IMPORT_ROW_TOO_LONG`. */
  maxCell: 5000,
  /** Bitta yozuv (yopilmagan qo'shtirnoq fayl oxirigacha cho'zilmasligi uchun). */
  maxRecordChars: 1_000_000,
};

export class CsvFileError extends Error {
  constructor(readonly code: 'DATA_FILE_INVALID') {
    super(code);
  }
}

export type CsvEncoding = 'utf-8' | 'windows-1251';

/** Faylni oqim bilan bir marta o'qib, UTF-8 ekanini tekshiradi. */
export async function detectEncoding(path: string): Promise<CsvEncoding> {
  const dec = new TextDecoder('utf-8', { fatal: true });
  try {
    for await (const chunk of createReadStream(path, { highWaterMark: 256 * 1024 })) {
      dec.decode(chunk as Buffer, { stream: true });
    }
    dec.decode();
    return 'utf-8';
  } catch {
    return 'windows-1251';
  }
}

export function detectDelimiter(headerLine: string): string {
  const count = (d: string) => {
    let n = 0;
    let q = false;
    for (const ch of headerLine) {
      if (ch === '"') q = !q;
      else if (!q && ch === d) n += 1;
    }
    return n;
  };
  const c = [',', ';', '\t'].map((d) => [d, count(d)] as const);
  c.sort((a, b) => b[1] - a[1]);
  return c[0]![1] > 0 ? c[0]![0] : ',';
}

export interface CsvRecord {
  /** Yozuv tartib raqami (sarlavha 1). */
  row: number;
  fields: string[];
  /** Asl matn (xatolar hisoboti uchun, qisqartirilgan). */
  raw: string;
  tooLong: boolean;
}

async function* decodedChunks(path: string, encoding: CsvEncoding): AsyncGenerator<string> {
  const dec = new TextDecoder(encoding);
  let first = true;
  for await (const chunk of createReadStream(path, { highWaterMark: 256 * 1024 })) {
    let s = dec.decode(chunk as Buffer, { stream: true });
    if (first) {
      if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
      first = false;
    }
    if (s) yield s;
  }
  const tail = dec.decode();
  if (tail) yield tail;
}

/** Yozuvlarni ketma-ket beradi. Birinchi yozuv — sarlavha (`row = 1`). */
export async function* readCsv(
  path: string,
  o: { encoding?: CsvEncoding } = {},
): AsyncGenerator<CsvRecord & { delimiter: string }> {
  const encoding = o.encoding ?? (await detectEncoding(path));
  let delimiter: string | null = null;
  let pending = '';
  let row = 0;
  let fields: string[] = [];
  let cell = '';
  let raw = '';
  let quoted = false;
  let afterQuote = false;
  let tooLong = false;
  let recordChars = 0;

  const flushRecord = function* (): Generator<CsvRecord & { delimiter: string }> {
    fields.push(cell);
    row += 1;
    const isEmpty = fields.length === 1 && fields[0] === '';
    if (!isEmpty) {
      yield { row, fields, raw: raw.slice(0, 2000), tooLong, delimiter: delimiter! };
    } else {
      row -= 1;
    }
    fields = [];
    cell = '';
    raw = '';
    tooLong = false;
    recordChars = 0;
  };

  const consume = function* (s: string): Generator<CsvRecord & { delimiter: string }> {
    for (let i = 0; i < s.length; i += 1) {
      const ch = s[i]!;
      recordChars += 1;
      if (recordChars > csvLimits.maxRecordChars) throw new CsvFileError('DATA_FILE_INVALID');
      if (quoted) {
        if (ch === '"') {
          if (s[i + 1] === '"') {
            cell += '"';
            raw += '""';
            i += 1;
            continue;
          }
          // Yopuvchi qo'shtirnoq (yoki bo'lak chegarasidagi `""` ning birinchisi — keyingi belgi hal qiladi).
          quoted = false;
          afterQuote = true;
          raw += ch;
          continue;
        }
        if (cell.length < csvLimits.maxCell) cell += ch;
        else tooLong = true;
        raw += ch;
        continue;
      }
      if (afterQuote && ch === '"') {
        quoted = true;
        afterQuote = false;
        cell += '"';
        raw += ch;
        continue;
      }
      afterQuote = false;
      if (ch === '"' && cell === '') {
        quoted = true;
        raw += ch;
        continue;
      }
      if (ch === delimiter) {
        fields.push(cell);
        cell = '';
        raw += ch;
        continue;
      }
      if (ch === '\n') {
        yield* flushRecord();
        continue;
      }
      if (ch === '\r') continue;
      if (cell.length < csvLimits.maxCell) cell += ch;
      else tooLong = true;
      raw += ch;
    }
  };

  for await (const chunk of decodedChunks(path, encoding)) {
    if (delimiter === null) {
      pending += chunk;
      const nl = pending.search(/\r?\n/);
      if (nl < 0 && pending.length < csvLimits.maxRecordChars) continue;
      delimiter = detectDelimiter(nl < 0 ? pending : pending.slice(0, nl));
      const s = pending;
      pending = '';
      yield* consume(s);
      continue;
    }
    yield* consume(chunk);
  }
  if (delimiter === null) {
    if (!pending) return;
    delimiter = detectDelimiter(pending);
    yield* consume(pending);
  }
  if (quoted) throw new CsvFileError('DATA_FILE_INVALID');
  if (cell !== '' || fields.length) yield* flushRecord();
}
