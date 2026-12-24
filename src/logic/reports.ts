import { WarehouseItem, WorkOrder } from '../types';
import { calcWorkOrderTotals, clampNonNegative, roundMoney, roundQty } from './math';

export interface RequiredOrderRow {
  itemId: string;
  name: string;
  oem: string;
  unit: string;
  stockQty: number;
  demandQty: number;
  minStock: number;
  toOrderQty: number;
  purchasePrice: number;
  estimatedCost: number;
}

/**
 * Calculates the "Требуется заказать" report.
 * For each open (non-closed) work order, un-deducted product quantities count as Заявки (demandQty).
 * Formula: toOrderQty = max(0, (minStock + demandQty) - stockQty).
 */
export function calcRequiredOrders(
  warehouse: WarehouseItem[],
  workOrders: WorkOrder[],
  includeAllWithMin = false
): RequiredOrderRow[] {
  const demandByItem = new Map<string, number>();

  for (const wo of workOrders) {
    if (wo.status === 'closed') continue;
    // Aggregate requested qty per item in this open order
    const orderItemTotals = new Map<string, number>();
    for (const line of wo.products) {
      if (!line.itemId) continue;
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

  const rows: RequiredOrderRow[] = [];

  for (const item of warehouse) {
    const stockQty = roundQty(clampNonNegative(item.stockQty));
    const minStock = roundQty(clampNonNegative(item.minStock));
    const demandQty = roundQty(demandByItem.get(item.id) ?? 0);
    const toOrderQty = roundQty(clampNonNegative(minStock + demandQty - stockQty));

    if (toOrderQty > 0 || (includeAllWithMin && (minStock > 0 || demandQty > 0))) {
      rows.push({
        itemId: item.id,
        name: item.name,
        oem: item.oem,
        unit: item.unit,
        stockQty,
        demandQty,
        minStock,
        toOrderQty,
        purchasePrice: roundMoney(clampNonNegative(item.purchasePrice)),
        estimatedCost: roundMoney(toOrderQty * clampNonNegative(item.purchasePrice)),
      });
    }
  }

  return rows.sort((a, b) => b.toOrderQty - a.toOrderQty || a.name.localeCompare(b.name, 'ru'));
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
  let grossProfit = 0;

  const rows = workOrders.map((wo) => {
    const t = calcWorkOrderTotals(wo);
    servicesRevenue = roundMoney(servicesRevenue + t.servicesTotal);
    productsRevenue = roundMoney(productsRevenue + t.productsTotal);
    totalRevenue = roundMoney(totalRevenue + t.grandTotal);
    paidTotal = roundMoney(paidTotal + t.paidAmount);
    unpaidTotal = roundMoney(unpaidTotal + clampNonNegative(t.balanceDue));
    productsCost = roundMoney(productsCost + t.totalProductCost);
    laborFot = roundMoney(laborFot + t.totalLaborFot);
    grossProfit = roundMoney(grossProfit + t.grossProfit);

    return {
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
    };
  });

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

/**
 * Escapes a CSV cell safely against quote/delimiter breakage and spreadsheet formula injection.
 */
export function escapeCsvCell(value: string | number): string {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '0';
  }
  let str = String(value ?? '');
  // Prevent CSV formula injection (=, +, -, @, tab, CR at start)
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[;"\n\r,]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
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
