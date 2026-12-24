export type StatusId =
  | 'booked'
  | 'in_progress'
  | 'parts_pending'
  | 'engine_prelim'
  | 'ready'
  | 'closed'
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

export type TaxSystem = 'УСН' | 'АУСН' | 'ОСНО' | 'ПСН';
export type UnitType = 'шт' | 'л' | 'компл' | 'м' | 'кг';
export type ItemType = 'product' | 'consumable';
export type ComplexityLevel = '' | 'Низкая' | 'Средняя' | 'Высокая';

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
  workOrderId?: string;
  postId: 1 | 2 | 3;
  date: string; // YYYY-MM-DD
  startMin: number;
  endMin: number;
  vehicle: string;
  plate: string;
  client: string;
  phone: string;
  work: string;
  status: StatusId;
  master: string;
  notes?: string;
}

export interface WarehouseItem {
  id: string;
  name: string;
  oem: string;
  category: string;
  manufacturer: string;
  warehouse: string;
  unit: UnitType;
  type: ItemType;
  barcode: string;
  taxSystem: TaxSystem;
  minStock: number;
  stockQty: number;
  purchasePrice: number;
  salePrice: number;
  quickAccess: boolean;
  marked: boolean;
}

export interface LinkedItemRef {
  itemId: string;
  qty: number;
}

export interface ServiceItem {
  id: string;
  name: string;
  category: string;
  taxSystem: TaxSystem;
  quickAccess: boolean;
  price: number;
  normHours: number;
  salaryType: 'percent' | 'fixed';
  salaryValue: number;
  description: string;
  consumables: LinkedItemRef[];
  linkedProducts: LinkedItemRef[];
  linkedServiceIds: string[];
}

export interface VehicleRecord {
  id: string;
  model: string;
  plate: string;
  vin: string;
  mileage: number;
}

export interface ClientRecord {
  id: string;
  name: string;
  phone: string;
  notes?: string;
  vehicles: VehicleRecord[];
}

export interface StaffMember {
  id: string;
  name: string;
  role: string;
  postId?: 1 | 2 | 3;
  phone: string;
  defaultSalaryPercent: number;
}

export interface WorkOrderServiceLine {
  id: string;
  serviceId?: string;
  name: string;
  executorId: string;
  executorName: string;
  qty: number;
  price: number;
  discountPct: number;
  salaryType: 'percent' | 'fixed';
  salaryValue: number;
}

export interface WorkOrderProductLine {
  id: string;
  itemId: string;
  name: string;
  oem: string;
  warehouse: string;
  unit: UnitType;
  qty: number;
  price: number;
  purchasePrice: number;
  discountPct: number;
  source: 'manual' | 'service' | 'consumable';
  sourceLabel?: string;
}

export interface WorkOrderRecommendation {
  id: string;
  text: string;
  remindClient: boolean;
  done: boolean;
}

export interface WorkOrderTask {
  id: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
  done: boolean;
}

export interface WorkOrder {
  id: string;
  number: string;
  bookingId?: string;
  status: StatusId;
  startDateTime: string; // YYYY-MM-DDTHH:mm
  endDateTime: string;   // YYYY-MM-DDTHH:mm
  complexity: ComplexityLevel;
  postId: 1 | 2 | 3;
  clientId?: string;
  clientName: string;
  clientPhone: string;
  vehicleId?: string;
  vehicleModel: string;
  vehiclePlate: string;
  vehicleVin: string;
  mileage: number;
  serviceDiscountPct: number;
  productDiscountPct: number;
  paidAmount: number;
  services: WorkOrderServiceLine[];
  products: WorkOrderProductLine[];
  recommendations: WorkOrderRecommendation[];
  tasks: WorkOrderTask[];
  comment: string;
  /** Idempotent map of itemId -> qty currently deducted from warehouse.stockQty */
  deductedItems: Record<string, number>;
}

export interface StockReceipt {
  id: string;
  date: string;
  itemId: string;
  itemName: string;
  qty: number;
  purchasePrice: number;
  supplier: string;
  comment: string;
}

export interface StockAdjustment {
  id: string;
  date: string;
  itemId: string;
  itemName: string;
  prevQty: number;
  newQty: number;
  delta: number;
  reason: string;
}

export interface SupplierOrder {
  id: string;
  date: string;
  itemId: string;
  itemName: string;
  oem: string;
  unit: UnitType;
  qty: number;
  purchasePrice: number;
  supplier: string;
  status: 'ordered' | 'received';
}

export interface CrmState {
  schemaVersion: 2;
  bookings: Booking[];
  workOrders: WorkOrder[];
  warehouse: WarehouseItem[];
  services: ServiceItem[];
  clients: ClientRecord[];
  staff: StaffMember[];
  receipts: StockReceipt[];
  adjustments: StockAdjustment[];
  supplierOrders: SupplierOrder[];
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
    shortLabel: 'Запчасти в заявке',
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
    id: 'closed',
    label: 'Закрыт',
    shortLabel: 'Закрыт',
    color: '#4b5563',
    hoverColor: '#374151',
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

export const TAX_SYSTEMS: TaxSystem[] = ['УСН', 'АУСН', 'ОСНО', 'ПСН'];
export const UNIT_TYPES: UnitType[] = ['шт', 'л', 'компл', 'м', 'кг'];

export const START_HOUR = 8;
export const END_HOUR = 24;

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
  const day = d.getDay();
  const diff = (day + 6) % 7;
  d.setDate(d.getDate() - diff);
  return formatDateISO(d);
}

export function formatWeekTitle(iso: string): string {
  const start = parseDateISO(getWeekStart(iso));
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.getDate()} ${MONTHS_GEN[end.getMonth()]} ${end.getFullYear()} г.`;
  }
  return `${start.getDate()} ${MONTHS_GEN[start.getMonth()]} – ${end.getDate()} ${MONTHS_GEN[end.getMonth()]} ${end.getFullYear()} г.`;
}

export function formatMoney(n: number): string {
  const safe = Number.isFinite(n) ? n : 0;
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe) + ' ₽';
}

export function formatQty(n: number): string {
  const safe = Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0;
  return String(safe);
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}
