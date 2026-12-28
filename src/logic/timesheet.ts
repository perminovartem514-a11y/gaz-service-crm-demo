import type { TimesheetCode, TimesheetRecord } from '../types';

export const TS_CYCLE: TimesheetCode[] = ['8', '12', 'В', 'Б', 'О', 'П', 'К', ''];

export const TS_LABELS: Record<TimesheetCode, string> = {
  '8': 'Отработано 8 часов',
  '12': 'Отработано 12 часов',
  'В': 'Выходной',
  'Б': 'Больничный',
  'О': 'Отпуск',
  'П': 'Прогул',
  'К': 'Командировка',
  '': 'Не отмечено',
};

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

export function formatTimesheetDay(month: string, day: number): string {
  const m = Number(month.split('-')[1]);
  return day + ' ' + (MONTHS[m - 1] ?? '');
}

export function nextTimesheetCode(code: TimesheetCode): TimesheetCode {
  return TS_CYCLE[(TS_CYCLE.indexOf(code) + 1) % TS_CYCLE.length] ?? '';
}

export function timesheetClass(code: TimesheetCode): string {
  return 'ts-code-' + (code || 'empty');
}

export interface TimesheetSummary {
  workedDays: number;
  workedHours: number;
  daysOff: number;
  sick: number;
  vacation: number;
  absent: number;
  trips: number;
}

export function summarizeTimesheet(
  timesheets: TimesheetRecord[],
  staffId: string,
  dateFrom = '',
  dateTo = ''
): TimesheetSummary {
  const sum: TimesheetSummary = { workedDays: 0, workedHours: 0, daysOff: 0, sick: 0, vacation: 0, absent: 0, trips: 0 };
  for (const rec of timesheets) {
    if (rec.staffId !== staffId) continue;
    for (const [day, code] of Object.entries(rec.days)) {
      const date = rec.month + '-' + String(day).padStart(2, '0');
      if ((dateFrom && date < dateFrom) || (dateTo && date > dateTo)) continue;
      switch (code) {
        case '8': sum.workedDays++; sum.workedHours += 8; break;
        case '12': sum.workedDays++; sum.workedHours += 12; break;
        case 'В': sum.daysOff++; break;
        case 'Б': sum.sick++; break;
        case 'О': sum.vacation++; break;
        case 'П': sum.absent++; break;
        case 'К': sum.trips++; break;
      }
    }
  }
  return sum;
}
