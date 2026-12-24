import {
  StatusId,
  StockAdjustment,
  StockReceipt,
  WarehouseItem,
  WorkOrder,
  makeId,
} from '../types';
import { clampNonNegative, roundMoney, roundQty } from './math';

export const NON_DEDUCTING_STATUSES: ReadonlySet<StatusId> = new Set<StatusId>([
  'preliminary',
  'engine_prelim',
  'booked',
]);

export function shouldDeductStock(status: StatusId): boolean {
  return !NON_DEDUCTING_STATUSES.has(status);
}

export function getTargetDeductionMap(order: WorkOrder): Record<string, number> {
  if (!shouldDeductStock(order.status)) {
    return {};
  }
  const map: Record<string, number> = {};
  for (const line of order.products) {
    if (line.stockGroup === 'order' || line.stockGroup === 'client') continue;
    const qty = roundQty(clampNonNegative(line.qty));
    if (!line.itemId || qty <= 0) continue;
    map[line.itemId] = roundQty((map[line.itemId] ?? 0) + qty);
  }
  return map;
}

export interface StockDeltaResult {
  warehouse: WarehouseItem[];
  deductedItems: Record<string, number>;
  changes: { itemId: string; delta: number }[];
}

export function applyWorkOrderStockDelta(
  warehouse: WarehouseItem[],
  prevDeducted: Record<string, number>,
  nextOrder: WorkOrder
): StockDeltaResult {
  const target = getTargetDeductionMap(nextOrder);
  const allIds = new Set<string>([...Object.keys(prevDeducted), ...Object.keys(target)]);

  const nextDeducted: Record<string, number> = {};
  const changes: { itemId: string; delta: number }[] = [];

  const warehouseMap = new Map(warehouse.map((w) => [w.id, { ...w }]));

  for (const itemId of allIds) {
    const prevQty = roundQty(clampNonNegative(prevDeducted[itemId] ?? 0));
    const targetQty = roundQty(clampNonNegative(target[itemId] ?? 0));
    const rawDelta = roundQty(targetQty - prevQty);

    const item = warehouseMap.get(itemId);
    if (!item) {
      continue;
    }

    if (rawDelta === 0) {
      if (prevQty > 0) nextDeducted[itemId] = prevQty;
      continue;
    }

    let actualDelta = rawDelta;
    if (rawDelta > 0) {
      const available = roundQty(clampNonNegative(item.stockQty));
      actualDelta = roundQty(Math.min(rawDelta, available));
    }

    item.stockQty = roundQty(clampNonNegative(item.stockQty - actualDelta));
    const recordedDeducted = roundQty(clampNonNegative(prevQty + actualDelta));
    if (recordedDeducted > 0) {
      nextDeducted[itemId] = recordedDeducted;
    }
    if (actualDelta !== 0) {
      changes.push({ itemId, delta: actualDelta });
    }
  }

  return {
    warehouse: warehouse.map((w) => warehouseMap.get(w.id) ?? w),
    deductedItems: nextDeducted,
    changes,
  };
}

export function revertWorkOrderStock(
  warehouse: WarehouseItem[],
  order: WorkOrder
): WarehouseItem[] {
  const deducted = order.deductedItems ?? {};
  const keys = Object.keys(deducted);
  if (keys.length === 0) return warehouse;

  return warehouse.map((w) => {
    const qty = roundQty(clampNonNegative(deducted[w.id] ?? 0));
    if (qty <= 0) return w;
    return {
      ...w,
      stockQty: roundQty(clampNonNegative(w.stockQty) + qty),
    };
  });
}

export interface ReceiptInput {
  itemId: string;
  qty: number;
  purchasePrice: number;
  supplier: string;
  comment: string;
  date?: string;
}

export function applyStockReceipt(
  warehouse: WarehouseItem[],
  receipts: StockReceipt[],
  input: ReceiptInput
): { warehouse: WarehouseItem[]; receipts: StockReceipt[]; receipt: StockReceipt | null } {
  const qty = roundQty(clampNonNegative(input.qty));
  const target = warehouse.find((w) => w.id === input.itemId);
  if (!target || qty <= 0) {
    return { warehouse, receipts, receipt: null };
  }

  const price = roundMoney(clampNonNegative(input.purchasePrice));
  const nextWarehouse = warehouse.map((w) =>
    w.id === input.itemId
      ? {
          ...w,
          stockQty: roundQty(clampNonNegative(w.stockQty) + qty),
          purchasePrice: price > 0 ? price : w.purchasePrice,
        }
      : w
  );

  const receipt: StockReceipt = {
    id: makeId('rcpt'),
    date: input.date ?? new Date().toISOString().slice(0, 16).replace('T', ' '),
    itemId: target.id,
    itemName: target.name,
    qty,
    purchasePrice: price > 0 ? price : target.purchasePrice,
    supplier: input.supplier.trim() || 'Поставщик',
    comment: input.comment.trim(),
  };

  return {
    warehouse: nextWarehouse,
    receipts: [receipt, ...receipts],
    receipt,
  };
}

export interface AdjustmentInput {
  itemId: string;
  newQty: number;
  reason: string;
  date?: string;
}

export function applyStockAdjustment(
  warehouse: WarehouseItem[],
  adjustments: StockAdjustment[],
  input: AdjustmentInput
): { warehouse: WarehouseItem[]; adjustments: StockAdjustment[]; adjustment: StockAdjustment | null } {
  const target = warehouse.find((w) => w.id === input.itemId);
  if (!target) return { warehouse, adjustments, adjustment: null };

  const prevQty = roundQty(clampNonNegative(target.stockQty));
  const newQty = roundQty(clampNonNegative(input.newQty));
  const delta = roundQty(newQty - prevQty);

  const nextWarehouse = warehouse.map((w) =>
    w.id === input.itemId ? { ...w, stockQty: newQty } : w
  );

  const adjustment: StockAdjustment = {
    id: makeId('adj'),
    date: input.date ?? new Date().toISOString().slice(0, 16).replace('T', ' '),
    itemId: target.id,
    itemName: target.name,
    prevQty,
    newQty,
    delta,
    reason: input.reason.trim() || 'Инвентаризация',
  };

  return {
    warehouse: nextWarehouse,
    adjustments: [adjustment, ...adjustments],
    adjustment,
  };
}

export type StockStatus = 'ok' | 'low' | 'critical';

export function getStockStatus(item: WarehouseItem): StockStatus {
  const qty = roundQty(clampNonNegative(item.stockQty));
  const min = roundQty(clampNonNegative(item.minStock));
  if (qty <= 0) return 'critical';
  if (min > 0 && qty < min * 0.5) return 'critical';
  if (min > 0 && qty < min) return 'low';
  return 'ok';
}
