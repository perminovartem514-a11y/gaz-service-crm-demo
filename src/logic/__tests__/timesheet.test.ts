import type { TimesheetRecord } from '../../types';
import { describe, expect, it } from 'vitest';
import { TS_CYCLE, TS_LABELS, formatTimesheetDay, nextTimesheetCode, summarizeTimesheet } from '../timesheet';

describe('timesheet', () => {
  it('labels every code and cycles through them', () => {
    expect(TS_LABELS['П']).toBe('Прогул');
    expect(TS_LABELS['К']).toBe('Командировка');
    expect(TS_CYCLE.every((c) => Boolean(TS_LABELS[c]))).toBe(true);
    expect(nextTimesheetCode('П')).toBe('К');
    expect(nextTimesheetCode('')).toBe('8');
    expect(formatTimesheetDay('2026-12', 12)).toBe('12 декабря');
  });

  it('counts all months and respects the report period', () => {
    const data: TimesheetRecord[] = [
      { staffId: 'a', month: '2026-11', days: { 1: '8', 2: '12', 3: 'В', 4: 'Б' } },
      { staffId: 'a', month: '2026-12', days: { 1: 'О', 2: 'П', 3: 'К', 4: '' } },
      { staffId: 'b', month: '2026-12', days: { 1: 'П' } },
    ];
    expect(summarizeTimesheet(data, 'a')).toEqual({
      workedDays: 2, workedHours: 20, daysOff: 1, sick: 1, vacation: 1, absent: 1, trips: 1,
    });
    expect(summarizeTimesheet(data, 'a', '2026-12-02', '2026-12-02')).toEqual({
      workedDays: 0, workedHours: 0, daysOff: 0, sick: 0, vacation: 0, absent: 1, trips: 0,
    });
  });
});
