/** Pure helpers for Russian date/time inputs: masks, validation, slots, start/end linking. */

const pad = (n: number) => String(n).padStart(2, '0');

export function isoToRu(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return '';
  return m[3] + '.' + m[2] + '.' + m[1];
}

export function toIsoDate(d: Date): string {
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

export function parseIsoDate(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return null;
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

export function todayIso(now: Date = new Date()): string {
  return toIsoDate(now);
}

export function addDaysIso(iso: string, days: number): string {
  const d = parseIsoDate(iso) ?? new Date();
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Digits -> dd.mm.yyyy, dots are inserted automatically. */
export function maskDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return digits.slice(0, 2) + '.' + digits.slice(2);
  return digits.slice(0, 2) + '.' + digits.slice(2, 4) + '.' + digits.slice(4);
}

/** '' for empty, ISO for a real calendar date, null for invalid. Accepts 1-digit day/month and 2-digit year. */
export function ruToIso(text: string): string | null {
  const t = text.trim();
  if (!t) return '';
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{2}|\d{4})$/.exec(t);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  let y = Number(m[3]);
  if (m[3]!.length === 2) y += 2000;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return String(y).padStart(4, '0') + '-' + pad(mo) + '-' + pad(d);
}

/** Digits -> hh:mm. */
export function maskTime(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return digits.slice(0, 2) + ':' + digits.slice(2);
}

/** Normalizes typed time: '9' -> 09:00, '930' -> 09:30, '1430' -> 14:30. '' stays ''. null if invalid. */
export function normalizeTime(raw: string): string | null {
  const t = raw.trim();
  if (!t) return '';
  const digits = t.replace(/\D/g, '');
  if (!digits || digits.length > 4 || /[^\d:.\s]/.test(t)) return null;
  let h: number;
  let m: number;
  if (digits.length <= 2) {
    h = Number(digits);
    m = 0;
  } else if (digits.length === 3) {
    h = Number(digits.slice(0, 1));
    m = Number(digits.slice(1));
  } else {
    h = Number(digits.slice(0, 2));
    m = Number(digits.slice(2));
  }
  if (h > 23 || m > 59) return null;
  return pad(h) + ':' + pad(m);
}

export function timeToMinutes(t: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || '');
  if (!m) return null;
  const h = Number(m[1]);
  const mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}

export function minutesToTime(min: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(min)));
  return pad(Math.floor(clamped / 60)) + ':' + pad(clamped % 60);
}

export interface WorkHours {
  weekdayStart: string;
  weekdayEnd: string;
  weekendStart: string;
  weekendEnd: string;
}

export function isWeekendIso(iso: string): boolean {
  const d = parseIsoDate(iso);
  if (!d) return false;
  const day = d.getDay();
  return day === 0 || day === 6;
}

/** Slots from opening to closing inclusive, stepped by the calendar grid step. */
export function buildTimeSlots(step: number, hours: WorkHours | undefined, dateIso?: string): string[] {
  const safeStep = [10, 15, 30, 60].includes(step) ? step : 30;
  const weekend = dateIso ? isWeekendIso(dateIso) : false;
  const startRaw = hours ? (weekend ? hours.weekendStart : hours.weekdayStart) : '08:00';
  const endRaw = hours ? (weekend ? hours.weekendEnd : hours.weekdayEnd) : '21:00';
  const start = timeToMinutes(startRaw) ?? 8 * 60;
  const end = timeToMinutes(endRaw) ?? 21 * 60;
  const out: string[] = [];
  if (end <= start) {
    for (let m = 0; m < 24 * 60; m += safeStep) out.push(minutesToTime(m));
    return out;
  }
  for (let m = start; m <= end; m += safeStep) out.push(minutesToTime(m));
  return out;
}

/** Nearest slot index for highlighting when the value is between slots. */
export function nearestSlotIndex(slots: string[], value: string): number {
  const v = timeToMinutes(value);
  if (v === null || slots.length === 0) return -1;
  let best = 0;
  let bestDiff = Infinity;
  slots.forEach((s, i) => {
    const diff = Math.abs((timeToMinutes(s) ?? 0) - v);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  });
  return best;
}

export function splitDateTime(value: string): { date: string; time: string } {
  const [d, t] = (value || '').split('T');
  return { date: /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? d! : '', time: (t || '').slice(0, 5) };
}

export function joinDateTime(date: string, time: string): string {
  if (!date) return '';
  return date + 'T' + (/^\d{2}:\d{2}$/.test(time) ? time : '00:00');
}

export function addMinutesDateTime(value: string, minutes: number): string {
  const { date, time } = splitDateTime(value);
  if (!date) return '';
  const d = parseIsoDate(date)!;
  const mins = timeToMinutes(time) ?? 0;
  d.setMinutes(mins + minutes);
  return toIsoDate(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

/**
 * Start changed: if end is empty, has no date, or is earlier than start,
 * end becomes start + default duration. An end without a date gets the start date.
 */
export function syncEndAfterStartChange(start: string, end: string, durationMinutes = 60, autoFill = true): string {
  if (!start) return end;
  const s = splitDateTime(start);
  if (!s.date) return end;
  const e = splitDateTime(end);
  let nextEnd = end;
  if (!e.date && e.time) nextEnd = joinDateTime(s.date, e.time);
  else if (!e.date && end && /^\d{2}:\d{2}$/.test(end)) nextEnd = joinDateTime(s.date, end);
  if (!autoFill) return nextEnd;
  const ne = splitDateTime(nextEnd);
  if (!ne.date || nextEnd < start) return addMinutesDateTime(start, durationMinutes);
  return nextEnd;
}

/** End edited manually: never earlier than start; missing date comes from start. */
export function clampEndToStart(start: string, end: string): string {
  if (!end) return end;
  const s = splitDateTime(start);
  const e = splitDateTime(end);
  let next = end;
  if (!e.date && s.date) {
    const time = e.time || (/^\d{2}:\d{2}$/.test(end) ? end : '');
    if (time) next = joinDateTime(s.date, time);
  }
  if (start && next && splitDateTime(next).date && next < start) return start;
  return next;
}

/** Time-only pair (booking): end earlier than start moves to start + duration, capped at 23:59. */
export function syncEndTimeAfterStartChange(start: string, end: string, durationMinutes = 60): string {
  const s = timeToMinutes(start);
  if (s === null) return end;
  const e = timeToMinutes(end);
  if (e === null || e < s) return minutesToTime(s + durationMinutes);
  return end;
}

export function clampEndTime(start: string, end: string): string {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  if (s === null || e === null) return end;
  return e < s ? start : end;
}

export type RangePreset = 'today' | 'week' | 'month';

export function rangePreset(preset: RangePreset, now: Date = new Date()): { from: string; to: string } {
  const today = toIsoDate(now);
  if (preset === 'today') return { from: today, to: today };
  if (preset === 'week') {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const shift = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - shift);
    const from = toIsoDate(d);
    d.setDate(d.getDate() + 6);
    return { from, to: toIsoDate(d) };
  }
  const from = toIsoDate(new Date(now.getFullYear(), now.getMonth(), 1));
  const to = toIsoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  return { from, to };
}

/** Calendar grid: 6 weeks starting Monday. */
export function monthGrid(year: number, month: number): { iso: string; day: number; inMonth: boolean }[] {
  const first = new Date(year, month, 1);
  const shift = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - shift);
  const cells: { iso: string; day: number; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    cells.push({ iso: toIsoDate(d), day: d.getDate(), inMonth: d.getMonth() === month });
  }
  return cells;
}
