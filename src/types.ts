export type StatusId =
  | 'booked'
  | 'in_progress'
  | 'parts_pending'
  | 'engine_prelim'
  | 'ready'
  | 'warranty';

export type NavTab =
  | 'calendar'
  | 'orders'
  | 'warehouse'
  | 'services'
  | 'clients'
  | 'staff'
  | 'reports';

export type CalendarView = 'day' | 'week' | 'month';

export interface StatusMeta {
  id: StatusId;
  label: string;
  shortLabel: string;
  color: string;
  hoverColor: string;
}

export interface Booking {
  id: string;
  orderNumber: string;
  postId: 1 | 2 | 3;
  date: string; // YYYY-MM-DD
  startMin: number; // minutes from 00:00, e.g. 540 = 09:00
  endMin: number;   // minutes from 00:00, e.g. 660 = 11:00
  vehicle: string;
  plate: string;
  client: string;
  phone: string;
  work: string;
  status: StatusId;
  master: string;
  notes?: string;
}

export const POSTS: { id: 1 | 2 | 3; name: string; master: string }[] = [
  { id: 1, name: 'Пост №1', master: 'Алексей Морозов' },
  { id: 2, name: 'Пост №2', master: 'Дмитрий Кузнецов' },
  { id: 3, name: 'Пост №3', master: 'Сергей Волков' },
];

export const STATUSES: StatusMeta[] = [
  {
    id: 'booked',
    label: 'Записан',
    shortLabel: 'Записан',
    color: '#1d56d8',
    hoverColor: '#1746b3',
  },
  {
    id: 'in_progress',
    label: 'В работе',
    shortLabel: 'В работе',
    color: '#178038',
    hoverColor: '#12682d',
  },
  {
    id: 'parts_pending',
    label: 'В работе (запчасти в заявке)',
    shortLabel: 'Запчасти',
    color: '#0e746b',
    hoverColor: '#0b5c55',
  },
  {
    id: 'engine_prelim',
    label: 'В моторке предварительный',
    shortLabel: 'Моторка',
    color: '#bf440c',
    hoverColor: '#9e3809',
  },
  {
    id: 'ready',
    label: 'Готов к выдаче',
    shortLabel: 'К выдаче',
    color: '#0c7c59',
    hoverColor: '#096347',
  },
  {
    id: 'warranty',
    label: 'Гарантия',
    shortLabel: 'Гарантия',
    color: '#b51d1d',
    hoverColor: '#941717',
  },
];

export const STATUS_MAP: Record<StatusId, StatusMeta> = STATUSES.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<StatusId, StatusMeta>
);

export const START_HOUR = 8;
export const END_HOUR = 24; // columns 8..23 (16 hours)

export function formatDateISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseDateISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(iso: string, delta: number): string {
  const d = parseDateISO(iso);
  d.setDate(d.getDate() + delta);
  return formatDateISO(d);
}

export function formatMin(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseTimeToMin(val: string): number {
  const [h, m] = val.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

const MONTHS_GEN = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
];

const MONTHS_NOM = [
  'январь', 'февраль', 'март', 'апрель', 'май', 'июнь',
  'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь',
];

export function formatDayTitle(iso: string): string {
  const d = parseDateISO(iso);
  return `${d.getDate()} ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()} г.`;
}

export function formatMonthTitle(iso: string): string {
  const d = parseDateISO(iso);
  return `${MONTHS_NOM[d.getMonth()]} ${d.getFullYear()}`;
}

export function getWeekStart(iso: string): string {
  const d = parseDateISO(iso);
  const dow = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - dow);
  return formatDateISO(d);
}

export function formatWeekTitle(iso: string): string {
  const startIso = getWeekStart(iso);
  const endIso = addDays(startIso, 6);
  const s = parseDateISO(startIso);
  const e = parseDateISO(endIso);
  if (s.getMonth() === e.getMonth()) {
    return `${s.getDate()}–${e.getDate()} ${MONTHS_GEN[e.getMonth()]} ${e.getFullYear()} г.`;
  }
  return `${s.getDate()} ${MONTHS_GEN[s.getMonth()]} – ${e.getDate()} ${MONTHS_GEN[e.getMonth()]} ${e.getFullYear()} г.`;
}
