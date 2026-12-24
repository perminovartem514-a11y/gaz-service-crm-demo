import {
  CrmSettings,
  RequiredFieldsSettings,
  StaffMember,
  StatusId,
  WorkOrder,
  formatRuDateTime,
  getStatusMeta,
  makeId,
} from '../types';
import { calcWorkOrderTotals } from './math';
import { escapeCsvCell } from './reports';

export type OrderColumnKey =
  | 'number'
  | 'createdAt'
  | 'startDateTime'
  | 'endDateTime'
  | 'post'
  | 'client'
  | 'vehicle'
  | 'vin'
  | 'mileage'
  | 'total'
  | 'paid'
  | 'status'
  | 'complexity'
  | 'adSource'
  | 'comment'
  | 'commentFull'
  | 'appealReason'
  | 'recommendations'
  | 'recommendationsFull'
  | 'phone'
  | 'duration'
  | 'responsible';

export interface OrderColumnDef {
  key: OrderColumnKey;
  label: string;
  defaultVisible: boolean;
  sortable: boolean;
}

export const ORDER_COLUMNS: OrderColumnDef[] = [
  { key: 'number', label: '№', defaultVisible: true, sortable: true },
  { key: 'createdAt', label: 'Дата создания', defaultVisible: false, sortable: true },
  { key: 'startDateTime', label: 'Дата начала работ', defaultVisible: true, sortable: true },
  { key: 'endDateTime', label: 'Дата окончания работ', defaultVisible: false, sortable: true },
  { key: 'post', label: 'Пост', defaultVisible: false, sortable: true },
  { key: 'client', label: 'Контрагент', defaultVisible: true, sortable: true },
  { key: 'vehicle', label: 'Авто', defaultVisible: true, sortable: true },
  { key: 'vin', label: 'VIN', defaultVisible: false, sortable: true },
  { key: 'mileage', label: 'Пробег', defaultVisible: false, sortable: true },
  { key: 'total', label: 'Сумма', defaultVisible: true, sortable: false },
  { key: 'paid', label: 'Оплачено', defaultVisible: true, sortable: true },
  { key: 'status', label: 'Статус', defaultVisible: true, sortable: true },
  { key: 'complexity', label: 'Сложность', defaultVisible: false, sortable: true },
  { key: 'adSource', label: 'Источники рекламы', defaultVisible: false, sortable: true },
  { key: 'comment', label: 'Комментарий', defaultVisible: true, sortable: true },
  { key: 'commentFull', label: 'Комментарий (полный)', defaultVisible: false, sortable: true },
  { key: 'appealReason', label: 'Причина обращения', defaultVisible: false, sortable: true },
  { key: 'recommendations', label: 'Рекомендации', defaultVisible: false, sortable: true },
  { key: 'recommendationsFull', label: 'Рекомендации (полный)', defaultVisible: false, sortable: true },
  { key: 'phone', label: 'Телефон', defaultVisible: false, sortable: true },
  { key: 'duration', label: 'Продолжительность', defaultVisible: false, sortable: true },
  { key: 'responsible', label: 'Ответственный', defaultVisible: false, sortable: true },
];

export const ORDERS_UI_STORAGE_KEY = 'gaz_service_crm_orders_ui_v3';

export interface OrdersUiPrefs {
  listColumns: Record<OrderColumnKey, boolean>;
  boardColumns: Record<string, boolean>;
}

export function buildDefaultListColumns(): Record<OrderColumnKey, boolean> {
  const res = {} as Record<OrderColumnKey, boolean>;
  for (const col of ORDER_COLUMNS) {
    res[col.key] = col.defaultVisible;
  }
  return res;
}

export function loadOrdersUiPrefs(statusIds: string[]): OrdersUiPrefs {
  const defaultList = buildDefaultListColumns();
  const defaultBoard: Record<string, boolean> = {};
  for (const id of statusIds) defaultBoard[id] = true;

  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { listColumns: defaultList, boardColumns: defaultBoard };
    }
    const raw = window.localStorage.getItem(ORDERS_UI_STORAGE_KEY);
    if (!raw) return { listColumns: defaultList, boardColumns: defaultBoard };
    const parsed = JSON.parse(raw) as Partial<OrdersUiPrefs>;
    const listColumns = { ...defaultList, ...(parsed.listColumns ?? {}) };
    const boardColumns = { ...defaultBoard, ...(parsed.boardColumns ?? {}) };
    return { listColumns, boardColumns };
  } catch {
    return { listColumns: defaultList, boardColumns: defaultBoard };
  }
}

export function saveOrdersUiPrefs(prefs: OrdersUiPrefs): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(ORDERS_UI_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

export interface OrderFilterParams {
  search: string;
  status: StatusId | 'all';
  responsibleId: string | 'all';
  dateFrom: string; // YYYY-MM-DD or ''
  dateTo: string;   // YYYY-MM-DD or ''
}

export function filterWorkOrders(orders: WorkOrder[], filters: OrderFilterParams): WorkOrder[] {
  const q = filters.search.trim().toLowerCase();
  return orders.filter((wo) => {
    if (filters.status !== 'all' && wo.status !== filters.status) return false;
    if (filters.responsibleId !== 'all') {
      const ids = wo.responsibleIds ?? [];
      if (!ids.includes(filters.responsibleId)) return false;
    }
    const startDate = (wo.startDateTime || '').slice(0, 10);
    if (filters.dateFrom && startDate && startDate < filters.dateFrom) return false;
    if (filters.dateTo && startDate && startDate > filters.dateTo) return false;
    if (q) {
      const hay = [
        wo.number,
        wo.clientName,
        wo.clientPhone,
        wo.vehicleModel,
        wo.vehiclePlate,
        wo.vehicleVin,
        wo.comment,
        wo.appealReason ?? '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function calcOrderDurationMinutes(startDateTime?: string, endDateTime?: string): number {
  if (!startDateTime || !endDateTime) return 0;
  const s = new Date(startDateTime).getTime();
  const e = new Date(endDateTime).getTime();
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) return 0;
  return Math.round((e - s) / 60000);
}

export function calcOrderDurationLabel(startDateTime?: string, endDateTime?: string): string {
  const mins = calcOrderDurationMinutes(startDateTime, endDateTime);
  if (mins <= 0) return '—';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} мин`;
  if (m === 0) return `${h} ч`;
  return `${h} ч ${m} мин`;
}

export function getResponsibleNames(wo: WorkOrder, staff: StaffMember[]): string {
  const ids = wo.responsibleIds ?? [];
  if (ids.length === 0) return '—';
  const names = ids
    .map((id) => staff.find((s) => s.id === id)?.name)
    .filter((n): n is string => Boolean(n));
  return names.length > 0 ? names.join(', ') : '—';
}

export function getRecommendationsJoined(wo: WorkOrder): string {
  const parts: string[] = [];
  if (wo.recommendationsText?.trim()) parts.push(wo.recommendationsText.trim());
  for (const r of wo.recommendations) {
    if (r.text.trim()) parts.push(r.text.trim());
  }
  return parts.join('; ');
}

export interface OrderFormatContext {
  settings: CrmSettings;
  staff: StaffMember[];
}

export function getOrderColumnText(
  wo: WorkOrder,
  col: OrderColumnKey,
  ctx: OrderFormatContext
): string {
  const t = calcWorkOrderTotals(wo);
  const postName = ctx.settings.posts.find((p) => p.id === wo.postId)?.name ?? `Пост №${wo.postId}`;
  const st = getStatusMeta(ctx.settings.statuses, wo.status);
  const recFull = getRecommendationsJoined(wo);

  switch (col) {
    case 'number':
      return wo.number;
    case 'createdAt':
      return formatRuDateTime(wo.createdAt || wo.startDateTime);
    case 'startDateTime':
      return formatRuDateTime(wo.startDateTime);
    case 'endDateTime':
      return formatRuDateTime(wo.endDateTime);
    case 'post':
      return postName;
    case 'client':
      return wo.clientName || 'Не указан';
    case 'vehicle':
      return wo.vehiclePlate
        ? `${wo.vehicleModel || 'Авто'} (${wo.vehiclePlate})`
        : wo.vehicleModel || '—';
    case 'vin':
      return wo.vehicleVin || '—';
    case 'mileage':
      return wo.mileage > 0 ? `${wo.mileage.toLocaleString('ru-RU')} км` : '—';
    case 'total':
      return String(t.grandTotal);
    case 'paid':
      return String(t.paidAmount);
    case 'status':
      return st.label;
    case 'complexity':
      return wo.complexity || '—';
    case 'adSource':
      return wo.adSource || '—';
    case 'comment':
      return wo.comment.length > 48 ? wo.comment.slice(0, 48) + '…' : wo.comment || '';
    case 'commentFull':
      return wo.comment || '';
    case 'appealReason':
      return wo.appealReason || '';
    case 'recommendations':
      return recFull.length > 48 ? recFull.slice(0, 48) + '…' : recFull;
    case 'recommendationsFull':
      return recFull;
    case 'phone':
      return wo.clientPhone || '—';
    case 'duration':
      return calcOrderDurationLabel(wo.startDateTime, wo.endDateTime);
    case 'responsible':
      return getResponsibleNames(wo, ctx.staff);
  }
}

export function sortWorkOrders(
  orders: WorkOrder[],
  sortCol: OrderColumnKey,
  sortDir: 'asc' | 'desc',
  ctx: OrderFormatContext
): WorkOrder[] {
  const dir = sortDir === 'asc' ? 1 : -1;
  return [...orders].sort((a, b) => {
    let cmp = 0;
    switch (sortCol) {
      case 'number': {
        const na = parseInt(a.number.replace(/\D/g, ''), 10) || 0;
        const nb = parseInt(b.number.replace(/\D/g, ''), 10) || 0;
        cmp = na - nb;
        break;
      }
      case 'createdAt':
        cmp = (a.createdAt || a.startDateTime).localeCompare(b.createdAt || b.startDateTime);
        break;
      case 'startDateTime':
        cmp = a.startDateTime.localeCompare(b.startDateTime);
        break;
      case 'endDateTime':
        cmp = a.endDateTime.localeCompare(b.endDateTime);
        break;
      case 'post':
        cmp = a.postId - b.postId;
        break;
      case 'mileage':
        cmp = a.mileage - b.mileage;
        break;
      case 'total':
        cmp = calcWorkOrderTotals(a).grandTotal - calcWorkOrderTotals(b).grandTotal;
        break;
      case 'paid':
        cmp = a.paidAmount - b.paidAmount;
        break;
      case 'duration':
        cmp =
          calcOrderDurationMinutes(a.startDateTime, a.endDateTime) -
          calcOrderDurationMinutes(b.startDateTime, b.endDateTime);
        break;
      default:
        cmp = getOrderColumnText(a, sortCol, ctx).localeCompare(
          getOrderColumnText(b, sortCol, ctx),
          'ru'
        );
        break;
    }
    return cmp * dir;
  });
}

export function duplicateWorkOrder(source: WorkOrder, nextNumber: string): WorkOrder {
  const nowIso = new Date().toISOString().slice(0, 16);
  return {
    ...source,
    id: makeId('wo'),
    number: nextNumber,
    bookingId: undefined,
    status: 'preliminary',
    createdAt: nowIso,
    paidAmount: 0,
    payments: [],
    services: source.services.map((s) => ({ ...s, id: makeId('wos') })),
    products: source.products.map((p) => ({ ...p, id: makeId('wop') })),
    recommendations: source.recommendations.map((r) => ({ ...r, id: makeId('rec'), done: false })),
    tasks: source.tasks.map((t) => ({ ...t, id: makeId('tsk'), done: false, status: 'Новая' })),
    deductedItems: {},
  };
}

export function exportOrdersCsv(
  orders: WorkOrder[],
  visibleCols: OrderColumnKey[],
  ctx: OrderFormatContext
): string {
  const cols = ORDER_COLUMNS.filter((c) => visibleCols.includes(c.key));
  const header = cols.map((c) => escapeCsvCell(c.label)).join(';');
  const rows = orders.map((wo) =>
    cols
      .map((c) => {
        const val = getOrderColumnText(wo, c.key, ctx);
        return escapeCsvCell(val);
      })
      .join(';')
  );
  return '\uFEFF' + [header, ...rows].join('\r\n');
}

export function validateWorkOrderRequired(
  order: WorkOrder,
  required: RequiredFieldsSettings
): string[] {
  const errors: string[] = [];
  if (required.clientName && !order.clientName.trim()) errors.push('ФИО контрагента');
  if (required.clientPhone && !order.clientPhone.trim()) errors.push('Телефон');
  if (required.vehicleModel && !order.vehicleModel.trim()) errors.push('Марка и модель авто');
  if (required.vehiclePlate && !order.vehiclePlate.trim()) errors.push('Гос. номер');
  if (required.postId && !order.postId) errors.push('Пост');
  if (required.mileage && (!order.mileage || order.mileage <= 0)) errors.push('Пробег');
  if (required.appealReason && !order.appealReason?.trim()) errors.push('Причина обращения');
  return errors;
}
