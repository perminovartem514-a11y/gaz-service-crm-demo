import {
  CUSTOMER_ORDER_STATUS_LABELS,
  ClientRecord,
  CounterpartyKind,
  CustomerOrder,
  CustomerOrderStatus,
  Sale,
  SaleLine,
  SaleStatus,
  SALE_KIND_LABELS,
  SALE_STATUS_LABELS,
  WarehouseItem,
  makeId,
} from '../types';
import { allocateDocNumber } from './appSettings';
import { clampNonNegative, clampPct, roundMoney, roundQty } from './math';
import { escapeCsvCell } from './reports';

export interface SaleTotals {
  subtotal: number;
  discountRub: number;
  total: number;
  qty: number;
  positions: number;
}

export function calcSaleLineTotal(line: Pick<SaleLine, 'qty' | 'price' | 'discountPct'>): number {
  const qty = clampNonNegative(line.qty);
  const price = clampNonNegative(line.price);
  const disc = clampPct(line.discountPct);
  return roundMoney(qty * price * (1 - disc / 100));
}

export function calcSaleTotals(sale: Pick<Sale, 'lines' | 'discountPct'>): SaleTotals {
  const subtotal = roundMoney(sale.lines.reduce((sum, l) => sum + calcSaleLineTotal(l), 0));
  const pct = clampPct(sale.discountPct);
  const discountRub = roundMoney(subtotal * (pct / 100));
  const total = roundMoney(Math.max(0, subtotal - discountRub));
  const qty = roundQty(sale.lines.reduce((sum, l) => sum + clampNonNegative(l.qty), 0));
  return { subtotal, discountRub, total, qty, positions: sale.lines.length };
}

export function nextSaleNumber(sales: Sale[]): string {
  const max = sales.reduce((m, s) => {
    const n = parseInt(s.number.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 1000);
  return `П-${max + 1}`;
}

export function createEmptySale(sales: Sale[], now: Date = new Date(), settings?: import("../types").CrmSettings): Sale {
  const pad = (n: number) => String(n).padStart(2, '0');
  const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return {
    id: makeId('sale'),
    number: settings?.numbering?.sale ? allocateDocNumber(sales.map((x) => x.number), settings.numbering.sale).number : nextSaleNumber(sales),
    date,
    status: 'draft',
    kind: 'retail',
    clientName: '',
    lines: [],
    discountPct: 0,
    comment: '',
    deductedItems: {},
  };
}

export function makeSaleLine(item: WarehouseItem, kind: Sale['kind']): SaleLine {
  const price = kind === 'wholesale' ? roundMoney(item.salePrice * 0.9) : item.salePrice;
  return {
    id: makeId('sl'),
    itemId: item.id,
    name: item.name,
    oem: item.oem,
    unit: item.unit,
    qty: 1,
    price,
    discountPct: 0,
  };
}

/** Stock is deducted only for shipped sales. */
export function getSaleDeductionMap(sale: Pick<Sale, 'status' | 'lines'>): Record<string, number> {
  if (sale.status !== 'shipped') return {};
  const map: Record<string, number> = {};
  for (const line of sale.lines) {
    const qty = roundQty(clampNonNegative(line.qty));
    if (!line.itemId || qty <= 0) continue;
    map[line.itemId] = roundQty((map[line.itemId] ?? 0) + qty);
  }
  return map;
}

export interface SaleStockResult {
  warehouse: WarehouseItem[];
  deductedItems: Record<string, number>;
  changes: { itemId: string; delta: number }[];
}

/**
 * Idempotently moves warehouse stock from the previously deducted map to the
 * target map of the next sale state. delta > 0 means stock decreased.
 */
export function applySaleStockDelta(
  warehouse: WarehouseItem[],
  prevDeducted: Record<string, number>,
  nextSale: Pick<Sale, 'status' | 'lines'> | null
): SaleStockResult {
  const target = nextSale ? getSaleDeductionMap(nextSale) : {};
  const ids = new Set([...Object.keys(prevDeducted ?? {}), ...Object.keys(target)]);
  const changes: { itemId: string; delta: number }[] = [];
  let next = warehouse;
  for (const itemId of ids) {
    const before = roundQty(prevDeducted?.[itemId] ?? 0);
    const after = roundQty(target[itemId] ?? 0);
    const delta = roundQty(after - before);
    if (delta === 0) continue;
    changes.push({ itemId, delta });
    next = next.map((w) => (w.id === itemId ? { ...w, stockQty: roundQty(w.stockQty - delta) } : w));
  }
  return { warehouse: next, deductedItems: target, changes };
}

export interface SaleFilter {
  search: string;
  status: SaleStatus | 'all';
  kind: Sale['kind'] | 'all';
  dateFrom: string;
  dateTo: string;
}

export function filterSales(sales: Sale[], f: SaleFilter, clients: ClientRecord[] = []): Sale[] {
  const q = f.search.trim().toLowerCase();
  return sales.filter((s) => {
    if (f.status !== 'all' && s.status !== f.status) return false;
    if (f.kind !== 'all' && s.kind !== f.kind) return false;
    const day = s.date.slice(0, 10);
    if (f.dateFrom && day < f.dateFrom) return false;
    if (f.dateTo && day > f.dateTo) return false;
    if (q) {
      const client = clients.find((c) => c.id === s.clientId);
      const hay = [
        s.number,
        s.clientName,
        client?.name ?? '',
        client?.phone ?? '',
        client?.inn ?? '',
        s.comment,
        ...s.lines.map((l) => `${l.name} ${l.oem}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function exportSalesCsv(sales: Sale[]): string {
  const header = [
    '№',
    'Дата',
    'Статус',
    'Тип',
    'Контрагент',
    'Позиций',
    'Кол-во',
    'Сумма без скидки (₽)',
    'Скидка (₽)',
    'Итого (₽)',
    'Комментарий',
  ];
  const rows = sales.map((s) => {
    const t = calcSaleTotals(s);
    return [
      s.number,
      s.date.replace('T', ' '),
      SALE_STATUS_LABELS[s.status],
      SALE_KIND_LABELS[s.kind],
      s.clientName || 'Розничный покупатель',
      t.positions,
      t.qty,
      t.subtotal,
      t.discountRub,
      t.total,
      s.comment,
    ]
      .map(escapeCsvCell)
      .join(';');
  });
  return '\uFEFF' + [header.map(escapeCsvCell).join(';'), ...rows].join('\r\n');
}

export function inferCounterpartyKind(client: Pick<ClientRecord, 'name' | 'kind'>): CounterpartyKind {
  if (client.kind === 'person' || client.kind === 'company') return client.kind;
  const n = client.name.trim();
  if (/^(ООО|ОАО|ЗАО|ПАО|АО|ИП|ТК|НКО|АНО)\b/i.test(n) || /[«"]/.test(n)) return 'company';
  return 'person';
}

export const COUNTERPARTY_KIND_LABELS: Record<CounterpartyKind, string> = {
  person: 'Физлицо',
  company: 'Юрлицо',
};

export function nextCustomerOrderNumber(orders: CustomerOrder[]): string {
  const max = orders.reduce((m, o) => {
    const n = parseInt(o.number.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 2000);
  return `ЗК-${max + 1}`;
}

export function createEmptyCustomerOrder(orders: CustomerOrder[], now: Date = new Date(), settings?: import("../types").CrmSettings): CustomerOrder {
  const pad = (n: number) => String(n).padStart(2, '0');
  const createdAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const delivery = new Date(now.getTime() + 3 * 86400_000);
  const deliveryDate = `${delivery.getFullYear()}-${pad(delivery.getMonth() + 1)}-${pad(delivery.getDate())}`;
  return {
    id: makeId('co'),
    number: settings?.numbering?.customerOrder ? allocateDocNumber(orders.map((x) => x.number), settings.numbering.customerOrder).number : nextCustomerOrderNumber(orders),
    createdAt,
    deliveryDate,
    clientName: '',
    phone: '',
    lines: [],
    discountPct: 0,
    status: 'new',
    comment: '',
  };
}

export function filterCustomerOrders(
  orders: CustomerOrder[],
  search: string,
  status: CustomerOrderStatus | 'all'
): CustomerOrder[] {
  const q = search.trim().toLowerCase();
  return orders.filter((o) => {
    if (status !== 'all' && o.status !== status) return false;
    if (q) {
      const hay = [
        o.number,
        o.clientName,
        o.phone,
        o.comment,
        ...o.lines.map((l) => `${l.name} ${l.oem}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function exportCustomerOrdersCsv(orders: CustomerOrder[]): string {
  const header = ['№', 'Дата создания', 'Дата поставки', 'Контрагент', 'Телефон', 'Сумма (₽)', 'Статус', 'Комментарий'];
  const rows = orders.map((o) => {
    const t = calcSaleTotals(o);
    return [
      o.number,
      o.createdAt.replace('T', ' '),
      o.deliveryDate,
      o.clientName || '—',
      o.phone || '—',
      t.total,
      CUSTOMER_ORDER_STATUS_LABELS[o.status],
      o.comment,
    ]
      .map(escapeCsvCell)
      .join(';');
  });
  return '\uFEFF' + [header.map(escapeCsvCell).join(';'), ...rows].join('\r\n');
}
