import { describe, expect, it } from 'vitest';
import { formatPrintDate, formatPrintMoney, moneyToWords } from '../printFormat';

describe('print format', () => {
  it('prints dates as dd.mm.yyyy', () => {
    expect(formatPrintDate('2026-12-27T10:00')).toBe('27.12.2026');
    expect(formatPrintDate('2026-12-27')).toBe('27.12.2026');
  });

  it('groups thousands', () => {
    expect(formatPrintMoney(23230).replace(/\u00a0|\u202f/g, ' ')).toBe('23 230,00 ₽');
  });

  it('writes amounts in words', () => {
    expect(moneyToWords(23230)).toBe('Двадцать три тысячи двести тридцать рублей 00 копеек');
    expect(moneyToWords(16080)).toBe('Шестнадцать тысяч восемьдесят рублей 00 копеек');
    expect(moneyToWords(1.01)).toBe('Один рубль 01 копейка');
    expect(moneyToWords(2.02)).toBe('Два рубля 02 копейки');
    expect(moneyToWords(0)).toBe('Ноль рублей 00 копеек');
    expect(moneyToWords(1001)).toBe('Одна тысяча один рубль 00 копеек');
  });
});
