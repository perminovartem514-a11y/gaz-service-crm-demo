import { STATUSES, StatusMeta } from '../types';
import { COMPLETED_STATUS_IDS } from './settings';
import { NON_DEDUCTING_STATUSES } from './inventory';

export type StatusKind = 'orders' | 'sales' | 'customerOrders' | 'tasks';

export interface CatalogStatus {
  id: string;
  label: string;
  color: string;
}

export const CONFIGURE_STATUSES_VALUE = '__configure_statuses__';

export const DEFAULT_SALE_STATUSES: CatalogStatus[] = [
  { id: 'draft', label: 'Черновик', color: '#64748b' },
  { id: 'shipped', label: 'Отгружено', color: '#16a34a' },
  { id: 'cancelled', label: 'Отменено', color: '#dc2626' },
];

export const DEFAULT_CUSTOMER_ORDER_STATUSES: CatalogStatus[] = [
  { id: 'new', label: 'Новый', color: '#2563eb' },
  { id: 'ordered', label: 'Заказан', color: '#0891b2' },
  { id: 'ready', label: 'Готов к выдаче', color: '#d97706' },
  { id: 'shipped', label: 'Отгружен', color: '#16a34a' },
  { id: 'cancelled', label: 'Отменён', color: '#dc2626' },
];

export const DEFAULT_TASK_STATUSES: CatalogStatus[] = [
  { id: 'Новая', label: 'Новая', color: '#2563eb' },
  { id: 'В работе', label: 'В работе', color: '#d97706' },
  { id: 'Выполнена', label: 'Выполнена', color: '#16a34a' },
];

const SYSTEM_SALE = new Set(['shipped']);
const SYSTEM_CUSTOMER_ORDER = new Set(['shipped', 'cancelled']);
const SYSTEM_TASK = new Set(['Выполнена']);

export function isSystemStatus(kind: StatusKind, id: string): boolean {
  if (kind === 'orders') {
    return (
      STATUSES.some((s) => s.id === id) ||
      COMPLETED_STATUS_IDS.has(id) ||
      NON_DEDUCTING_STATUSES.has(id)
    );
  }
  if (kind === 'sales') return SYSTEM_SALE.has(id);
  if (kind === 'customerOrders') return SYSTEM_CUSTOMER_ORDER.has(id);
  return SYSTEM_TASK.has(id);
}

export function systemStatusReason(kind: StatusKind, id: string): string | null {
  if (!isSystemStatus(kind, id)) return null;
  if (kind === 'orders') {
    if (COMPLETED_STATUS_IDS.has(id)) {
      return 'Системный статус: от него зависят отчёты и обязательные поля завершённого заказ-наряда. Можно переименовать и сменить цвет, удалить нельзя.';
    }
    if (NON_DEDUCTING_STATUSES.has(id)) {
      return 'Системный статус: в нём запчасти не списываются со склада. Можно переименовать и сменить цвет, удалить нельзя.';
    }
    return 'Системный статус заказ-наряда. Можно переименовать и сменить цвет, удалить нельзя.';
  }
  if (kind === 'sales') {
    return 'Системный статус: при нём списывается склад и считается выручка. Можно переименовать и сменить цвет, удалить нельзя.';
  }
  if (kind === 'customerOrders') {
    return 'Системный статус заказа клиента: от него зависят отчёты и отгрузка. Можно переименовать и сменить цвет, удалить нельзя.';
  }
  return 'Системный статус: по нему задача считается выполненной. Можно переименовать и сменить цвет, удалить нельзя.';
}

export function normalizeCatalog(list: CatalogStatus[] | undefined, defaults: CatalogStatus[]): CatalogStatus[] {
  if (!Array.isArray(list) || list.length === 0) return defaults.map((s) => ({ ...s }));
  const seen = new Set<string>();
  const out: CatalogStatus[] = [];
  for (const item of list) {
    if (!item || typeof item.id !== 'string' || !item.id || seen.has(item.id)) continue;
    const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : item.id;
    const color = typeof item.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(item.color) ? item.color : '#64748b';
    seen.add(item.id);
    out.push({ id: item.id, label, color });
  }
  return out.length > 0 ? out : defaults.map((s) => ({ ...s }));
}

export function validateStatusLabel(list: { id: string; label: string }[], label: string, exceptId?: string): string | null {
  const name = label.trim();
  if (!name) return 'Введите название статуса';
  if (name.length > 80) return 'Название не длиннее 80 символов';
  const dup = list.some((s) => s.id !== exceptId && s.label.trim().toLowerCase() === name.toLowerCase());
  if (dup) return 'Статус с таким названием уже есть';
  return null;
}

export function moveStatus<T extends { id: string }>(list: T[], id: string, dir: -1 | 1): T[] {
  const index = list.findIndex((s) => s.id === id);
  const next = index + dir;
  if (index < 0 || next < 0 || next >= list.length) return list;
  const copy = list.slice();
  const current = copy[index];
  const swap = copy[next];
  if (!current || !swap) return list;
  copy[index] = swap;
  copy[next] = current;
  return copy;
}

export function deleteBlockReason(kind: StatusKind, list: { id: string }[], id: string): string | null {
  if (!list.some((s) => s.id === id)) return 'Статус не найден';
  if (list.length <= 1) return 'Нельзя удалить последний статус';
  const system = systemStatusReason(kind, id);
  if (system) return system;
  return null;
}

export function reassignStatus<T extends { status: string }>(items: T[], from: string, to: string): { items: T[]; moved: number } {
  let moved = 0;
  const next = items.map((item) => {
    if (item.status !== from) return item;
    moved += 1;
    return { ...item, status: to };
  });
  return { items: next, moved };
}

export function softBgFromColor(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#f1f5f9';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * 0.86);
  const toHex = (c: number) => mix(c).toString(16).padStart(2, '0');
  return '#' + toHex(r) + toHex(g) + toHex(b);
}

export function applyStatusAppearance(status: StatusMeta, label: string, color: string): StatusMeta {
  const name = label.trim();
  return {
    ...status,
    label: name,
    shortLabel: name.length > 22 ? name.slice(0, 22) + '…' : name,
    color,
    hoverColor: color,
    softBg: softBgFromColor(color),
  };
}

export function catalogLabel(list: CatalogStatus[], id: string): string {
  return list.find((s) => s.id === id)?.label ?? id;
}

export function catalogColor(list: CatalogStatus[], id: string): string {
  return list.find((s) => s.id === id)?.color ?? '#64748b';
}
