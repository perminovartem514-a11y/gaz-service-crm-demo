import {
  ClientRecord,
  CrmState,
  CrmTask,
  Sale,
  StatusId,
  StockLot,
  StockReceipt,
  WarehouseItem,
  WorkOrder,
  buildDefaultSettings,
} from '../types';
import { collectTasksFromOrders, mirrorTasksIntoOrders } from './tasks';
import { inferCounterpartyKind } from './sales';
import { buildInitialStockLots } from './inventory';
import { migrateSettings } from './appSettings';
import {
  DEFAULT_CUSTOMER_ORDER_STATUSES,
  DEFAULT_SALE_STATUSES,
  DEFAULT_TASK_STATUSES,
  normalizeCatalog,
} from './statusCatalog';

export const CRM_STORAGE_KEY = 'gaz_service_crm_demo_v5';
/** Previous schema keys (v4 / v3). Read once for migration, never deleted. */
export const CRM_STORAGE_KEY_V4 = 'gaz_service_crm_demo_v4';
export const CRM_STORAGE_KEY_V3 = 'gaz_service_crm_demo_v3';

const LEGACY_STATUS_MAP: Record<string, StatusId> = {
  booked: 'preliminary',
  in_progress: 'in_work_req',
  parts_pending: 'in_work_req',
  engine_prelim: 'engine_prelim',
  ready: 'ready_unpaid',
  closed: 'completed_paid',
  warranty: 'warranty',
};

export function migrateLegacyStatus(status: string): StatusId {
  return LEGACY_STATUS_MAP[status] ?? status;
}

export function saveStateToStorage(state: CrmState, storage: Storage | null = getBrowserStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(CRM_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota/private-mode errors
  }
}

export function loadStateFromStorage(
  fallback: () => CrmState,
  storage: Storage | null = getBrowserStorage()
): CrmState {
  if (!storage) return fallback();
  try {
    const rawV5 = storage.getItem(CRM_STORAGE_KEY);
    if (rawV5) {
      const parsed = validateImportedState(JSON.parse(rawV5));
      if (parsed.ok) return parsed.state;
    }

    const rawV4 = storage.getItem(CRM_STORAGE_KEY_V4);
    if (rawV4) {
      const parsed = validateImportedState(JSON.parse(rawV4));
      if (parsed.ok) {
        saveStateToStorage(parsed.state, storage);
        return parsed.state;
      }
    }

    const rawV3 = storage.getItem(CRM_STORAGE_KEY_V3);
    if (rawV3) {
      const parsed = validateImportedState(JSON.parse(rawV3));
      if (parsed.ok) {
        saveStateToStorage(parsed.state, storage);
        return parsed.state;
      }
    }
  } catch {
    // fall through to demo state
  }
  return fallback();
}

export function resetStorageState(
  fallback: () => CrmState,
  storage: Storage | null = getBrowserStorage()
): CrmState {
  if (storage) {
    try {
      storage.removeItem(CRM_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
  return fallback();
}

function getBrowserStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function serializeStateToJson(state: CrmState): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'ГАЗ-Сервис №1 CRM (демо)',
      ...state,
    },
    null,
    2
  );
}

export type ImportValidationResult =
  | { ok: true; state: CrmState }
  | { ok: false; error: string };

/**
 * Validates and migrates a parsed backup JSON (schemaVersion 1, 2, 3, 4 or 5) into CrmState v5.
 */
export function validateImportedState(raw: unknown): ImportValidationResult {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Файл не содержит JSON-объект состояния CRM.' };
  }
  const obj = raw as Record<string, unknown>;
  const ver = obj.schemaVersion;
  if (ver !== 1 && ver !== 2 && ver !== 3 && ver !== 4 && ver !== 5 && ver !== 6) {
    return {
      ok: false,
      error: `Неподдерживаемая версия файла бэкапа (schemaVersion: ${String(ver)}). Ожидается 1–6.`,
    };
  }

  const requiredArrays = [
    'bookings',
    'workOrders',
    'warehouse',
    'services',
    'clients',
    'staff',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      return { ok: false, error: `В файле отсутствует или повреждён массив «${key}».` };
    }
  }

  const defaults = buildDefaultSettings();
  const rawSettings = (obj.settings && typeof obj.settings === 'object'
    ? obj.settings
    : {}) as Partial<CrmState['settings']>;

  const rawBookings = (obj.bookings as CrmState['bookings']).map((b) => ({
    ...b,
    status: migrateLegacyStatus(b.status),
  }));

  const rawOrders: WorkOrder[] = (obj.workOrders as WorkOrder[]).map((wo) => ({
    ...wo,
    status: migrateLegacyStatus(wo.status),
    createdAt: wo.createdAt ?? wo.startDateTime,
    responsibleIds: Array.isArray(wo.responsibleIds) ? wo.responsibleIds : [],
    serviceDiscountType: wo.serviceDiscountType ?? 'pct',
    serviceDiscountValue: wo.serviceDiscountValue ?? wo.serviceDiscountPct ?? 0,
    productDiscountType: wo.productDiscountType ?? 'pct',
    productDiscountValue: wo.productDiscountValue ?? wo.productDiscountPct ?? 0,
    payments: Array.isArray(wo.payments) ? wo.payments : [],
    deductedItems: wo.deductedItems && typeof wo.deductedItems === 'object' ? wo.deductedItems : {},
    services: Array.isArray(wo.services) ? wo.services : [],
    products: Array.isArray(wo.products) ? wo.products : [],
    recommendations: Array.isArray(wo.recommendations) ? wo.recommendations : [],
    tasks: Array.isArray(wo.tasks) ? wo.tasks : [],
  }));

  const rawClients: ClientRecord[] = (obj.clients as ClientRecord[]).map((c) => ({
    ...c,
    kind: c.kind ?? inferCounterpartyKind(c),
    vehicles: Array.isArray(c.vehicles) ? c.vehicles : [],
  }));

  const rawSales: Sale[] = Array.isArray(obj.sales)
    ? (obj.sales as Sale[]).map((s) => ({
        ...s,
        lines: Array.isArray(s.lines) ? s.lines : [],
        deductedItems: s.deductedItems && typeof s.deductedItems === 'object' ? s.deductedItems : {},
      }))
    : [];

  const tasks: CrmTask[] = Array.isArray(obj.tasks)
    ? (obj.tasks as CrmTask[])
    : collectTasksFromOrders(rawOrders);

  const syncedOrders = mirrorTasksIntoOrders(rawOrders, tasks);
  const warehouse = obj.warehouse as WarehouseItem[];
  const receipts = Array.isArray(obj.receipts) ? (obj.receipts as StockReceipt[]) : [];

  const stockLots: StockLot[] =
    Array.isArray(obj.stockLots) && obj.stockLots.length > 0
      ? (obj.stockLots as StockLot[])
      : buildInitialStockLots(warehouse, receipts);

  const discountCards = Array.isArray(rawSettings.discountCards)
    ? rawSettings.discountCards.map((dc) => ({
        ...dc,
        serviceDiscountPct: dc.serviceDiscountPct ?? dc.discountPct ?? 0,
        productDiscountPct: dc.productDiscountPct ?? dc.discountPct ?? 0,
      }))
    : defaults.discountCards;

  const state: CrmState = {
    schemaVersion: 6,
    bookings: rawBookings,
    workOrders: syncedOrders,
    warehouse,
    services: obj.services as CrmState['services'],
    clients: rawClients,
    staff: obj.staff as CrmState['staff'],
    receipts,
    stockLots,
    adjustments: Array.isArray(obj.adjustments) ? (obj.adjustments as CrmState['adjustments']) : [],
    supplierOrders: Array.isArray(obj.supplierOrders) ? (obj.supplierOrders as CrmState['supplierOrders']) : [],
    sales: rawSales,
    customerOrders: Array.isArray(obj.customerOrders) ? (obj.customerOrders as CrmState['customerOrders']) : [],
    transfers: Array.isArray(obj.transfers) ? (obj.transfers as CrmState['transfers']) : [],
    salaryAccruals: Array.isArray(obj.salaryAccruals) ? (obj.salaryAccruals as CrmState['salaryAccruals']) : [],
    salaryPayouts: Array.isArray(obj.salaryPayouts) ? (obj.salaryPayouts as CrmState['salaryPayouts']) : [],
    timesheets: Array.isArray(obj.timesheets) ? (obj.timesheets as CrmState['timesheets']) : [],
    taskSettings: obj.taskSettings ? (obj.taskSettings as CrmState['taskSettings']) : undefined,
    warehouseCategories: Array.isArray(obj.warehouseCategories) ? (obj.warehouseCategories as string[]) : undefined,
    serviceCategories: Array.isArray(obj.serviceCategories) ? (obj.serviceCategories as string[]) : undefined,
    contractorCategories: Array.isArray(obj.contractorCategories) ? (obj.contractorCategories as string[]) : undefined,
    tasks,
    settings: migrateSettings({
      ...defaults,
      ...rawSettings,
      companyName: rawSettings.companyName || defaults.companyName,
      companyInn: rawSettings.companyInn || defaults.companyInn,
      companyAddress: rawSettings.companyAddress || defaults.companyAddress,
      companyPhone: rawSettings.companyPhone || defaults.companyPhone,
      posts: Array.isArray(rawSettings.posts) && rawSettings.posts.length > 0 ? rawSettings.posts : defaults.posts,
      statuses:
        Array.isArray(rawSettings.statuses) && rawSettings.statuses.length > 0
          ? rawSettings.statuses
          : defaults.statuses,
      adSources: Array.isArray(rawSettings.adSources) ? rawSettings.adSources : defaults.adSources,
      complexities: Array.isArray(rawSettings.complexities) ? rawSettings.complexities : defaults.complexities,
      discountCards,
      requiredFields: {
        ...defaults.requiredFields,
        ...(rawSettings.requiredFields ?? {}),
      },
      requiredFieldsMatrix: rawSettings.requiredFieldsMatrix ?? defaults.requiredFieldsMatrix,
      priceTypes: Array.isArray(rawSettings.priceTypes) && rawSettings.priceTypes.length > 0 ? rawSettings.priceTypes : defaults.priceTypes,
      markupRules: Array.isArray(rawSettings.markupRules) && rawSettings.markupRules.length > 0 ? rawSettings.markupRules : defaults.markupRules,
      warehouses: Array.isArray(rawSettings.warehouses) && rawSettings.warehouses.length > 0 ? rawSettings.warehouses : defaults.warehouses,
      rolePermissions: rawSettings.rolePermissions ?? defaults.rolePermissions,
      activeRoleId: rawSettings.activeRoleId ?? defaults.activeRoleId,
      calendarSettings: {
        ...defaults.calendarSettings!,
        ...(rawSettings.calendarSettings ?? {}),
      },
      saleStatuses: normalizeCatalog(rawSettings.saleStatuses, DEFAULT_SALE_STATUSES),
      customerOrderStatuses: normalizeCatalog(rawSettings.customerOrderStatuses, DEFAULT_CUSTOMER_ORDER_STATUSES),
      taskStatuses: normalizeCatalog(rawSettings.taskStatuses, DEFAULT_TASK_STATUSES),
      autoRecommendationRules:
        Array.isArray(rawSettings.autoRecommendationRules) && rawSettings.autoRecommendationRules.length > 0
          ? rawSettings.autoRecommendationRules
          : defaults.autoRecommendationRules,
    }),
  };

  return { ok: true, state };
}

export function exportBackupJson(state: CrmState): string {
  return serializeStateToJson(state);
}

export function parseAndValidateBackupJson(jsonText: string): ImportValidationResult {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    return validateImportedState(parsed);
  } catch {
    return { ok: false, error: 'Некорректный JSON-файл бэкапа.' };
  }
}
