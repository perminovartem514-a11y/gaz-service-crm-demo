import { describe, expect, it } from 'vitest';
import { applyStockTransfer, applyTransferLots, revertStockTransfer, revertTransferLots } from '../inventory';
import type { StockLot, WarehouseItem } from '../../types';

function item(id: string, warehouse: string, qty: number): WarehouseItem {
  return {
    id,
    name: 'Фильтр',
    oem: 'F-1',
    category: 'Фильтры',
    manufacturer: 'ГАЗ',
    warehouse,
    unit: 'шт',
    stockQty: qty,
    minStock: 0,
    purchasePrice: 100,
    salePrice: 200,
  } as WarehouseItem;
}

function lot(id: string, itemId: string, date: string, qty: number, price: number, warehouse: string): StockLot {
  return {
    id,
    itemId,
    receiptNumber: id,
    date,
    warehouse,
    initialQty: qty,
    remainingQty: qty,
    purchasePrice: price,
    supplier: 'Поставщик',
  };
}

function remaining(lots: StockLot[], itemId: string) {
  return lots.filter((l) => l.itemId === itemId).reduce((n, l) => n + l.remainingQty, 0);
}

describe('transfer moves FIFO lots', () => {
  it('moves lots with original dates and prices, reverts, and moves again', () => {
    const warehouse = [item('src', 'Основной склад', 10), item('dst', 'Склад расходников', 1)];
    const lots = [
      lot('a', 'src', '2026-01-01', 4, 100, 'Основной склад'),
      lot('b', 'src', '2026-02-01', 6, 160, 'Основной склад'),
      lot('d', 'dst', '2026-01-15', 1, 90, 'Склад расходников'),
    ];
    const first = applyStockTransfer(warehouse, [], {
      fromWarehouse: 'Основной склад',
      toWarehouse: 'Склад расходников',
      lines: [{ itemId: 'src', qty: 6 }],
      comment: '',
    });
    expect(first.transfer).toBeTruthy();
    const moved = applyTransferLots(lots, first.transfer!, warehouse);
    expect(first.warehouse.find((w) => w.id === 'src')?.stockQty).toBe(4);
    expect(first.warehouse.find((w) => w.id === 'dst')?.stockQty).toBe(7);
    expect(remaining(moved.lots, 'src')).toBe(4);
    expect(remaining(moved.lots, 'dst')).toBe(7);
    const destLots = moved.lots.filter((l) => l.itemId === 'dst' && l.id !== 'd');
    expect(destLots.map((l) => [l.date, l.purchasePrice, l.remainingQty])).toEqual([
      ['2026-01-01', 100, 4],
      ['2026-02-01', 160, 2],
    ]);

    const revertedLots = revertTransferLots(moved.lots, moved.transfer);
    const revertedWh = revertStockTransfer(first.warehouse, moved.transfer);
    expect(remaining(revertedLots, 'src')).toBe(10);
    expect(remaining(revertedLots, 'dst')).toBe(1);
    expect(revertedWh.find((w) => w.id === 'src')?.stockQty).toBe(10);
    expect(revertedWh.find((w) => w.id === 'dst')?.stockQty).toBe(1);

    const second = applyStockTransfer(revertedWh, [], {
      fromWarehouse: 'Основной склад',
      toWarehouse: 'Склад расходников',
      lines: [{ itemId: 'src', qty: 6 }],
      comment: '',
    });
    const again = applyTransferLots(revertedLots, second.transfer!, revertedWh);
    expect(remaining(again.lots, 'src')).toBe(4);
    expect(remaining(again.lots, 'dst')).toBe(7);
    const againDest = again.lots.filter((l) => l.itemId === 'dst' && l.receiptNumber !== 'd');
    expect(againDest.map((l) => l.purchasePrice).sort((a, b) => a - b)).toEqual([100, 160]);
  });
});
