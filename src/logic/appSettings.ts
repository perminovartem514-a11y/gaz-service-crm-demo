import type {
  CounterpartyTypeItem,
  CrmSettings,
  CrmState,
  DateFormatId,
  InterfaceSettings,
  NavTab,
  NumberingRule,
  NumberingSettings,
  PriceRounding,
  PrintSettings,
  SalaryDefaults,
  WorkOrderDefaults,
} from '../types';
import { buildDefaultSettings } from '../types';
import { ORDER_COLUMNS } from './orders';

export const SETTINGS_VERSION = 2;

export const DEFAULT_UNITS = ['шт', 'л', 'компл', 'м', 'кг', 'ед', 'г', 'мл'];
export const DEFAULT_VEHICLE_MODELS = [
  'ГАЗель Next',
  'ГАЗель Бизнес',
  'ГАЗон Next',
  'Соболь NN',
  'Соболь 4x4',
  'Валдай Next',
];
export const DEFAULT_APPEAL_REASONS = [
  'Плановое ТО',
  'Диагностика',
  'Ремонт двигателя',
  'Ремонт ходовой',
  'Электрика',
  'Гарантийный ремонт',
];
export const DEFAULT_COUNTERPARTY_TYPES: CounterpartyTypeItem[] = [
  { id: 'person', name: 'Физ.лицо' },
  { id: 'company', name: 'Юр.лицо' },
];
export const DEFAULT_POSITIONS = [
  'Мастер-приёмщик',
  'Мастер-моторист',
  'Слесарь-ходовик',
  'Автоэлектрик-диагност',
  'Слесарь-универсал',
  'Механик',
];

export const DEFAULT_NUMBERING: NumberingSettings = {
  workOrder: { prefix: '', next: 40015, pad: 0 },
  sale: { prefix: 'П-', next: 1001, pad: 0 },
  customerOrder: { prefix: 'ЗК-', next: 2001, pad: 0 },
};

export const DEFAULT_WORK_ORDER_DEFAULTS: WorkOrderDefaults = {
  status: 'preliminary',
  postId: 1,
  complexity: '',
  adSource: '',
  appealReason: '',
  warrantyDays: 30,
  warrantyKm: 5000,
};

export const DEFAULT_SALARY_DEFAULTS: SalaryDefaults = {
  scheme: 'percent',
  percent: 35,
  hourlyRate: 600,
  fixedSalary: 2000,
  baseSalary: 45000,
  servicePercent: 40,
};

export const DEFAULT_PRINT: PrintSettings = {
  headerNote: '',
  showLogo: true,
  showRequisites: true,
  executorSignature: 'Исполнитель (мастер-приёмщик) / М.П.',
  clientSignature: 'Заказчик (подпись / расшифровка)',
  actText: '',
  inspectionText:
    'Уровень топлива: [ ] 1/4  [ ] 1/2  [ ] 3/4  [ ] Полный\nСостояние кузова: [ ] Чистый  [ ] Загрязнён (осмотр затруднён)\nКомплектность: [ ] Запасное колесо  [ ] Домкрат  [ ] Ключи\nЦенные вещи в салоне: [ ] Отсутствуют  [ ] Опись приложена',
  showExecutorColumn: true,
  showOemColumn: true,
  showQtyColumn: true,
  showPriceColumn: true,
  showSumColumn: true,
  showWarranty: true,
};

export interface ColumnDef {
  id: string;
  label: string;
  defaultVisible: boolean;
}

export const COLUMN_SECTIONS: { id: string; label: string; columns: ColumnDef[] }[] = [
  {
    id: 'orders',
    label: 'Заказ-наряды',
    columns: ORDER_COLUMNS.map((c) => ({ id: c.key, label: c.label, defaultVisible: c.defaultVisible })),
  },
  {
    id: 'sales',
    label: 'Продажи',
    columns: [
      { id: 'number', label: '№', defaultVisible: true },
      { id: 'date', label: 'Дата создания', defaultVisible: true },
      { id: 'client', label: 'Контрагент', defaultVisible: true },
      { id: 'kind', label: 'Тип', defaultVisible: true },
      { id: 'status', label: 'Статус', defaultVisible: true },
      { id: 'total', label: 'Сумма', defaultVisible: true },
      { id: 'comment', label: 'Комментарий', defaultVisible: true },
    ],
  },
  {
    id: 'customerOrders',
    label: 'Заказы клиентов',
    columns: [
      { id: 'number', label: '№', defaultVisible: true },
      { id: 'createdAt', label: 'Дата создания', defaultVisible: true },
      { id: 'deliveryDate', label: 'Дата поставки', defaultVisible: true },
      { id: 'client', label: 'Контрагент', defaultVisible: true },
      { id: 'phone', label: 'Телефон', defaultVisible: true },
      { id: 'total', label: 'Сумма', defaultVisible: true },
      { id: 'status', label: 'Статус', defaultVisible: true },
      { id: 'comment', label: 'Комментарий', defaultVisible: true },
    ],
  },
  {
    id: 'warehouse',
    label: 'Склад',
    columns: [
      { id: 'name', label: 'Наименование', defaultVisible: true },
      { id: 'oem', label: 'OEM', defaultVisible: true },
      { id: 'manufacturer', label: 'Бренд', defaultVisible: false },
      { id: 'warehouse', label: 'Склад', defaultVisible: true },
      { id: 'stockQty', label: 'Наличие', defaultVisible: true },
      { id: 'salePrice', label: 'Цена', defaultVisible: true },
      { id: 'demand', label: 'Заявки', defaultVisible: true },
      { id: 'category', label: 'Категория', defaultVisible: false },
    ],
  },
  {
    id: 'services',
    label: 'Услуги',
    columns: [
      { id: 'name', label: 'Наименование', defaultVisible: true },
      { id: 'price', label: 'Цена', defaultVisible: true },
      { id: 'code', label: 'Код', defaultVisible: false },
      { id: 'normHours', label: 'Количество н/ч', defaultVisible: true },
      { id: 'complexity', label: 'Сложность', defaultVisible: true },
      { id: 'description', label: 'Описание', defaultVisible: false },
    ],
  },
  {
    id: 'clients',
    label: 'Контрагенты',
    columns: [
      { id: 'name', label: 'Контрагент', defaultVisible: true },
      { id: 'vehicle', label: 'Авто', defaultVisible: true },
      { id: 'plate', label: 'Номер авто', defaultVisible: true },
      { id: 'phone', label: 'Телефон', defaultVisible: true },
      { id: 'kind', label: 'Тип', defaultVisible: false },
      { id: 'inn', label: 'ИНН', defaultVisible: false },
    ],
  },
];

export function buildDefaultColumns(): Record<string, Record<string, boolean>> {
  const out: Record<string, Record<string, boolean>> = {};
  for (const section of COLUMN_SECTIONS) {
    const cols: Record<string, boolean> = {};
    for (const col of section.columns) cols[col.id] = col.defaultVisible;
    out[section.id] = cols;
  }
  return out;
}

export const DEFAULT_INTERFACE: InterfaceSettings = {
  density: 'normal',
  startSection: 'calendar',
  accentColor: '#2563eb',
  dateFormat: 'dmy',
  columns: buildDefaultColumns(),
};

export const NAV_SECTION_LABELS: { id: NavTab; label: string }[] = [
  { id: 'calendar', label: 'Календарь' },
  { id: 'orders', label: 'Заказ-наряды' },
  { id: 'sales', label: 'Продажи' },
  { id: 'warehouse', label: 'Склад' },
  { id: 'services', label: 'Услуги' },
  { id: 'clients', label: 'Контрагенты' },
  { id: 'staff', label: 'Сотрудники' },
  { id: 'tasks', label: 'Задачник' },
  { id: 'reports', label: 'Отчеты' },
];

function strings(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return fallback.slice();
  const out = value.filter((v): v is string => typeof v === 'string' && v.trim().length > 0).map((v) => v.trim());
  return out.length > 0 ? Array.from(new Set(out)) : fallback.slice();
}

function rule(value: unknown, fallback: NumberingRule): NumberingRule {
  const raw = value && typeof value === 'object' ? (value as Partial<NumberingRule>) : {};
  const next = Number(raw.next);
  const pad = Number(raw.pad);
  return {
    prefix: typeof raw.prefix === 'string' ? raw.prefix : fallback.prefix,
    next: Number.isFinite(next) && next >= 0 ? Math.floor(next) : fallback.next,
    pad: Number.isFinite(pad) ? Math.min(8, Math.max(0, Math.floor(pad))) : fallback.pad,
  };
}

function mergeColumns(value: unknown): Record<string, Record<string, boolean>> {
  const defaults = buildDefaultColumns();
  if (!value || typeof value !== 'object') return defaults;
  const raw = value as Record<string, Record<string, boolean>>;
  for (const section of Object.keys(defaults)) {
    const incoming = raw[section];
    if (!incoming || typeof incoming !== 'object') continue;
    for (const col of Object.keys(defaults[section])) {
      if (typeof incoming[col] === 'boolean') defaults[section][col] = incoming[col];
    }
    if (!Object.values(defaults[section]).some(Boolean)) {
      const first = Object.keys(defaults[section])[0];
      if (first) defaults[section][first] = true;
    }
  }
  return defaults;
}

/** Fill settings introduced after schema 5. Safe to call on already migrated settings. */
export function migrateSettings(settings: CrmSettings): CrmSettings {
  const numberingRaw = settings.numbering;
  const woDefaults = { ...DEFAULT_WORK_ORDER_DEFAULTS, ...(settings.workOrderDefaults ?? {}) };
  const salary = { ...DEFAULT_SALARY_DEFAULTS, ...(settings.salaryDefaults ?? {}) };
  const print = { ...DEFAULT_PRINT, ...(settings.printSettings ?? {}) };
  const uiRaw = settings.interfaceSettings;
  const density = uiRaw?.density;
  const dateFormat = uiRaw?.dateFormat;
  const start = uiRaw?.startSection;
  const accent = uiRaw?.accentColor;
  const iface: InterfaceSettings = {
    density: density === 'compact' || density === 'comfortable' || density === 'normal' ? density : 'normal',
    startSection: NAV_SECTION_LABELS.some((s) => s.id === start) ? (start as NavTab) : 'calendar',
    accentColor: typeof accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : '#2563eb',
    dateFormat: dateFormat === 'iso' || dateFormat === 'long' || dateFormat === 'dmy' ? dateFormat : 'dmy',
    columns: mergeColumns(uiRaw?.columns),
  };
  const rounding = settings.priceRounding;
  const types = Array.isArray(settings.counterpartyTypes)
    ? settings.counterpartyTypes.filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string' && t.name.trim())
    : [];
  return {
    ...settings,
    settingsVersion: SETTINGS_VERSION,
    companyLogo: typeof settings.companyLogo === 'string' ? settings.companyLogo : '',
    companyKpp: typeof settings.companyKpp === 'string' ? settings.companyKpp : '',
    numbering: {
      workOrder: rule(numberingRaw?.workOrder, DEFAULT_NUMBERING.workOrder),
      sale: rule(numberingRaw?.sale, DEFAULT_NUMBERING.sale),
      customerOrder: rule(numberingRaw?.customerOrder, DEFAULT_NUMBERING.customerOrder),
    },
    workOrderDefaults: woDefaults,
    salaryDefaults: salary,
    printSettings: print,
    interfaceSettings: iface,
    units: strings(settings.units, DEFAULT_UNITS),
    vehicleModels: strings(settings.vehicleModels, DEFAULT_VEHICLE_MODELS),
    appealReasons: strings(settings.appealReasons, DEFAULT_APPEAL_REASONS),
    counterpartyTypes: types.length > 0 ? types.map((t) => ({ id: t.id, name: t.name.trim() })) : DEFAULT_COUNTERPARTY_TYPES.map((t) => ({ ...t })),
    positions: strings(settings.positions, DEFAULT_POSITIONS),
    priceRounding: rounding === 'ruble' || rounding === 'ten' || rounding === 'hundred' || rounding === 'none' ? rounding : 'none',
  };
}

export function formatDocNumber(ruleValue: NumberingRule, n: number): string {
  const digits = String(Math.max(0, Math.floor(n)));
  const body = ruleValue.pad > 0 ? digits.padStart(ruleValue.pad, '0') : digits;
  return ruleValue.prefix + body;
}

export function allocateDocNumber(
  existing: string[],
  ruleValue: NumberingRule
): { number: string; next: number } {
  const used = new Set(existing);
  let candidate = Math.max(0, Math.floor(ruleValue.next) || 0);
  let number = formatDocNumber(ruleValue, candidate);
  let guard = 0;
  while (used.has(number) && guard < 100000) {
    candidate += 1;
    number = formatDocNumber(ruleValue, candidate);
    guard += 1;
  }
  return { number, next: candidate + 1 };
}

export function applyPriceRounding(value: number, mode: PriceRounding | undefined): number {
  const safe = Number.isFinite(value) ? value : 0;
  if (mode === 'ruble') return Math.round(safe);
  if (mode === 'ten') return Math.round(safe / 10) * 10;
  if (mode === 'hundred') return Math.round(safe / 100) * 100;
  return Math.round(safe * 100) / 100;
}

export function isColumnVisible(settings: CrmSettings, section: string, column: string): boolean {
  const cols = settings.interfaceSettings?.columns?.[section];
  if (!cols || typeof cols[column] !== 'boolean') {
    const def = COLUMN_SECTIONS.find((s) => s.id === section)?.columns.find((c) => c.id === column);
    return def ? def.defaultVisible : true;
  }
  return cols[column];
}

export type SettingsGroupId =
  | 'company'
  | 'posts'
  | 'calendar'
  | 'statuses'
  | 'orders'
  | 'warehouse'
  | 'prices'
  | 'services'
  | 'salary'
  | 'required'
  | 'roles'
  | 'directories'
  | 'print'
  | 'interface'
  | 'backup';

export const SETTINGS_GROUPS: { id: SettingsGroupId; label: string; hint: string; keywords: string }[] = [
  { id: 'company', label: 'Компания и реквизиты', hint: 'Название, логотип, адрес, телефон, ИНН и КПП для печати', keywords: 'компания реквизиты логотип адрес телефон инн кпп огрн руководитель' },
  { id: 'posts', label: 'Посты и рабочее время', hint: 'Посты, мастера и часы работы', keywords: 'посты бокс мастер рабочее время часы' },
  { id: 'calendar', label: 'Календарь', hint: 'Шаг сетки, часовой пояс и видимые посты', keywords: 'календарь шаг сетки часовой пояс видимые посты' },
  { id: 'statuses', label: 'Статусы', hint: 'Статусы записей, заказ-нарядов, продаж и задач', keywords: 'статусы записи заказ-наряды продажи задачи цвет' },
  { id: 'orders', label: 'Заказ-наряды', hint: 'Нумерация, поля по умолчанию и гарантия', keywords: 'заказ-наряды нумерация префикс счётчик гарантия поля по умолчанию' },
  { id: 'warehouse', label: 'Склад', hint: 'Склады, FIFO, отрицательные остатки, единицы и категории', keywords: 'склад fifo отрицательные остатки единицы категории' },
  { id: 'prices', label: 'Цены', hint: 'Типы цен, наценки, дисконтные карты и округление', keywords: 'цены типы цен наценки проценка дисконтные карты округление' },
  { id: 'services', label: 'Услуги', hint: 'Ставка нормо-часа, классы сложности и способ расчёта', keywords: 'услуги нормо-час ставка сложность фикс расчёт' },
  { id: 'salary', label: 'Зарплата по умолчанию', hint: 'Схема и ставки для новых сотрудников и услуг', keywords: 'зарплата процент час оклад фикс' },
  { id: 'required', label: 'Обязательные поля', hint: 'Какие поля обязательны в документах', keywords: 'обязательные поля заказ-наряд заказ клиента поступление' },
  { id: 'roles', label: 'Роли и права', hint: 'Доступ ролей к разделам', keywords: 'роли права доступ администратор приёмщик механик кладовщик' },
  { id: 'directories', label: 'Справочники', hint: 'Реклама, марки авто, причины, типы контрагентов, должности и задачник', keywords: 'справочники реклама марки модели причины обращения типы контрагентов должности задачник' },
  { id: 'print', label: 'Печатные формы', hint: 'Шапка, подписи, тексты актов и колонки', keywords: 'печать шапка подпись акт колонки гарантия' },
  { id: 'interface', label: 'Интерфейс', hint: 'Плотность, колонки, стартовый раздел, цвет и формат даты', keywords: 'интерфейс плотность колонки стартовый раздел акцент цвет формат даты' },
  { id: 'backup', label: 'Резервная копия', hint: 'Экспорт и импорт JSON, сброс демо', keywords: 'резервная копия бэкап экспорт импорт json сброс демо' },
];

const GROUP_KEYS: Record<Exclude<SettingsGroupId, 'backup' | 'statuses'>, (keyof CrmSettings)[]> = {
  company: ['companyName', 'companyInn', 'companyKpp', 'companyAddress', 'companyPhone', 'companyLogo', 'companyDirector', 'companyOgrn', 'companyBank', 'companyBik', 'companyAccount'],
  posts: ['posts'],
  calendar: ['calendarSettings'],
  orders: ['numbering', 'workOrderDefaults', 'warrantyText'],
  warehouse: ['warehouses', 'costMethod', 'allowNegativeStock', 'units', 'searchAnalogues'],
  prices: ['priceTypes', 'markupRules', 'discountCards', 'priceRounding'],
  services: ['normHourRate', 'complexities', 'fixedServicePrice'],
  salary: ['salaryDefaults'],
  required: ['requiredFields', 'requiredFieldsMatrix'],
  roles: ['rolePermissions'],
  directories: ['adSources', 'vehicleModels', 'appealReasons', 'counterpartyTypes', 'positions'],
  print: ['printSettings'],
  interface: ['interfaceSettings'],
};

export function resetSettingsGroup(settings: CrmSettings, group: SettingsGroupId): CrmSettings {
  const defaults = migrateSettings(buildDefaultSettings());
  if (group === 'backup') return settings;
  if (group === 'statuses') {
    return {
      ...settings,
      statuses: defaults.statuses,
      saleStatuses: defaults.saleStatuses,
      customerOrderStatuses: defaults.customerOrderStatuses,
      taskStatuses: defaults.taskStatuses,
    };
  }
  const next = { ...settings };
  for (const key of GROUP_KEYS[group]) {
    Object.assign(next, { [key]: defaults[key] });
  }
  if (group === 'posts') {
    const cal = next.calendarSettings ?? defaults.calendarSettings;
    const defCal = defaults.calendarSettings;
    if (cal && defCal) {
      next.calendarSettings = {
        ...cal,
        weekdayStart: defCal.weekdayStart,
        weekdayEnd: defCal.weekdayEnd,
        weekendStart: defCal.weekendStart,
        weekendEnd: defCal.weekendEnd,
      };
    }
  }
  return next;
}

export interface DirectoryLinkOp {
  directory: DirectoryId;
  from: string;
  to: string;
}

export type DirectoryId =
  | 'adSources'
  | 'complexities'
  | 'warehouses'
  | 'units'
  | 'vehicleModels'
  | 'appealReasons'
  | 'positions'
  | 'counterpartyTypes'
  | 'taskTypes'
  | 'posts';

export function applyDirectoryLinks(state: CrmState, ops: DirectoryLinkOp[]): CrmState {
  if (ops.length === 0) return state;
  const mapValue = (directory: DirectoryId, value: string | undefined): string | undefined => {
    if (value === undefined) return value;
    let current = value;
    for (const op of ops) {
      if (op.directory === directory && current === op.from) current = op.to;
    }
    return current;
  };
  return {
    ...state,
    workOrders: state.workOrders.map((wo) => ({
      ...wo,
      adSource: mapValue('adSources', wo.adSource),
      complexity: mapValue('complexities', wo.complexity) ?? wo.complexity,
      appealReason: mapValue('appealReasons', wo.appealReason),
      vehicleModel: mapValue('vehicleModels', wo.vehicleModel) ?? wo.vehicleModel,
      postId: Number(mapValue('posts', String(wo.postId)) ?? wo.postId),
      products: wo.products.map((p) => ({
        ...p,
        warehouse: mapValue('warehouses', p.warehouse) ?? p.warehouse,
        unit: mapValue('units', p.unit) ?? p.unit,
      })),
    })),
    bookings: state.bookings.map((b) => ({
      ...b,
      vehicle: mapValue('vehicleModels', b.vehicle) ?? b.vehicle,
      postId: Number(mapValue('posts', String(b.postId)) ?? b.postId),
    })),
    warehouse: state.warehouse.map((w) => ({
      ...w,
      warehouse: mapValue('warehouses', w.warehouse) ?? w.warehouse,
      unit: mapValue('units', w.unit) ?? w.unit,
    })),
    services: state.services.map((s) => ({
      ...s,
      complexity: mapValue('complexities', s.complexity),
    })),
    clients: state.clients.map((c) => ({
      ...c,
      kind: mapValue('counterpartyTypes', c.kind),
      vehicles: c.vehicles.map((v) => ({
        ...v,
        model: mapValue('vehicleModels', v.model) ?? v.model,
      })),
    })),
    staff: state.staff.map((s) => ({
      ...s,
      role: mapValue('positions', s.role) ?? s.role,
    })),
    tasks: state.tasks.map((t) => ({
      ...t,
      taskType: mapValue('taskTypes', t.taskType),
    })),
    receipts: state.receipts.map((r) => ({
      ...r,
      warehouse: mapValue('warehouses', r.warehouse),
    })),
  };
}

export function counterpartyTypeLabel(settings: CrmSettings, kind: string | undefined): string {
  const list = settings.counterpartyTypes ?? DEFAULT_COUNTERPARTY_TYPES;
  if (!kind) return list.find((t) => t.id === 'person')?.name ?? 'Физ.лицо';
  return list.find((t) => t.id === kind)?.name ?? kind;
}

let activeDateFormat: DateFormatId = 'dmy';

export function setActiveDateFormat(format: DateFormatId | undefined): void {
  activeDateFormat = format === 'iso' || format === 'long' ? format : 'dmy';
}

export function getActiveDateFormat(): DateFormatId {
  return activeDateFormat;
}

export function formatConfiguredDate(isoDateTime?: string): string | null {
  if (!isoDateTime) return null;
  const [datePart, timePart] = isoDateTime.split('T');
  if (!datePart) return null;
  const [y, m, d] = datePart.split('-');
  if (!y || !m || !d) return null;
  const time = timePart ? timePart.slice(0, 5) : '';
  if (activeDateFormat === 'iso') return time ? y + '-' + m + '-' + d + ' ' + time : y + '-' + m + '-' + d;
  if (activeDateFormat === 'long') {
    const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    const label = Number(d) + ' ' + (months[Number(m) - 1] ?? '') + ' ' + y;
    return time ? label + ', ' + time : label;
  }
  return null;
}

export function advanceNumbering(
  settings: CrmSettings,
  kind: keyof NumberingSettings,
  numbers: string[]
): CrmSettings {
  const numbering = settings.numbering;
  if (!numbering) return settings;
  const rule = numbering[kind];
  const allocated = allocateDocNumber(numbers, rule);
  return {
    ...settings,
    numbering: { ...numbering, [kind]: { ...rule, next: allocated.next } },
  };
}
