import { ClientRecord, CrmState, CrmTask, Sale, StatusId, WorkOrder, buildDefaultSettings } from '../types';
import { collectTasksFromOrders, mirrorTasksIntoOrders } from './tasks';
import { inferCounterpartyKind } from './sales';

export const CRM_STORAGE_KEY = 'gaz_service_crm_demo_v4';
/** Previous schema key (v3). Read once for migration, never deleted. */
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
    const raw = storage.getItem(CRM_STORAGE_KEY);
    if (raw) {
      const res = parseAndValidateBackupJson(raw);
      if (res.ok) return res.state;
    }
    // Migrate v3 data saved by the previous demo version.
    const legacy = storage.getItem(CRM_STORAGE_KEY_V3);
    if (legacy) {
      const res = parseAndValidateBackupJson(legacy);
      if (res.ok) {
        const migrated = seedMissingSections(res.state, fallback);
        saveStateToStorage(migrated, storage);
        return migrated;
      }
    }
  } catch {
    // fall back to demo data
  }
  return fallback();
}

/**
 * When migrating from v3 the new sections have no data yet. If the migrated
 * state has no sales / standalone tasks, seed the demo ones so the new
 * sections are not empty. Existing user data is preserved.
 */
function seedMissingSections(state: CrmState, fallback: () => CrmState): CrmState {
  const demo = fallback();
  const sales = state.sales.length > 0 ? state.sales : demo.sales;
  const hasStandalone = state.tasks.some((t) => !t.workOrderId);
  const tasks = hasStandalone ? state.tasks : [...state.tasks, ...demo.tasks.filter((t) => !t.workOrderId)];
  return { ...state, sales, tasks, workOrders: mirrorTasksIntoOrders(state.workOrders, tasks) };
}

function getBrowserStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function exportBackupJson(state: CrmState): string {
  return JSON.stringify(
    {
      ...state,
      exportedAt: new Date().toISOString(),
    },
    null,
    2
  );
}

export type BackupParseResult =
  | { ok: true; state: CrmState }
  | { ok: false; error: string };

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function normalizeClients(raw: unknown[]): ClientRecord[] {
  return (raw as ClientRecord[]).map((c) => ({
    ...c,
    vehicles: Array.isArray(c.vehicles) ? c.vehicles : [],
    kind: inferCounterpartyKind({ name: String(c.name ?? ''), kind: c.kind }),
  }));
}

function normalizeSales(raw: unknown): Sale[] {
  if (!Array.isArray(raw)) return [];
  return (raw as Sale[])
    .filter((s) => isRecord(s) && typeof s.id === 'string')
    .map((s) => ({
      ...s,
      status: s.status === 'shipped' || s.status === 'cancelled' ? s.status : 'draft',
      kind: s.kind === 'wholesale' ? 'wholesale' : 'retail',
      lines: Array.isArray(s.lines) ? s.lines : [],
      discountPct: Number(s.discountPct) || 0,
      comment: typeof s.comment === 'string' ? s.comment : '',
      deductedItems: isRecord(s.deductedItems) ? (s.deductedItems as Record<string, number>) : {},
    }));
}

function normalizeTasks(raw: unknown, orders: WorkOrder[]): CrmTask[] {
  if (!Array.isArray(raw)) return collectTasksFromOrders(orders);
  return (raw as CrmTask[])
    .filter((t) => isRecord(t) && typeof t.id === 'string')
    .map((t) => {
      const status = t.status === 'В работе' || t.status === 'Выполнена' ? t.status : 'Новая';
      const done = Boolean(t.done) || status === 'Выполнена';
      return {
        ...t,
        title: typeof t.title === 'string' ? t.title : '',
        assigneeId: typeof t.assigneeId === 'string' ? t.assigneeId : '',
        assigneeName: typeof t.assigneeName === 'string' ? t.assigneeName : '',
        status: done ? 'Выполнена' : status,
        done,
        priority: t.priority === 'low' || t.priority === 'high' ? t.priority : 'normal',
        createdAt: typeof t.createdAt === 'string' ? t.createdAt : '',
      };
    });
}

export function parseAndValidateBackupJson(raw: string): BackupParseResult {
  if (!raw || typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, error: 'Файл пустой.' };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Некорректный JSON: файл повреждён или имеет неверный формат.' };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Ожидается JSON-объект бэкапа CRM.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.schemaVersion !== 4 && obj.schemaVersion !== 3 && obj.schemaVersion !== 2) {
    return {
      ok: false,
      error: `Неподдерживаемая версия схемы бэкапа: ${String(obj.schemaVersion ?? 'не указана')} (ожидается 4).`,
    };
  }

  const requiredArrays = [
    'bookings',
    'workOrders',
    'warehouse',
    'services',
    'clients',
    'staff',
    'receipts',
    'adjustments',
    'supplierOrders',
  ] as const;

  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      return { ok: false, error: `Повреждённая структура бэкапа: отсутствует массив "${key}".` };
    }
  }

  const defaults = buildDefaultSettings();
  const rawSettings = (obj.settings && typeof obj.settings === 'object'
    ? (obj.settings as Partial<CrmState['settings']>)
    : {}) as Partial<CrmState['settings']>;

  const isLegacy = obj.schemaVersion === 2;
  const bookings = (obj.bookings as CrmState['bookings']).map((b) =>
    isLegacy ? { ...b, status: migrateLegacyStatus(b.status) } : b
  );
  let workOrders = (obj.workOrders as CrmState['workOrders']).map((w) => ({
    ...(isLegacy ? { ...w, status: migrateLegacyStatus(w.status) } : w),
    tasks: Array.isArray(w.tasks) ? w.tasks : [],
  }));

  const tasks = normalizeTasks(obj.schemaVersion === 4 ? obj.tasks : undefined, workOrders);
  workOrders = mirrorTasksIntoOrders(workOrders, tasks);

  const state: CrmState = {
    schemaVersion: 4,
    bookings,
    workOrders,
    warehouse: obj.warehouse as CrmState['warehouse'],
    services: obj.services as CrmState['services'],
    clients: normalizeClients(obj.clients as unknown[]),
    staff: obj.staff as CrmState['staff'],
    receipts: obj.receipts as CrmState['receipts'],
    adjustments: obj.adjustments as CrmState['adjustments'],
    supplierOrders: obj.supplierOrders as CrmState['supplierOrders'],
    sales: normalizeSales(obj.schemaVersion === 4 ? obj.sales : []),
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
    settings: {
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
      discountCards: Array.isArray(rawSettings.discountCards) ? rawSettings.discountCards : defaults.discountCards,
      requiredFields: {
        ...defaults.requiredFields,
        ...(rawSettings.requiredFields ?? {}),
      },
    },
  };

  return { ok: true, state };
}
