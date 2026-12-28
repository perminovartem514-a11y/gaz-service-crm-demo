import { describe, expect, it } from 'vitest';
import { applyFifoForStockChanges, applyWorkOrderStockDelta, consumeFifoLots } from '../inventory';
import { isCompletedStatus } from '../settings';
import { calcWorkOrderTotals } from '../math';

describe('audit fixes', () => {
  it('treats completed_table as completed', () => {
    expect(isCompletedStatus('completed_table')).toBe(true);
  });

  it('uses status deductsStock instead of a hardcoded list', () => {
    const wh: any[] = [{ id: 'i', stockQty: 10, name: 'Фильтр' }];
    const order: any = { status: 'custom_hold', products: [{ itemId: 'i', qty: 2, stockGroup: 'stock' }] };
    const held = applyWorkOrderStockDelta(wh as any, {}, order, {
      statuses: [{ id: 'custom_hold', deductsStock: false }],
    });
    expect(held.warehouse[0].stockQty).toBe(10);
    const written = applyWorkOrderStockDelta(wh as any, {}, order, {
      statuses: [{ id: 'custom_hold', deductsStock: true }],
    });
    expect(written.warehouse[0].stockQty).toBe(8);
    expect(written.changes[0].delta).toBe(2);
  });

  it('allows negative stock only when the setting is on', () => {
    const wh: any[] = [{ id: 'i', stockQty: 1, name: 'Фильтр' }];
    const order: any = { status: 'in_work_req', products: [{ itemId: 'i', qty: 3, stockGroup: 'stock' }] };
    const blocked = applyWorkOrderStockDelta(wh as any, {}, order);
    expect(blocked.warehouse[0].stockQty).toBe(0);
    const allowed = applyWorkOrderStockDelta(wh as any, {}, order, { allowNegativeStock: true });
    expect(allowed.warehouse[0].stockQty).toBe(-2);
    expect(allowed.deductedItems.i).toBe(3);
  });

  it('consumes FIFO lots when a work order writes stock off', () => {
    const lots: any[] = [
      { id: 'a', itemId: 'i', date: '2026-01-01', warehouse: 'Основной склад', initialQty: 5, remainingQty: 5, purchasePrice: 100 },
      { id: 'b', itemId: 'i', date: '2026-02-01', warehouse: 'Основной склад', initialQty: 5, remainingQty: 5, purchasePrice: 160 },
    ];
    const wh: any[] = [{ id: 'i', stockQty: 10, purchasePrice: 100, warehouse: 'Основной склад' }];
    const applied = applyFifoForStockChanges(lots as any, [{ itemId: 'i', delta: 7 }], {}, {}, wh as any);
    expect(applied.fifoCogs.i).toBe(820);
    expect(applied.lots.find((l) => l.id === 'a')?.remainingQty).toBe(0);
    expect(applied.lots.find((l) => l.id === 'b')?.remainingQty).toBe(3);
    const restored = applyFifoForStockChanges(applied.lots, [{ itemId: 'i', delta: -7 }], applied.fifoCogs, { i: 7 }, wh as any);
    expect(restored.fifoCogs.i).toBe(0);
    expect(restored.lots.reduce((n, l) => n + (l.itemId === 'i' ? l.remainingQty : 0), 0)).toBe(10);
  });

  it('keeps discount math for services and products', () => {
    const order: any = {
      services: [{ qty: 2, price: 1500, discountPct: 10, salaryType: 'percent', salaryValue: 40 }],
      products: [{ qty: 3, price: 800, discountPct: 5, purchasePrice: 400 }],
      serviceDiscountType: 'pct',
      serviceDiscountValue: 10,
      serviceDiscountPct: 10,
      productDiscountType: 'rub',
      productDiscountValue: 100,
      productDiscountPct: 0,
      paidAmount: 0,
    };
    expect(calcWorkOrderTotals(order).grandTotal).toBe(4610);
    const fifo = consumeFifoLots([
      { id: 'a', itemId: 'i', date: '2026-01-01', warehouse: 'Основной склад', initialQty: 5, remainingQty: 5, purchasePrice: 100 },
      { id: 'b', itemId: 'i', date: '2026-02-01', warehouse: 'Основной склад', initialQty: 5, remainingQty: 5, purchasePrice: 160 },
    ] as any, 'i', 7, 0);
    expect(fifo.consumedCost).toBe(820);
  });
});
