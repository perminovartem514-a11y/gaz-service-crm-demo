import type { MarkupRule } from '../types';

export interface MarkupIssue {
  kind: 'invalid' | 'overlap' | 'gap';
  ids: string[];
  message: string;
}

export const formatPriceNumber = (value: number): string =>
  Number.isFinite(value)
    ? value.toLocaleString('ru-RU', { maximumFractionDigits: 6 })
    : '—';

export function formatDecimalInput(raw: string): string {
  const s = raw.replace(/[\s\u00a0\u202f]/g, '').replace(/\./g, ',');
  const negative = s.startsWith('-');
  const body = negative ? s.slice(1) : s;
  const [integer = '', ...fraction] = body.split(',');
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');
  return (negative ? '-' : '') + grouped + (body.includes(',') ? ',' + fraction.join('') : '');
}

export function parseDecimalInput(raw: string): number | null {
  const s = raw.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.');
  if (s === '' || s === '-' || s === '.' || s === '-.') return Number.NaN;
  if (!/^-?(\d+\.?\d*|\.\d*)$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const cents = (n: number) => Math.round(n * 100);
const rub = (n: number) => formatPriceNumber(cents(n) / 100) + ' ₽';

/** Inclusive boundaries: neighbouring ranges normally differ by one kopeck. */
export function validateMarkupRules(rules: MarkupRule[]): MarkupIssue[] {
  const issues: MarkupIssue[] = [];
  const valid: { rule: MarkupRule; number: number }[] = [];
  rules.forEach((rule, i) => {
    const name = 'Диапазон ' + (i + 1);
    if (![rule.priceFrom, rule.priceTo, rule.markupPct].every(Number.isFinite)) {
      issues.push({ kind: 'invalid', ids: [rule.id], message: name + ': заполните все числовые поля.' });
    } else if (rule.priceFrom < 0 || rule.priceTo < 0) {
      issues.push({ kind: 'invalid', ids: [rule.id], message: name + ': закупочная цена не может быть меньше нуля.' });
    } else if (rule.priceFrom > rule.priceTo) {
      issues.push({
        kind: 'invalid',
        ids: [rule.id],
        message: name + ': начало (' + rub(rule.priceFrom) + ') больше конца (' + rub(rule.priceTo) + '). Исправьте границы.',
      });
    } else {
      valid.push({ rule, number: i + 1 });
    }
  });

  valid.sort((a, b) => a.rule.priceFrom - b.rule.priceFrom || a.rule.priceTo - b.rule.priceTo);
  const first = valid[0];
  if (first && cents(first.rule.priceFrom) > 1) {
    issues.push({
      kind: 'gap',
      ids: [first.rule.id],
      message: 'Разрыв от 0 ₽ до ' + rub((cents(first.rule.priceFrom) - 1) / 100) + '. Начните первый диапазон с 0 ₽. Иначе для этих цен действует наценка 35%.',
    });
  }
  let previous = first;
  for (let i = 1; i < valid.length; i++) {
    const current = valid[i]!;
    if (!previous) { previous = current; continue; }
    const end = cents(previous.rule.priceTo);
    const start = cents(current.rule.priceFrom);
    if (start <= end) {
      const overlapEnd = Math.min(end, cents(current.rule.priceTo));
      issues.push({
        kind: 'overlap',
        ids: [previous.rule.id, current.rule.id],
        message: 'Диапазоны ' + previous.number + ' и ' + current.number + ' пересекаются: '
          + (start === overlapEnd ? rub(start / 100) : rub(start / 100) + ' — ' + rub(overlapEnd / 100))
          + '. Начните диапазон ' + current.number + ' с ' + rub((end + 1) / 100) + ' или измените предыдущую границу.',
      });
    } else if (start > end + 1) {
      issues.push({
        kind: 'gap',
        ids: [previous.rule.id, current.rule.id],
        message: 'Разрыв между диапазонами ' + previous.number + ' и ' + current.number + ': '
          + (start === end + 2 ? rub((end + 1) / 100) : rub((end + 1) / 100) + ' — ' + rub((start - 1) / 100))
          + '. Начните диапазон ' + current.number + ' с ' + rub((end + 1) / 100) + '. Иначе для этих цен действует наценка 35%.',
      });
    }
    if (current.rule.priceTo > previous.rule.priceTo) previous = current;
  }
  return issues;
}
