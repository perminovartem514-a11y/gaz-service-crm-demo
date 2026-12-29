import { describe, expect, it } from 'vitest';
import {
  buildTimeSlots,
  clampEndTime,
  clampEndToStart,
  maskDate,
  maskTime,
  normalizeTime,
  rangePreset,
  ruToIso,
  syncEndAfterStartChange,
  syncEndTimeAfterStartChange,
} from '../dateTimeInput';

describe('date mask and validation', () => {
  it('inserts dots automatically', () => {
    expect(maskDate('2')).toBe('2');
    expect(maskDate('29')).toBe('29');
    expect(maskDate('291')).toBe('29.1');
    expect(maskDate('2912')).toBe('29.12');
    expect(maskDate('29122026')).toBe('29.12.2026');
    expect(maskDate('29.12.2026')).toBe('29.12.2026');
    expect(maskDate('2912202699')).toBe('29.12.2026');
  });

  it('accepts real dates and rejects impossible ones', () => {
    expect(ruToIso('29.12.2026')).toBe('2026-12-29');
    expect(ruToIso('1.2.2026')).toBe('2026-02-01');
    expect(ruToIso('')).toBe('');
    expect(ruToIso('31.02.2026')).toBeNull();
    expect(ruToIso('29.13.2026')).toBeNull();
    expect(ruToIso('00.12.2026')).toBeNull();
    expect(ruToIso('29.12')).toBeNull();
    expect(ruToIso('29.02.2024')).toBe('2024-02-29');
    expect(ruToIso('29.02.2025')).toBeNull();
  });
});

describe('time mask and validation', () => {
  it('inserts colon automatically', () => {
    expect(maskTime('1')).toBe('1');
    expect(maskTime('14')).toBe('14');
    expect(maskTime('143')).toBe('14:3');
    expect(maskTime('1430')).toBe('14:30');
    expect(maskTime('14:30')).toBe('14:30');
  });

  it('normalizes and validates', () => {
    expect(normalizeTime('9')).toBe('09:00');
    expect(normalizeTime('930')).toBe('09:30');
    expect(normalizeTime('1430')).toBe('14:30');
    expect(normalizeTime('')).toBe('');
    expect(normalizeTime('24:00')).toBeNull();
    expect(normalizeTime('12:60')).toBeNull();
    expect(normalizeTime('abc')).toBeNull();
  });
});

describe('time slots', () => {
  const hours = { weekdayStart: '08:00', weekdayEnd: '10:00', weekendStart: '09:00', weekendEnd: '10:00' };
  it('uses the grid step within working hours', () => {
    expect(buildTimeSlots(30, hours, '2026-12-29')).toEqual(['08:00', '08:30', '09:00', '09:30', '10:00']);
    expect(buildTimeSlots(60, hours, '2026-12-29')).toEqual(['08:00', '09:00', '10:00']);
    expect(buildTimeSlots(30, hours, '2026-12-27')).toEqual(['09:00', '09:30', '10:00']);
  });
});

describe('start/end linking', () => {
  it('fills empty end with start plus one hour', () => {
    expect(syncEndAfterStartChange('2026-12-29T10:00', '')).toBe('2026-12-29T11:00');
  });
  it('moves end when it is earlier than start', () => {
    expect(syncEndAfterStartChange('2026-12-29T15:00', '2026-12-29T12:00')).toBe('2026-12-29T16:00');
  });
  it('keeps a valid later end', () => {
    expect(syncEndAfterStartChange('2026-12-29T10:00', '2026-12-29T13:30')).toBe('2026-12-29T13:30');
  });
  it('crosses midnight', () => {
    expect(syncEndAfterStartChange('2026-12-29T23:30', '')).toBe('2026-12-30T00:30');
  });
  it('puts start date into an end that has only time', () => {
    expect(syncEndAfterStartChange('2026-12-29T10:00', '12:00')).toBe('2026-12-29T12:00');
  });
  it('respects disabled auto fill but still fills missing end date', () => {
    expect(syncEndAfterStartChange('2026-12-29T10:00', '', 60, false)).toBe('');
    expect(syncEndAfterStartChange('2026-12-29T10:00', '12:00', 60, false)).toBe('2026-12-29T12:00');
  });
  it('does not allow end earlier than start', () => {
    expect(clampEndToStart('2026-12-29T10:00', '2026-12-29T09:00')).toBe('2026-12-29T10:00');
    expect(clampEndToStart('2026-12-29T10:00', '11:15')).toBe('2026-12-29T11:15');
    expect(clampEndToStart('2026-12-29T10:00', '2026-12-29T10:00')).toBe('2026-12-29T10:00');
  });
  it('links booking times', () => {
    expect(syncEndTimeAfterStartChange('10:00', '')).toBe('11:00');
    expect(syncEndTimeAfterStartChange('10:00', '09:30')).toBe('11:00');
    expect(syncEndTimeAfterStartChange('10:00', '12:00')).toBe('12:00');
    expect(syncEndTimeAfterStartChange('23:30', '')).toBe('23:59');
    expect(clampEndTime('10:00', '09:00')).toBe('10:00');
  });
});

describe('range presets', () => {
  const now = new Date(2026, 11, 29); // Tuesday
  it('today, week (Mon-Sun), month', () => {
    expect(rangePreset('today', now)).toEqual({ from: '2026-12-29', to: '2026-12-29' });
    expect(rangePreset('week', now)).toEqual({ from: '2026-12-28', to: '2027-01-03' });
    expect(rangePreset('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
  });
});
