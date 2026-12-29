import { formatConfiguredDate } from './logic/appSettings';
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
  | 'reports'
  | 'settings';

export type CalendarView = 'day' | 'week' | 'month';

export type TaxSystem = 'УСН' | 'УСН Доход' | 'УСН Доход-Расход' | 'АУСН' | 'ОСНО' | 'ПСН' | 'ЕСХН';
export type UnitType = string;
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
  /** Separate discount % on services (Splus) */
  serviceDiscountPct?: number;
  /** Separate discount % on goods/products (Splus) */
  productDiscountPct?: number;
  cardType?: 'fixed' | 'cumulative';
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

export type RequiredDocType = 'workOrder' | 'customerOrder' | 'receipt';

export interface RequiredFieldsRuleSet {
  anyStatus: Record<string, boolean>;
  completedStatus: Record<string, boolean>;
}

export type RequiredFieldsMatrix = Record<RequiredDocType, RequiredFieldsRuleSet>;

export interface PriceTypeItem {
  id: string;
  name: string;
  isDefault?: boolean;
  /** Markup % over purchase price when generating prices automatically */
  markupPct: number;
}

export interface MarkupRule {
  id: string;
  priceFrom: number;
  priceTo: number;
  markupPct: number;
}

export interface AutoRecommendationRule {
  id: string;
  name: string;
  intervalKm: number;
  intervalDays: number;
  recType: 'service' | 'product';
  estimatedPrice?: number;
}

export type RoleId = 'admin' | 'advisor' | 'mechanic' | 'storekeeper';
export type PermissionLevel = 'full' | 'read' | 'none';
export type PermissionSection =
  | 'calendar'
  | 'orders'
  | 'sales'
  | 'warehouse'
  | 'services'
  | 'clients'
  | 'staff'
  | 'tasks'
  | 'reports'
  | 'settings';

export type RolePermissionMatrix = Record<RoleId, Record<PermissionSection, PermissionLevel>>;

export type DayStepMinutes = 10 | 15 | 30 | 60;

export interface CalendarSettings {
  timeZone: string;
  weekdayStart: string; // HH:mm
  weekdayEnd: string;   // HH:mm
  weekendStart: string; // HH:mm
  weekendEnd: string;   // HH:mm
  autoFillEndDate: boolean;
  dayStepMinutes: DayStepMinutes;
  visiblePostIds: number[];
}

export interface CrmSettings {
  companyName: string;
  companyInn: string;
  companyAddress: string;
  companyPhone: string;
  companyDirector?: string;
  companyOgrn?: string;
  companyBank?: string;
  companyBik?: string;
  companyAccount?: string;
  posts: PostItem[];
  statuses: StatusMeta[];
  adSources: string[];
  complexities: string[];
  discountCards: DiscountCardItem[];
  requiredFields: RequiredFieldsSettings;
  /** Splus Global Settings Engine (strictly without cashbox/money) */
  normHourRate?: number;
  fixedServicePrice?: boolean;
  costMethod?: 'FIFO';
  allowNegativeStock?: boolean;
  searchAnalogues?: boolean;
  includeConsumablesInOrderTotal?: boolean;
  deductConsumablesFromExecutorPay?: boolean;
  applyDiscountToOutputPay?: boolean;
  applyDiscountToResponsiblePay?: boolean;
  avgDailyMileageKm?: number;
  mileageControl?: boolean;
  autoRecommendationMode?: 'mileage_or_time' | 'mileage_only' | 'time_only';
  autoRecommendationRules?: AutoRecommendationRule[];
  warrantyText?: string;
  requiredFieldsMatrix?: RequiredFieldsMatrix;
  priceTypes?: PriceTypeItem[];
  markupRules?: MarkupRule[];
  warehouses?: string[];
  rolePermissions?: RolePermissionMatrix;
  activeRoleId?: RoleId;
  calendarSettings?: CalendarSettings;
  /** Справочники статусов продаж, заказов клиентов и задач. Заказ-наряды хранят статусы в statuses. */
  saleStatuses?: { id: string; label: string; color: string }[];
  customerOrderStatuses?: { id: string; label: string; color: string }[];
  taskStatuses?: { id: string; label: string; color: string }[];
  /** Версия схемы настроек. 2 — расширенные настройки (schemaVersion 6). */
  settingsVersion?: number;
  companyLogo?: string;
  companyKpp?: string;
  numbering?: NumberingSettings;
  workOrderDefaults?: WorkOrderDefaults;
  salaryDefaults?: SalaryDefaults;
  printSettings?: PrintSettings;
  interfaceSettings?: InterfaceSettings;
  units?: string[];
  vehicleModels?: string[];
  appealReasons?: string[];
  counterpartyTypes?: CounterpartyTypeItem[];
  positions?: string[];
  priceRounding?: PriceRounding;
}

export type PriceRounding = 'none' | 'ruble' | 'ten' | 'hundred';

export interface NumberingRule {
  prefix: string;
  next: number;
  pad: number;
}

export interface NumberingSettings {
  workOrder: NumberingRule;
  sale: NumberingRule;
  customerOrder: NumberingRule;
}

export interface WorkOrderDefaults {
  status: string;
  postId: number;
  complexity: string;
  adSource: string;
  appealReason: string;
  warrantyDays: number;
  warrantyKm: number;
}

export interface SalaryDefaults {
  scheme: StaffSalaryScheme;
  percent: number;
  hourlyRate: number;
  fixedSalary: number;
  baseSalary: number;
  servicePercent: number;
}

export interface PrintSettings {
  headerNote: string;
  showLogo: boolean;
  showRequisites: boolean;
  executorSignature: string;
  clientSignature: string;
  actText: string;
  inspectionText: string;
  showExecutorColumn: boolean;
  showOemColumn: boolean;
  showQtyColumn: boolean;
  showPriceColumn: boolean;
  showSumColumn: boolean;
  showWarranty: boolean;
}

export type TableDensity = 'compact' | 'normal' | 'comfortable';
export type DateFormatId = 'dmy' | 'iso' | 'long';

export interface InterfaceSettings {
  density: TableDensity;
  startSection: NavTab;
  accentColor: string;
  dateFormat: DateFormatId;
  columns: Record<string, Record<string, boolean>>;
}

export interface CounterpartyTypeItem {
  id: string;
  name: string;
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
  color?: string;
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
  stockByWarehouse?: Record<string, number>;
  pricesByType?: Record<string, number>;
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
  priceByComplexity?: Record<string, number>;
  salaryOverridesByStaff?: Record<string, { type: 'percent' | 'fixed'; value: number }>;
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

export type CounterpartyKind = string;

export type ContractKind = 'Продажа' | 'Поставка' | 'Комиссия' | 'Кредит' | 'Подотчет' | 'Зарплата' | 'Прочее';

export interface ClientContract {
  id: string;
  name: string;
  number?: string;
  date?: string;
  purchasePriceTypeId?: string;
  salePriceTypeId?: string;
  contractType?: ContractKind;
  isDefault?: boolean;
  comment?: string;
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
  baseSalaryPayoutDay?: number;
  timesheetDayRate?: number;
  timesheetHourRate?: number;
  servicePercentOverrides?: Record<string, number>;
  serviceFixedOverrides?: Record<string, number>;
  extraPercents?: StaffExtraPercents;
}

export interface StaffExtraPercents {
  totalRevenuePct?: number;
  responsibleRevenuePct?: number;
  totalServicesPct?: number;
  responsibleServicesPct?: number;
  totalGoodsRevenuePct?: number;
  responsibleGoodsRevenuePct?: number;
  totalGoodsProfitPct?: number;
  responsibleGoodsProfitPct?: number;
  totalGrossProfitPct?: number;
  responsibleGrossProfitPct?: number;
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
  normHours?: number;
  consumables?: LinkedItemRef[];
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
  /** Actual FIFO cost total computed when consumed */
  fifoCostTotal?: number;
  priceTypeId?: string;
}

export type RecommendationStatus = 'new' | 'planned' | 'converted' | 'declined';

export interface WorkOrderRecommendation {
  id: string;
  text: string;
  remindClient: boolean;
  done: boolean;
  status?: RecommendationStatus;
  node?: string;
  side?: '' | 'left' | 'right';
  recType?: 'product' | 'service';
  urgency?: 'Низкая' | 'Средняя' | 'Срочно';
  price?: number;
  qty?: number;
  itemId?: string;
  serviceId?: string;
}

export interface WorkOrderTask {
  id: string;
  title: string;
  assigneeId: string;
  assigneeName: string;
  done: boolean;
  createdAt?: string;
  status?: TaskStatus;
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
  /** Custom calendar color (hex) */
  color?: string;
  /** Applied sale price type from contractor contract */
  priceTypeId?: string;
  /** Recorded FIFO COGS per itemId for gross profit */
  fifoCogsByItem?: Record<string, number>;
}

export interface StockLot {
  id: string;
  itemId: string;
  receiptId?: string;
  receiptNumber: string;
  date: string;
  warehouse: string;
  initialQty: number;
  remainingQty: number;
  purchasePrice: number;
  supplier: string;
  withVat?: boolean;
}

export interface StockReceipt {
  id: string;
  number?: string;
  invoiceNumber?: string;
  invoiceDate?: string;
  date: string;
  itemId: string;
  itemName: string;
  warehouse?: string;
  withVat?: boolean;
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

export interface TransferLotSlice {
  sourceLotId?: string;
  destLotId: string;
  qty: number;
  date: string;
  purchasePrice: number;
  supplier: string;
  receiptNumber: string;
  receiptId?: string;
  withVat?: boolean;
}

export interface StockTransferLine {
  id: string;
  itemId: string;
  destItemId?: string;
  name: string;
  oem: string;
  unit: UnitType;
  qty: number;
  lotMoves?: TransferLotSlice[];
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

export type SaleStatus = string;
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
  fifoCogsByItem?: Record<string, number>;
  priceTypeId?: string;
  discountCard?: string;
}

export type CustomerOrderStatus = string;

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

export type TaskStatus = string;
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
  schemaVersion: 5 | 6;
  stockLots?: StockLot[];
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

export const DEFAULT_WARRANTY_TEXT =
  '1. Гарантия на выполненные работы составляет 30 календарных дней или 5 000 км пробега (что наступит ранее).\n' +
  '2. Гарантия на установленные оригинальные запчасти ГАЗ — 6 месяцев при соблюдении регламента ТО.\n' +
  '3. Гарантия не распространяется на расходные материалы и детали, предоставленные заказчиком.';

export function buildDefaultRequiredFieldsMatrix(): RequiredFieldsMatrix {
  return {
    workOrder: {
      anyStatus: {
        clientName: true,
        clientPhone: false,
        vehicleModel: true,
        vehiclePlate: false,
        postId: false,
        mileage: false,
        appealReason: false,
        responsible: false,
      },
      completedStatus: {
        clientName: true,
        clientPhone: true,
        vehicleModel: true,
        vehiclePlate: true,
        postId: true,
        mileage: true,
        appealReason: false,
        responsible: false,
      },
    },
    customerOrder: {
      anyStatus: {
        clientName: true,
        clientPhone: false,
        deliveryDate: false,
      },
      completedStatus: {
        clientName: true,
        clientPhone: true,
        deliveryDate: true,
      },
    },
    receipt: {
      anyStatus: {
        supplier: true,
        invoiceNumber: false,
        warehouse: true,
      },
      completedStatus: {
        supplier: true,
        invoiceNumber: true,
        warehouse: true,
      },
    },
  };
}

export function buildDefaultRolePermissions(): RolePermissionMatrix {
  return {
    admin: {
      calendar: 'full',
      orders: 'full',
      sales: 'full',
      warehouse: 'full',
      services: 'full',
      clients: 'full',
      staff: 'full',
      tasks: 'full',
      reports: 'full',
      settings: 'full',
    },
    advisor: {
      calendar: 'full',
      orders: 'full',
      sales: 'full',
      warehouse: 'read',
      services: 'read',
      clients: 'full',
      staff: 'read',
      tasks: 'full',
      reports: 'read',
      settings: 'none',
    },
    mechanic: {
      calendar: 'read',
      orders: 'read',
      sales: 'none',
      warehouse: 'read',
      services: 'read',
      clients: 'none',
      staff: 'none',
      tasks: 'full',
      reports: 'none',
      settings: 'none',
    },
    storekeeper: {
      calendar: 'none',
      orders: 'read',
      sales: 'full',
      warehouse: 'full',
      services: 'read',
      clients: 'read',
      staff: 'none',
      tasks: 'full',
      reports: 'read',
      settings: 'none',
    },
  };
}

export function buildDefaultSettings(): CrmSettings {
  return {
    companyName: 'ООО «ГАЗ-Сервис №1» (демо)',
    companyInn: '7800000001 / КПП 780001001',
    companyAddress: 'г. Санкт-Петербург, пр. Демонстрационный, д. 12, бокс 1–3',
    companyPhone: '+7 (812) 000-01-01',
    companyDirector: 'Перминов С. А. (демо)',
    companyOgrn: '1207800000001',
    companyBank: 'АО «Демо-Банк»',
    companyBik: '044030001',
    companyAccount: '40702810000000000001',
    posts: POSTS.map((p) => ({ ...p })),
    statuses: STATUSES.map((s) => ({ ...s })),
    adSources: ['Постоянный клиент', 'Сайт', 'Рекомендация', '2ГИС'],
    complexities: ['Основной класс', 'Средняя', 'Высокая'],
    discountCards: [
      { id: 'dc-1', name: 'Карта постоянного клиента (5% / 3%)', discountPct: 5, serviceDiscountPct: 5, productDiscountPct: 3, cardType: 'fixed' },
      { id: 'dc-2', name: 'Корпоративный автопарк (10% / 7%)', discountPct: 10, serviceDiscountPct: 10, productDiscountPct: 7, cardType: 'fixed' },
      { id: 'dc-3', name: 'VIP-партнёр (15% / 10%)', discountPct: 15, serviceDiscountPct: 15, productDiscountPct: 10, cardType: 'cumulative' },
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
    normHourRate: 2200,
    fixedServicePrice: true,
    costMethod: 'FIFO',
    allowNegativeStock: false,
    searchAnalogues: true,
    includeConsumablesInOrderTotal: true,
    deductConsumablesFromExecutorPay: false,
    applyDiscountToOutputPay: true,
    applyDiscountToResponsiblePay: true,
    avgDailyMileageKm: 120,
    mileageControl: true,
    autoRecommendationMode: 'mileage_or_time',
    autoRecommendationRules: [
      { id: 'ar-1', name: 'Плановое ТО и замена масла ДВС', intervalKm: 10000, intervalDays: 180, recType: 'service', estimatedPrice: 3600 },
      { id: 'ar-2', name: 'Проверка тормозных колодок и дисков', intervalKm: 15000, intervalDays: 365, recType: 'service', estimatedPrice: 1800 },
      { id: 'ar-3', name: 'Замена приводного ремня и роликов', intervalKm: 60000, intervalDays: 730, recType: 'service', estimatedPrice: 4800 },
    ],
    warrantyText: DEFAULT_WARRANTY_TEXT,
    requiredFieldsMatrix: buildDefaultRequiredFieldsMatrix(),
    priceTypes: [
      { id: 'pt-retail', name: 'Розничная', isDefault: true, markupPct: 45 },
      { id: 'pt-wholesale', name: 'Оптовая', isDefault: false, markupPct: 20 },
      { id: 'pt-corp', name: 'Корпоративная', isDefault: false, markupPct: 30 },
      { id: 'pt-purchase', name: 'Закупочная', isDefault: false, markupPct: 0 },
    ],
    markupRules: [
      { id: 'mr-1', priceFrom: 0, priceTo: 500, markupPct: 80 },
      { id: 'mr-2', priceFrom: 500.01, priceTo: 2000, markupPct: 50 },
      { id: 'mr-3', priceFrom: 2000.01, priceTo: 10000, markupPct: 35 },
      { id: 'mr-4', priceFrom: 10000.01, priceTo: 9999999, markupPct: 20 },
    ],
    warehouses: ['Основной склад', 'Склад расходников', 'Моторный участок'],
    rolePermissions: buildDefaultRolePermissions(),
    activeRoleId: 'admin',
    saleStatuses: [
      { id: 'draft', label: 'Черновик', color: '#64748b' },
      { id: 'shipped', label: 'Отгружено', color: '#16a34a' },
      { id: 'cancelled', label: 'Отменено', color: '#dc2626' },
    ],
    customerOrderStatuses: [
      { id: 'new', label: 'Новый', color: '#2563eb' },
      { id: 'ordered', label: 'Заказан', color: '#0891b2' },
      { id: 'ready', label: 'Готов к выдаче', color: '#d97706' },
      { id: 'shipped', label: 'Отгружен', color: '#16a34a' },
      { id: 'cancelled', label: 'Отменён', color: '#dc2626' },
    ],
    taskStatuses: [
      { id: 'Новая', label: 'Новая', color: '#2563eb' },
      { id: 'В работе', label: 'В работе', color: '#d97706' },
      { id: 'Выполнена', label: 'Выполнена', color: '#16a34a' },
    ],
    calendarSettings: {
      timeZone: 'Europe/Moscow',
      weekdayStart: '08:00',
      weekdayEnd: '21:00',
      weekendStart: '09:00',
      weekendEnd: '19:00',
      autoFillEndDate: true,
      dayStepMinutes: 30,
      visiblePostIds: [1, 2, 3],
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
  const configured = formatConfiguredDate(isoDateTime);
  if (configured) return configured;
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

export const TAX_SYSTEMS: TaxSystem[] = ['ОСНО', 'УСН Доход', 'УСН Доход-Расход', 'УСН', 'ПСН', 'АУСН', 'ЕСХН'];
export const UNIT_TYPES: UnitType[] = ['шт', 'л', 'компл', 'м', 'кг', 'ед', 'г', 'мл'];
