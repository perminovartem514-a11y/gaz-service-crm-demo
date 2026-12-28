export type StatusId = string;

export type NavTab =
  | 'calendar'
  | 'orders'
  | 'sales'
  | 'warehouse'
  | 'services'
  | 'clients'
  | 'staff'
  | 'tasks'
  | 'reports';

export type CalendarView = 'day' | 'week' | 'month';

export type TaxSystem = 'УСН' | 'АУСН' | 'ОСНО' | 'ПСН';
export type UnitType = 'шт' | 'л' | 'компл' | 'м' | 'кг';
export type ItemType = 'product' | 'consumable';
export type ComplexityLevel = string;
export type DiscountType = 'pct' | 'rub';
export type PaymentMethod = 'cash' | 'card' | 'cashless';

export interface StatusMeta {
  id: StatusId;
  label: string;
  shortLabel: string;
  color: string;
  hoverColor: string;
  softBg: string;
  textColor: string;
  deductsStock?: boolean;
}

export interface PostItem {
  id: number;
  name: string;
  master: string;
}

export interface DiscountCardItem {
  id: string;
  name: string;
  discountPct: number;
}

export interface RequiredFieldsSettings {
  clientName: boolean;
  clientPhone: boolean;
  vehicleModel: boolean;
  vehiclePlate: boolean;
  postId: boolean;
  mileage: boolean;
  appealReason: boolean;
}

export interface CrmSettings {
  companyName: string;
  companyInn: string;
  companyAddress: string;
  companyPhone: string;
  posts: PostItem[];
  statuses: StatusMeta[];
  adSources: string[];
  complexities: string[];
  discountCards: DiscountCardItem[];
  requiredFields: RequiredFieldsSettings;
}

export interface Booking {
  id: string;
  orderNumber: string;
  workOrderId?: string;
  postId: number;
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
  deleted?: boolean;
}

export interface LinkedItemRef {
  itemId: string;
  qty: number;
}

export interface ServiceItem {
  id: string;
  name: string;
  code?: string;
  complexity?: string;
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
  year?: string;
  body?: string;
}

export type CounterpartyKind = 'person' | 'company';

export interface ClientContract {
  id: string;
  name: string;
  number?: string;
  date?: string;
}

export interface ClientAppeal {
  id: string;
  date: string; // YYYY-MM-DDTHH:mm
  type: 'Звонок' | 'Заявка с сайта' | 'Мессенджер' | 'Визит';
  direction: 'Входящее' | 'Исходящее';
  comment: string;
  responsible?: string;
}

export interface ClientRecord {
  id: string;
  name: string;
  category?: string;
  phone: string;
  extraPhones?: string[];
  notes?: string;
  vehicles: VehicleRecord[];
  /** Физлицо / Юрлицо. Если не задано — определяется по названию. */
  kind?: CounterpartyKind;
  birthDate?: string;
  address?: string;
  legalAddress?: string;
  actualAddress?: string;
  inn?: string;
  ogrn?: string;
  kpp?: string;
  bank?: string;
  bik?: string;
  checkingAccount?: string;
  corrAccount?: string;
  contactPerson?: string;
  email?: string;
  discountCardId?: string;
  contracts?: ClientContract[];
  appeals?: ClientAppeal[];
}

export type StaffSalaryScheme = 'percent' | 'fixed' | 'hourly' | 'base' | 'timesheet' | 'extra';

export interface StaffPassport {
  seriesNumber: string;
  issuedBy: string;
  issueDate: string;
  issuePlace: string;
}

export interface StaffMember {
  id: string;
  name: string;
  role: string;
  postId?: number;
  phone: string;
  extraPhones?: string[];
  hiredAt?: string;
  birthDate?: string;
  address?: string;
  email?: string;
  contactPerson?: string;
  comment?: string;
  systemAccess?: 'allowed' | 'denied';
  accessRole?: string;
  deleted?: boolean;
  passport?: StaffPassport;
  salaryScheme?: StaffSalaryScheme;
  defaultSalaryPercent: number;
  fixedSalary?: number;
  hourlyRate?: number;
  baseSalary?: number;
}

export interface SalaryAccrual {
  id: string;
  date: string; // YYYY-MM-DDTHH:mm
  staffId: string;
  staffName: string;
  amount: number;
  comment: string;
  workOrderNumber?: string;
}

export interface SalaryPayout {
  id: string;
  number: string;
  createdAt: string;
  docDate: string;
  type: 'Выплата' | 'Аванс' | 'Премия';
  staffId: string;
  staffName: string;
  article: string;
  amount: number;
  comment: string;
}

export type TimesheetCode = '8' | '12' | 'В' | 'Б' | 'О' | 'П' | 'К' | '';

export interface TimesheetRecord {
  staffId: string;
  month: string; // YYYY-MM
  days: Record<number, TimesheetCode>;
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
  comment?: string;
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
  stockGroup?: 'warehouse' | 'order' | 'client';
}

export interface WorkOrderRecommendation {
  id: string;
  text: string;
  remindClient: boolean;
  done: boolean;
  side?: '' | 'left' | 'right';
  recType?: 'product' | 'service';
  urgency?: 'Низкая' | 'Средняя' | 'Срочно';
  price?: number;
}

export interface WorkOrderTask {
  id: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
  done: boolean;
  createdAt?: string;
  status?: 'Новая' | 'В работе' | 'Выполнена';
  qty?: number;
  price?: number;
}

export interface WorkOrderPayment {
  id: string;
  date: string;
  amount: number;
  method: PaymentMethod;
  comment?: string;
}

export interface WorkOrder {
  id: string;
  number: string;
  bookingId?: string;
  status: StatusId;
  createdAt?: string; // YYYY-MM-DDTHH:mm
  startDateTime: string; // YYYY-MM-DDTHH:mm
  endDateTime: string;   // YYYY-MM-DDTHH:mm
  complexity: ComplexityLevel;
  postId: number;
  responsibleIds?: string[];
  clientId?: string;
  clientName: string;
  clientPhone: string;
  discountCard?: string;
  adSource?: string;
  vehicleId?: string;
  vehicleModel: string;
  vehicleYear?: string;
  vehiclePlate: string;
  vehicleVin: string;
  vehicleBody?: string;
  mileage: number;
  serviceDiscountPct: number;
  serviceDiscountType?: DiscountType;
  serviceDiscountValue?: number;
  productDiscountPct: number;
  productDiscountType?: DiscountType;
  productDiscountValue?: number;
  paidAmount: number;
  payments?: WorkOrderPayment[];
  services: WorkOrderServiceLine[];
  products: WorkOrderProductLine[];
  recommendations: WorkOrderRecommendation[];
  tasks: WorkOrderTask[];
  comment: string;
  appealReason?: string;
  recommendationsText?: string;
  remindVisit?: boolean;
  askReview?: boolean;
  /** Idempotent map of itemId -> qty currently deducted from warehouse.stockQty */
  deductedItems: Record<string, number>;
}

export interface StockReceipt {
  id: string;
  number?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  date: string;
  itemId: string;
  itemName: string;
  qty: number;
  purchasePrice: number;
  supplier: string;
  comment: string;
  createdBy?: string;
}

export interface StockAdjustmentLine {
  id: string;
  itemId: string;
  name: string;
  oem: string;
  accountingQty: number;
  factQty: number;
  deviation: number;
  price: number;
  vatPct: number;
  vatAmount: number;
  total: number;
}

export interface StockAdjustment {
  id: string;
  number?: string;
  date: string;
  warehouse?: string;
  withVat?: boolean;
  counterparty?: string;
  createdBy?: string;
  itemId: string;
  itemName: string;
  prevQty: number;
  newQty: number;
  delta: number;
  reason: string;
  totalAmount?: number;
  lines?: StockAdjustmentLine[];
}

export interface StockTransferLine {
  id: string;
  itemId: string;
  name: string;
  oem: string;
  unit: UnitType;
  qty: number;
}

export interface StockTransfer {
  id: string;
  number: string;
  date: string;
  fromWarehouse: string;
  toWarehouse: string;
  lines: StockTransferLine[];
  comment: string;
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

export type SaleStatus = 'draft' | 'shipped' | 'cancelled';
export type SaleKind = 'retail' | 'wholesale';

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
  draft: 'Черновик',
  shipped: 'Отгружено',
  cancelled: 'Отменено',
};

export const SALE_KIND_LABELS: Record<SaleKind, string> = {
  retail: 'Розница',
  wholesale: 'Опт',
};

export interface SaleLine {
  id: string;
  itemId: string;
  name: string;
  oem: string;
  unit: UnitType;
  qty: number;
  price: number;
  discountPct: number;
}

export interface Sale {
  id: string;
  number: string;
  date: string; // YYYY-MM-DDTHH:mm
  status: SaleStatus;
  kind: SaleKind;
  clientId?: string;
  clientName: string;
  lines: SaleLine[];
  discountPct: number;
  comment: string;
  /** Idempotent map of itemId -> qty deducted from warehouse while status === 'shipped' */
  deductedItems: Record<string, number>;
}

export type CustomerOrderStatus = 'new' | 'ordered' | 'ready' | 'shipped' | 'cancelled';

export const CUSTOMER_ORDER_STATUS_LABELS: Record<CustomerOrderStatus, string> = {
  new: 'Новый',
  ordered: 'Заказан',
  ready: 'Готов к выдаче',
  shipped: 'Отгружен',
  cancelled: 'Отменён',
};

export interface CustomerOrder {
  id: string;
  number: string;
  createdAt: string; // YYYY-MM-DDTHH:mm
  deliveryDate: string; // YYYY-MM-DD
  clientId?: string;
  clientName: string;
  phone: string;
  lines: SaleLine[];
  discountPct: number;
  status: CustomerOrderStatus;
  comment: string;
  linkedSaleId?: string;
}

export type TaskStatus = 'Новая' | 'В работе' | 'Выполнена';
export type TaskPriority = 'low' | 'normal' | 'high';

export const TASK_STATUSES: TaskStatus[] = ['Новая', 'В работе', 'Выполнена'];
export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  low: 'Низкий',
  normal: 'Обычный',
  high: 'Высокий',
};

/**
 * Единый источник задач сервиса. Задачи с workOrderId показываются
 * во вкладке «Задачи» карточки заказ-наряда (двусторонняя синхронизация).
 */
export type TaskBoardColumn = 'overdue' | 'todo' | 'done' | 'cancelled';

export const TASK_BOARD_COLUMNS: { id: TaskBoardColumn; label: string; color: string }[] = [
  { id: 'overdue', label: 'Просроченные', color: '#dc2626' },
  { id: 'todo', label: 'Надо выполнить', color: '#2563eb' },
  { id: 'done', label: 'Выполненные', color: '#16a34a' },
  { id: 'cancelled', label: 'Отмененные', color: '#64748b' },
];

export interface TaskBoardSettings {
  types: string[];
  templates: string[];
  messages: string[];
}

export interface CrmTask {
  id: string;
  title: string;
  details?: string;
  taskType?: string;
  responsibleId?: string;
  responsibleName?: string;
  assigneeId: string;
  assigneeName: string;
  status: TaskStatus;
  done: boolean;
  cancelled?: boolean;
  priority: TaskPriority;
  dueDate?: string; // YYYY-MM-DD
  createdAt: string; // YYYY-MM-DDTHH:mm
  workOrderId?: string;
  workOrderNumber?: string;
  clientId?: string;
  clientName?: string;
  clientPhone?: string;
  vehiclePlate?: string;
  vehicleVin?: string;
  qty?: number;
  price?: number;
}

export interface CrmState {
  schemaVersion: 4;
  bookings: Booking[];
  workOrders: WorkOrder[];
  warehouse: WarehouseItem[];
  services: ServiceItem[];
  clients: ClientRecord[];
  staff: StaffMember[];
  receipts: StockReceipt[];
  adjustments: StockAdjustment[];
  supplierOrders: SupplierOrder[];
  sales: Sale[];
  customerOrders?: CustomerOrder[];
  transfers?: StockTransfer[];
  salaryAccruals?: SalaryAccrual[];
  salaryPayouts?: SalaryPayout[];
  timesheets?: TimesheetRecord[];
  taskSettings?: TaskBoardSettings;
  warehouseCategories?: string[];
  serviceCategories?: string[];
  contractorCategories?: string[];
  tasks: CrmTask[];
  settings: CrmSettings;
}

export const POSTS: PostItem[] = [
  { id: 1, name: 'Пост №1', master: 'Алексей Морозов' },
  { id: 2, name: 'Пост №2', master: 'Дмитрий Кузнецов' },
  { id: 3, name: 'Пост №3', master: 'Сергей Волков' },
];

export const STATUSES: StatusMeta[] = [
  {
    id: 'in_work_req',
    label: 'В работе (запчасти в "заявке")',
    shortLabel: 'В работе (заявка)',
    color: '#1d4ed8',
    hoverColor: '#1e40af',
    softBg: '#eff6ff',
    textColor: '#1e3a8a',
    deductsStock: true,
  },
  {
    id: 'waiting_written_off',
    label: 'В ожидании (запчасти списаны)',
    shortLabel: 'В ожидании',
    color: '#0891b2',
    hoverColor: '#0e7490',
    softBg: '#ecfeff',
    textColor: '#155e75',
    deductsStock: true,
  },
  {
    id: 'finish_written_off',
    label: 'ДОДЕЛАТЬ !!!! (запчасти списаны)',
    shortLabel: 'ДОДЕЛАТЬ!',
    color: '#d97706',
    hoverColor: '#b45309',
    softBg: '#fffbeb',
    textColor: '#92400e',
    deductsStock: true,
  },
  {
    id: 'ready_unpaid',
    label: 'Готова, вписана НЕ ОПЛАЧЕНА',
    shortLabel: 'Готова, не оплачена',
    color: '#e11d48',
    hoverColor: '#be123c',
    softBg: '#fff1f2',
    textColor: '#9f1239',
    deductsStock: true,
  },
  {
    id: 'cashless_hold',
    label: 'БЕЗНАЛ ! Готова, вписана НЕ ОТДАВАТЬ!',
    shortLabel: 'БЕЗНАЛ (не отдавать)',
    color: '#ea580c',
    hoverColor: '#c2410c',
    softBg: '#fff7ed',
    textColor: '#9a3412',
    deductsStock: true,
  },
  {
    id: 'completed_paid',
    label: 'Завершен, оплачен полностью',
    shortLabel: 'Завершен, оплачен',
    color: '#15803d',
    hoverColor: '#166534',
    softBg: '#f0fdf4',
    textColor: '#14532d',
    deductsStock: true,
  },
  {
    id: 'waiting_cashless',
    label: 'Ждём оплату по безналу',
    shortLabel: 'Ждём безнал',
    color: '#4f46e5',
    hoverColor: '#4338ca',
    softBg: '#eef2ff',
    textColor: '#3730a3',
    deductsStock: true,
  },
  {
    id: 'completed_table',
    label: 'Завершен, внесён в таблицу',
    shortLabel: 'Внесён в таблицу',
    color: '#059669',
    hoverColor: '#047857',
    softBg: '#ecfdf5',
    textColor: '#065f46',
    deductsStock: true,
  },
  {
    id: 'completed_debt',
    label: 'Завершён, ДОЛГ',
    shortLabel: 'Завершён, ДОЛГ',
    color: '#991b1b',
    hoverColor: '#7f1d1d',
    softBg: '#fef2f2',
    textColor: '#7f1d1d',
    deductsStock: true,
  },
  {
    id: 'engine_prelim',
    label: 'В МОТОРКЕ предварительный',
    shortLabel: 'Моторка (предв.)',
    color: '#7c3aed',
    hoverColor: '#6d28d9',
    softBg: '#f5f3ff',
    textColor: '#5b21b6',
    deductsStock: false,
  },
  {
    id: 'engine_written_off',
    label: 'В МОТОРКЕ запчасти списаны',
    shortLabel: 'Моторка (списаны)',
    color: '#6d28d9',
    hoverColor: '#5b21b6',
    softBg: '#f3e8ff',
    textColor: '#4c1d95',
    deductsStock: true,
  },
  {
    id: 'hold_for_sergey',
    label: 'Не отправлять! Сергею на просмотр!',
    shortLabel: 'Сергею на просмотр',
    color: '#1f2937',
    hoverColor: '#111827',
    softBg: '#f3f4f6',
    textColor: '#111827',
    deductsStock: true,
  },
  {
    id: 'preliminary',
    label: 'Предварительный',
    shortLabel: 'Предварительный',
    color: '#64748b',
    hoverColor: '#475569',
    softBg: '#f8fafc',
    textColor: '#334155',
    deductsStock: false,
  },
  {
    id: 'warranty',
    label: 'ГАРАНТИЯ!',
    shortLabel: 'ГАРАНТИЯ!',
    color: '#b45309',
    hoverColor: '#92400e',
    softBg: '#fefce8',
    textColor: '#854d0e',
    deductsStock: true,
  },
];

export const STATUS_MAP: Record<string, StatusMeta> = STATUSES.reduce(
  (acc, s) => {
    acc[s.id] = s;
    return acc;
  },
  {} as Record<string, StatusMeta>
);

export function getStatusMeta(statuses: StatusMeta[] | undefined, id: StatusId): StatusMeta {
  const list = statuses && statuses.length > 0 ? statuses : STATUSES;
  return (
    list.find((s) => s.id === id) ??
    STATUS_MAP[id] ?? {
      id,
      label: id,
      shortLabel: id,
      color: '#64748b',
      hoverColor: '#475569',
      softBg: '#f8fafc',
      textColor: '#334155',
      deductsStock: true,
    }
  );
}

export function buildDefaultSettings(): CrmSettings {
  return {
    companyName: 'ООО «ГАЗ-Сервис №1» (демо)',
    companyInn: '7800000001 / КПП 780001001',
    companyAddress: 'г. Санкт-Петербург, пр. Демонстрационный, д. 12, бокс 1–3',
    companyPhone: '+7 (812) 000-01-01',
    posts: POSTS.map((p) => ({ ...p })),
    statuses: STATUSES.map((s) => ({ ...s })),
    adSources: ['Постоянный клиент', 'Сайт', 'Рекомендация', '2ГИС'],
    complexities: ['Основной класс', 'Средняя', 'Высокая'],
    discountCards: [
      { id: 'dc-1', name: 'Карта постоянного клиента 5%', discountPct: 5 },
      { id: 'dc-2', name: 'Корпоративный автопарк 10%', discountPct: 10 },
      { id: 'dc-3', name: 'VIP-партнёр 15%', discountPct: 15 },
    ],
    requiredFields: {
      clientName: false,
      clientPhone: false,
      vehicleModel: false,
      vehiclePlate: false,
      postId: false,
      mileage: false,
      appealReason: false,
    },
  };
}

export const START_HOUR = 8;
export const END_HOUR = 21;
export const HOUR_HEIGHT = 64;

export function formatMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseTimeToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function formatDateISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(iso: string, delta: number): string {
  const d = parseDateISO(iso);
  d.setDate(d.getDate() + delta);
  return formatDateISO(d);
}

export function getWeekStart(iso: string): string {
  const d = parseDateISO(iso);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return formatDateISO(d);
}

export function formatDayTitle(iso: string): string {
  const d = parseDateISO(iso);
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export function formatMonthTitle(iso: string): string {
  const d = parseDateISO(iso);
  const str = d.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' });
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function formatWeekTitle(weekStartIso: string): string {
  const s = parseDateISO(weekStartIso);
  const e = parseDateISO(addDays(weekStartIso, 6));
  const sStr = s.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  const eStr = e.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${sStr} — ${eStr}`;
}

export function formatRuDateTime(isoDateTime?: string): string {
  if (!isoDateTime) return '—';
  const [datePart, timePart] = isoDateTime.split('T');
  if (!datePart) return isoDateTime;
  const [y, m, d] = datePart.split('-');
  if (!y || !m || !d) return isoDateTime;
  const time = timePart ? timePart.slice(0, 5) : '';
  return time ? `${d}.${m}.${y} (${time})` : `${d}.${m}.${y}`;
}

export function formatMoney(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: safe % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safe) + ' ₽';
}

export function formatMoneyExact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return (
    new Intl.NumberFormat('ru-RU', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(safe) + ' ₽'
  );
}

export function formatQty(qty: number): string {
  const safe = Number.isFinite(qty) ? qty : 0;
  return new Intl.NumberFormat('ru-RU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 3,
  }).format(safe);
}

export function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export const TAX_SYSTEMS: TaxSystem[] = ['УСН', 'АУСН', 'ОСНО', 'ПСН'];
export const UNIT_TYPES: UnitType[] = ['шт', 'л', 'компл', 'м', 'кг'];
