import {
  CrmSettings,
  CustomerOrder,
  Sale,
  ServiceItem,
  StaffMember,
  SupplierOrder,
  WarehouseItem,
  WorkOrder,
} from '../types';
import { calcLineTotal, calcWorkOrderTotals, clampNonNegative, clampPct, roundMoney, roundQty } from './math';
import { calcOrderSalaryBreakdown } from './salary';
import { isCompletedStatus } from './settings';

export interface RequiredOrderRow {
  itemId: string;
  name: string;
  oem: string;
  manufacturer?: string;
  unit: string;
  stockQty: number;
  demandQty: number;
  minStock: number;
  orderedQty?: number;
  toOrderQty: number;
  purchasePrice: number;
  estimatedCost: number;
}

/**
 * Exact Splus «Требуется заказать» formula:
 * Требуется = max(0, Заявки + max(0, Мин. остаток − На складе) − Заказано)
 *
 * Заявки = не списанные позиции в открытых заказ-нарядах + активных заказах клиентов.
 * Заказано = позиции в заказах поставщикам со статусом 'ordered' («Заказано»).
 */
export function calcRequiredOrders(
  warehouse: WarehouseItem[],
  workOrders: WorkOrder[],
  includeAllWithMin = false,
  supplierOrders: SupplierOrder[] = [],
  customerOrders: CustomerOrder[] = []
): RequiredOrderRow[] {
  const demandByItem = new Map<string, number>();

  for (const wo of workOrders) {
    if (isCompletedStatus(wo.status)) continue;
    const orderItemTotals = new Map<string, number>();
    for (const line of wo.products) {
      if (!line.itemId || line.stockGroup === 'client') continue;
      const q = roundQty(clampNonNegative(line.qty));
      if (q <= 0) continue;
      orderItemTotals.set(line.itemId, roundQty((orderItemTotals.get(line.itemId) ?? 0) + q));
    }
    for (const [itemId, totalRequested] of orderItemTotals.entries()) {
      const alreadyDeducted = roundQty(clampNonNegative(wo.deductedItems?.[itemId] ?? 0));
      const pendingDemand = roundQty(clampNonNegative(totalRequested - alreadyDeducted));
      if (pendingDemand > 0) {
        demandByItem.set(itemId, roundQty((demandByItem.get(itemId) ?? 0) + pendingDemand));
      }
    }
  }

  for (const co of customerOrders) {
    if (co.status === 'shipped' || co.status === 'cancelled') continue;
    for (const line of co.lines) {
      if (!line.itemId) continue;
      const q = roundQty(clampNonNegative(line.qty));
      if (q > 0) {
        demandByItem.set(line.itemId, roundQty((demandByItem.get(line.itemId) ?? 0) + q));
      }
    }
  }

  const orderedByItem = new Map<string, number>();
  for (const so of supplierOrders) {
    if (so.status !== 'ordered') continue;
    const q = roundQty(clampNonNegative(so.qty));
    if (q > 0) {
      orderedByItem.set(so.itemId, roundQty((orderedByItem.get(so.itemId) ?? 0) + q));
    }
  }

  const rows: RequiredOrderRow[] = [];

  for (const item of warehouse) {
    if (item.deleted) continue;
    const stockQty = roundQty(clampNonNegative(item.stockQty));
    const minStock = roundQty(clampNonNegative(item.minStock));
    const demandQty = roundQty(demandByItem.get(item.id) ?? 0);
    const orderedQty = roundQty(orderedByItem.get(item.id) ?? 0);
    // Exact Splus formula: Заявки + max(0, Мин. остаток − На складе) − Заказано
    const minShortfall = roundQty(clampNonNegative(minStock - stockQty));
    const toOrderQty = roundQty(clampNonNegative(demandQty + minShortfall - orderedQty));

    if (toOrderQty > 0 || (includeAllWithMin && (minStock > 0 || demandQty > 0 || orderedQty > 0))) {
      rows.push({
        itemId: item.id,
        name: item.name,
        oem: item.oem,
        manufacturer: item.manufacturer || '—',
        unit: item.unit,
        stockQty,
        demandQty,
        minStock,
        orderedQty,
        toOrderQty,
        purchasePrice: roundMoney(clampNonNegative(item.purchasePrice)),
        estimatedCost: roundMoney(toOrderQty * clampNonNegative(item.purchasePrice)),
      });
    }
  }

  return rows.sort((a, b) => b.toOrderQty - a.toOrderQty || a.name.localeCompare(b.name, 'ru'));
}

export interface GrossProfitRow {
  docId: string;
  docType: 'workOrder' | 'sale';
  docLabel: string;
  date: string;
  clientName: string;
  vehicle: string;
  responsibleIds: string[];
  revenueWithDiscount: number;
  goodsCostFifo: number;
  consumablesCost: number;
  executorsPay: number;
  responsiblesPay: number;
  grossProfit: number;
  marginPct: number;
}

export interface GrossProfitSummary {
  rows: GrossProfitRow[];
  totalRevenue: number;
  totalGoodsCostFifo: number;
  totalConsumablesCost: number;
  totalExecutorsPay: number;
  totalResponsiblesPay: number;
  totalGrossProfit: number;
  marginPct: number;
}

/**
 * Exact Splus «Валовая прибыль» formula per document:
 * Прибыль = Сумма со скидкой − себестоимость товаров (FIFO) − себестоимость расходников − зарплата исполнителей − зарплата приёмщиков
 */
export function calcGrossProfitReport(
  workOrders: WorkOrder[],
  sales: Sale[],
  warehouse: WarehouseItem[],
  services: ServiceItem[],
  staff: StaffMember[],
  settings: CrmSettings
): GrossProfitSummary {
  const whMap = new Map(warehouse.map((w) => [w.id, w]));
  const rows: GrossProfitRow[] = [];

  for (const wo of workOrders) {
    const totals = calcWorkOrderTotals(wo);
    const goodsLines = wo.products.filter((p) => p.source !== 'consumable' && p.stockGroup !== 'client');
    const consLines = wo.products.filter((p) => p.source === 'consumable');

    const goodsCostFifo = roundMoney(
      goodsLines.reduce((sum, line) => {
        if (typeof line.fifoCostTotal === 'number') return sum + line.fifoCostTotal;
        const fifoRecorded = wo.fifoCogsByItem?.[line.itemId];
        if (typeof fifoRecorded === 'number' && goodsLines.filter((g) => g.itemId === line.itemId).length === 1) {
          return sum + fifoRecorded;
        }
        const unitCost = line.purchasePrice || whMap.get(line.itemId)?.purchasePrice || 0;
        return sum + roundMoney(clampNonNegative(line.qty) * clampNonNegative(unitCost));
      }, 0)
    );

    const consumablesCost = roundMoney(
      consLines.reduce((sum, line) => {
        if (typeof line.fifoCostTotal === 'number') return sum + line.fifoCostTotal;
        const unitCost = line.purchasePrice || whMap.get(line.itemId)?.purchasePrice || 0;
        return sum + roundMoney(clampNonNegative(line.qty) * clampNonNegative(unitCost));
      }, 0)
    );

    const sal = calcOrderSalaryBreakdown(wo, services, staff, settings, goodsCostFifo, consumablesCost);
    const grossProfit = roundMoney(
      totals.grandTotal -
        goodsCostFifo -
        consumablesCost -
        sal.executorsPayTotal -
        sal.responsiblesPayTotal
    );

    rows.push({
      docId: wo.id,
      docType: 'workOrder',
      docLabel: `ЗН №${wo.number}`,
      date: wo.startDateTime.slice(0, 10),
      clientName: wo.clientName,
      vehicle: `${wo.vehicleModel}${wo.vehiclePlate ? ` (${wo.vehiclePlate})` : ''}`,
      responsibleIds: wo.responsibleIds ?? [],
      revenueWithDiscount: totals.grandTotal,
      goodsCostFifo,
      consumablesCost,
      executorsPay: sal.executorsPayTotal,
      responsiblesPay: sal.responsiblesPayTotal,
      grossProfit,
      marginPct: totals.grandTotal > 0 ? roundMoney((grossProfit / totals.grandTotal) * 100) : 0,
    });
  }

  for (const sale of sales) {
    if (sale.status !== 'shipped') continue;
    const sub = sale.lines.reduce((s, l) => s + calcLineTotal(l.qty, l.price, l.discountPct), 0);
    const rev = roundMoney(sub * (1 - clampPct(sale.discountPct) / 100));
    const goodsCostFifo = roundMoney(
      sale.lines.reduce((sum, l) => {
        const rec = sale.fifoCogsByItem?.[l.itemId];
        if (typeof rec === 'number' && sale.lines.filter((x) => x.itemId === l.itemId).length === 1) {
          return sum + rec;
        }
        const unitCost = whMap.get(l.itemId)?.purchasePrice ?? 0;
        return sum + roundMoney(clampNonNegative(l.qty) * clampNonNegative(unitCost));
      }, 0)
    );
    const grossProfit = roundMoney(rev - goodsCostFifo);
    rows.push({
      docId: sale.id,
      docType: 'sale',
      docLabel: `Отгрузка №${sale.number}`,
      date: sale.date.slice(0, 10),
      clientName: sale.clientName,
      vehicle: '—',
      responsibleIds: [],
      revenueWithDiscount: rev,
      goodsCostFifo,
      consumablesCost: 0,
      executorsPay: 0,
      responsiblesPay: 0,
      grossProfit,
      marginPct: rev > 0 ? roundMoney((grossProfit / rev) * 100) : 0,
    });
  }

  rows.sort((a, b) => b.date.localeCompare(a.date));

  const totalRevenue = roundMoney(rows.reduce((s, r) => s + r.revenueWithDiscount, 0));
  const totalGoodsCostFifo = roundMoney(rows.reduce((s, r) => s + r.goodsCostFifo, 0));
  const totalConsumablesCost = roundMoney(rows.reduce((s, r) => s + r.consumablesCost, 0));
  const totalExecutorsPay = roundMoney(rows.reduce((s, r) => s + r.executorsPay, 0));
  const totalResponsiblesPay = roundMoney(rows.reduce((s, r) => s + r.responsiblesPay, 0));
  const totalGrossProfit = roundMoney(
    totalRevenue -
      totalGoodsCostFifo -
      totalConsumablesCost -
      totalExecutorsPay -
      totalResponsiblesPay
  );

  return {
    rows,
    totalRevenue,
    totalGoodsCostFifo,
    totalConsumablesCost,
    totalExecutorsPay,
    totalResponsiblesPay,
    totalGrossProfit,
    marginPct: totalRevenue > 0 ? roundMoney((totalGrossProfit / totalRevenue) * 100) : 0,
  };
}

export interface ReconciliationEntry {
  date: string; // YYYY-MM-DD
  doc: string;
  debit: number;
  credit: number;
}

export interface ReconciliationSummary {
  openingBalance: number;
  debitTurnover: number;
  creditTurnover: number;
  closingBalance: number;
  rows: (ReconciliationEntry & { runningBalance: number })[];
}

/**
 * Документная сверка с сальдо начальным, оборотами и сальдо конечным (без кассы).
 */
export function calcReconciliation(
  allEntries: ReconciliationEntry[],
  dateFrom?: string,
  dateTo?: string
): ReconciliationSummary {
  const sorted = allEntries.slice().sort((a, b) => a.date.localeCompare(b.date));
  let openingBalance = 0;
  let debitTurnover = 0;
  let creditTurnover = 0;
  const rows: (ReconciliationEntry & { runningBalance: number })[] = [];

  for (const e of sorted) {
    if (dateFrom && e.date < dateFrom) {
      openingBalance = roundMoney(openingBalance + e.debit - e.credit);
      continue;
    }
    if (dateTo && e.date > dateTo) {
      continue;
    }
    debitTurnover = roundMoney(debitTurnover + e.debit);
    creditTurnover = roundMoney(creditTurnover + e.credit);
    const prev = rows.length > 0 ? rows[rows.length - 1].runningBalance : openingBalance;
    rows.push({
      ...e,
      runningBalance: roundMoney(prev + e.debit - e.credit),
    });
  }

  const closingBalance = roundMoney(openingBalance + debitTurnover - creditTurnover);
  return { openingBalance, debitTurnover, creditTurnover, closingBalance, rows };
}

export interface FinancialSummary {
  ordersCount: number;
  servicesRevenue: number;
  productsRevenue: number;
  totalRevenue: number;
  paidTotal: number;
  unpaidTotal: number;
  productsCost: number;
  laborFot: number;
  grossProfit: number;
  marginPct: number;
  rows: {
    orderId: string;
    number: string;
    status: WorkOrder['status'];
    date: string;
    clientName: string;
    vehiclePlate: string;
    servicesTotal: number;
    productsTotal: number;
    grandTotal: number;
    productCost: number;
    laborFot: number;
    grossProfit: number;
  }[];
}

export function calcFinancialSummary(workOrders: WorkOrder[]): FinancialSummary {
  let servicesRevenue = 0;
  let productsRevenue = 0;
  let totalRevenue = 0;
  let paidTotal = 0;
  let unpaidTotal = 0;
  let productsCost = 0;
  let laborFot = 0;

  const rows: FinancialSummary['rows'] = [];

  for (const wo of workOrders) {
    const t = calcWorkOrderTotals(wo);
    servicesRevenue = roundMoney(servicesRevenue + t.servicesTotal);
    productsRevenue = roundMoney(productsRevenue + t.productsTotal);
    totalRevenue = roundMoney(totalRevenue + t.grandTotal);
    paidTotal = roundMoney(paidTotal + t.paidAmount);
    unpaidTotal = roundMoney(unpaidTotal + t.balanceDue);
    productsCost = roundMoney(productsCost + t.totalProductCost);
    laborFot = roundMoney(laborFot + t.totalLaborFot);

    rows.push({
      orderId: wo.id,
      number: wo.number,
      status: wo.status,
      date: wo.startDateTime.slice(0, 10),
      clientName: wo.clientName,
      vehiclePlate: wo.vehiclePlate,
      servicesTotal: t.servicesTotal,
      productsTotal: t.productsTotal,
      grandTotal: t.grandTotal,
      productCost: t.totalProductCost,
      laborFot: t.totalLaborFot,
      grossProfit: t.grossProfit,
    });
  }

  const grossProfit = roundMoney(totalRevenue - productsCost - laborFot);
  const marginPct = totalRevenue > 0 ? roundMoney((grossProfit / totalRevenue) * 100) : 0;

  return {
    ordersCount: workOrders.length,
    servicesRevenue,
    productsRevenue,
    totalRevenue,
    paidTotal,
    unpaidTotal,
    productsCost,
    laborFot,
    grossProfit,
    marginPct,
    rows,
  };
}

export interface StaffPayrollRow {
  staffId: string;
  staffName: string;
  ordersCount: number;
  servicesCount: number;
  servicesRevenue: number;
  fotTotal: number;
}

export function calcStaffPayroll(workOrders: WorkOrder[]): StaffPayrollRow[] {
  const byStaff = new Map<
    string,
    {
      staffId: string;
      staffName: string;
      orderIds: Set<string>;
      servicesCount: number;
      servicesRevenue: number;
      fotTotal: number;
    }
  >();

  for (const wo of workOrders) {
    for (const line of wo.services) {
      const id = line.executorId || 'unassigned';
      const name = line.executorName || 'Не назначен';
      let entry = byStaff.get(id);
      if (!entry) {
        entry = {
          staffId: id,
          staffName: name,
          orderIds: new Set(),
          servicesCount: 0,
          servicesRevenue: 0,
          fotTotal: 0,
        };
        byStaff.set(id, entry);
      }
      entry.orderIds.add(wo.id);
      entry.servicesCount += 1;
      const lineTotal = roundMoney(
        clampNonNegative(line.qty) *
          clampNonNegative(line.price) *
          (1 - clampNonNegative(line.discountPct) / 100)
      );
      entry.servicesRevenue = roundMoney(entry.servicesRevenue + lineTotal);
      const fot =
        line.salaryType === 'fixed'
          ? roundMoney(clampNonNegative(line.salaryValue) * clampNonNegative(line.qty))
          : roundMoney(lineTotal * (clampNonNegative(line.salaryValue) / 100));
      entry.fotTotal = roundMoney(entry.fotTotal + fot);
    }
  }

  return Array.from(byStaff.values())
    .map((e) => ({
      staffId: e.staffId,
      staffName: e.staffName,
      ordersCount: e.orderIds.size,
      servicesCount: e.servicesCount,
      servicesRevenue: e.servicesRevenue,
      fotTotal: e.fotTotal,
    }))
    .sort((a, b) => b.fotTotal - a.fotTotal);
}

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection
 * (cells starting with =, +, -, @, tab or CR).
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[;"\r\n,]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}


export function exportRequiredOrdersCsv(rows: RequiredOrderRow[]): string {
  const header = [
    'Наименование',
    'OEM',
    'Ед.',
    'Наличие',
    'Заявки',
    'Мин. остаток',
    'К заказу',
    'Цена закупки (₽)',
    'Оценка закупки (₽)',
  ];
  const lines = [
    header.map(escapeCsvCell).join(';'),
    ...rows.map((r) =>
      [
        r.name,
        r.oem,
        r.unit,
        r.stockQty,
        r.demandQty,
        r.minStock,
        r.toOrderQty,
        r.purchasePrice,
        r.estimatedCost,
      ]
        .map(escapeCsvCell)
        .join(';')
    ),
  ];
  return '\uFEFF' + lines.join('\r\n');
}
