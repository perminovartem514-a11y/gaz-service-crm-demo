import { describe, expect, it } from 'vitest';
import { buildDefaultSettings } from '../../types';
import { formatDecimalInput, parseDecimalInput, validateMarkupRules } from '../markupRanges';

const rule = (id: string, priceFrom: number, priceTo: number) => ({ id, priceFrom, priceTo, markupPct: 20 });

describe('markup range editing', () => {
  it('accepts default ranges separated by one kopeck, regardless of order', () => {
    const defaults = buildDefaultSettings().markupRules ?? [];
    expect(validateMarkupRules(defaults)).toEqual([]);
    expect(validateMarkupRules([...defaults].reverse())).toEqual([]);
  });
  it('detects shared boundaries and nested overlaps', () => {
    expect(validateMarkupRules([rule('a', 0, 500), rule('b', 500, 1000)]).map(x => x.kind)).toEqual(['overlap']);
    const nested = validateMarkupRules([rule('a', 0, 1000), rule('b', 100, 200), rule('c', 300, 400)]);
    expect(nested).toHaveLength(2);
    expect(nested.every(x => x.kind === 'overlap' && x.ids.includes('a'))).toBe(true);
  });
  it('detects gaps at the beginning and between ranges', () => {
    const issues = validateMarkupRules([rule('a', 10, 500), rule('b', 600, 1000)]);
    expect(issues.map(x => x.kind)).toEqual(['gap', 'gap']);
    expect(issues[1]?.message).toContain('500,01');
  });
  it('detects empty, reversed and negative ranges', () => {
    expect(validateMarkupRules([rule('a', 100, 50)])[0]?.kind).toBe('invalid');
    expect(validateMarkupRules([rule('a', -1, 50)])[0]?.kind).toBe('invalid');
    expect(validateMarkupRules([rule('a', NaN, 50)])[0]?.kind).toBe('invalid');
  });
  it('formats thousands and parses Russian decimals', () => {
    const formatted = formatDecimalInput('10000.01');
    expect(formatted.replace(/\s/g, ' ')).toBe('10 000,01');
    expect(parseDecimalInput(formatted)).toBe(10000.01);
    expect(parseDecimalInput('abc')).toBeNull();
    expect(parseDecimalInput('')).toBeNaN();
  });
});
