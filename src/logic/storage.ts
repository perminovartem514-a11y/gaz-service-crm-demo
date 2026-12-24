import { CrmState, StatusId, buildDefaultSettings } from '../types';

export const CRM_STORAGE_KEY = 'gaz_service_crm_demo_v3';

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
    if (!raw) return fallback();
    const res = parseAndValidateBackupJson(raw);
    if (res.ok) return res.state;
  } catch {
    // fall back to demo data
  }
  return fallback();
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
  if (obj.schemaVersion !== 3 && obj.schemaVersion !== 2) {
    return {
      ok: false,
      error: `Неподдерживаемая версия схемы бэкапа: ${String(obj.schemaVersion ?? 'не указана')} (ожидается 3).`,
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
  const workOrders = (obj.workOrders as CrmState['workOrders']).map((w) =>
    isLegacy ? { ...w, status: migrateLegacyStatus(w.status) } : w
  );

  const state: CrmState = {
    schemaVersion: 3,
    bookings,
    workOrders,
    warehouse: obj.warehouse as CrmState['warehouse'],
    services: obj.services as CrmState['services'],
    clients: obj.clients as CrmState['clients'],
    staff: obj.staff as CrmState['staff'],
    receipts: obj.receipts as CrmState['receipts'],
    adjustments: obj.adjustments as CrmState['adjustments'],
    supplierOrders: obj.supplierOrders as CrmState['supplierOrders'],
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
