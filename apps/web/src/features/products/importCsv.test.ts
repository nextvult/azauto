import { describe, expect, it } from 'vitest';
import { PRODUCTS_DEMO } from './demo';
import { fileKind, guessFields, parseCsv, planImport } from './importCsv';

describe('tovar importi (CSV)', () => {
  it('fayl turi: faqat .csv o‘qiladi, Excel — alohida xabar, boshqasi — xato', () => {
    expect(fileKind('narx.CSV')).toBe('csv');
    expect(fileKind('narx.xlsx')).toBe('excel');
    expect(fileKind('narx.xls')).toBe('excel');
    expect(fileKind('bad.txt')).toBe('other');
    expect(fileKind('nomsiz')).toBe('other');
  });

  it('CSV: `;` va `,`, qo‘shtirnoq, BOM, bo‘sh qatorlar', () => {
    expect(parseCsv('﻿a;b\r\n1;"x;y"\n\n2;"say ""hi"""\n')).toEqual([
      ['a', 'b'],
      ['1', 'x;y'],
      ['2', 'say "hi"'],
    ]);
    expect(parseCsv('a,b\n1,"q\nw"')).toEqual([
      ['a', 'b'],
      ['1', 'q\nw'],
    ]);
  });

  it('sarlavhadan maydon taxmini (takrorlanmaydi)', () => {
    expect(guessFields(['Artikul', 'Наименование', 'Цена опт $', 'Цена розн.', 'Izoh'])).toEqual([
      'code',
      'name',
      'wholesaleUsd',
      'price',
      'skip',
    ]);
  });

  it('quruq hisob: yangi, yangilanadi, o‘zgarishsiz, xato qatorlar', () => {
    const list = PRODUCTS_DEMO.products;
    const first = list[0]!;
    const plan = planImport(
      [
        ['NEW-1', 'Yangi', '1000'],
        [first.code, first.name, String(first.price)],
        [first.code, first.name, '1'],
        ['', 'kodsiz', '5'],
        ['NEW-2', 'Narx xato', 'abc'],
      ],
      ['code', 'name', 'price'],
      list,
      'hozir',
    );
    expect(plan).toMatchObject({
      created: 1,
      updated: 1,
      skipped: 1,
      errors: 2,
      errorRows: [5, 6],
    });
    expect(plan.products).toHaveLength(list.length + 1);
    expect(plan.products.find((p) => p.code === first.code)?.price).toBe(1);
    expect(plan.products.find((p) => p.code === 'NEW-1')).toMatchObject({
      name: 'Yangi',
      price: 1000,
    });
  });
});
