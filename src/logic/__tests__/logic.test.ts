import { describe, it, expect } from 'vitest';
import { buildDemoState } from '../../demoData';
import {
  applyStockAdjustment,
  applyStockReceipt,
  applyWorkOrderStockDelta,
  getStockStatus,
  revertWorkOrderStock,
} from '../inventory';
import { addServiceWithLinks, mergeServices } from '../linking';
import { calcWorkOrderTotals, roundMoney, roundQty } from '../math';
import {
  calcFinancialSummary,
  calcRequiredOrders,
  escapeCsvCell,
  exportRequiredOrdersCsv,
} from '../reports';
import { exportBackupJson, parseAndValidateBackupJson } from '../storage';
import {
  ORDER_COLUMNS,
  duplicateWorkOrder,
  exportOrdersCsv,
  filterWorkOrders,
  validateWorkOrderRequired,
} from '../orders';
import { STATUSES } from '../../types';
import { WorkOrder } from '../../types';

function makeEmptyOrder(overrides: Partial<WorkOrder> = {}): WorkOrder {
  return {
    id: 'wo-test',
    number: '99999',
    status: 'booked',
    startDateTime: '2026-12-24T10:00',
    endDateTime: '2026-12-24T12:00',
    complexity: '',
    postId: 1,
    clientName: 'Тест',
    clientPhone: '+7 (900) 000-00-00',
    vehicleModel: 'ГАЗ Бизнес',
    vehiclePlate: 'С627АА78',
    vehicleVin: 'X96TEST',
    mileage: 100000,
    serviceDiscountPct: 0,
    productDiscountPct: 0,
    paidAmount: 0,
    services: [],
    products: [],
    recommendations: [],
    tasks: [],
    comment: '',
    deductedItems: {},
    ...overrides,
  };
}

describe('math & totals', () => {
  it('rounds fractional quantities without floating-point artifacts', () => {
    expect(roundQty(108 - 5.1)).toBe(102.9);
    expect(roundQty(0.1 + 0.2)).toBe(0.3);
    expect(roundQty(-0)).toBe(0);
    expect(roundQty(NaN)).toBe(0);
    expect(roundMoney(123.456)).toBe(123.46);
  });

  it('computes work order totals, discounts, COGS, FOT and gross profit', () => {
    const order = makeEmptyOrder({
      serviceDiscountPct: 10,
      productDiscountPct: 0,
      paidAmount: 2000,
      services: [
        {
          id: 's1',
          name: 'ТО',
          executorId: 'st-1',
          executorName: 'Алексей',
          qty: 1,
          price: 3000,
          discountPct: 0,
          salaryType: 'percent',
          salaryValue: 40,
        },
      ],
      products: [
        {
          id: 'p1',
          itemId: 'wh-oil-10w40',
          name: 'Масло',
          oem: 'OEM',
          warehouse: 'Основной склад',
          unit: 'л',
          qty: 5,
          price: 720,
          purchasePrice: 480,
          discountPct: 0,
          source: 'service',
        },
      ],
    });

    const totals = calcWorkOrderTotals(order);
    expect(totals.servicesTotal).toBe(2700);
    expect(totals.productsTotal).toBe(3600);
    expect(totals.grandTotal).toBe(6300);
    expect(totals.balanceDue).toBe(4300);
    expect(totals.totalProductCost).toBe(2400);
    expect(totals.totalLaborFot).toBe(1080); // 40% of 2700
    expect(totals.grossProfit).toBe(2820); // 6300 - 2400 - 1080
  });
});

describe('inventory idempotent stock deduction', () => {
  it('deducts fractional oil 108 -> 103 when moving to in_progress and does NOT double-deduct on re-save', () => {
    const state = buildDemoState();
    const order = makeEmptyOrder({
      status: 'in_progress',
      products: [
        {
          id: 'p1',
          itemId: 'wh-oil-10w40',
          name: 'Масло моторное 10W-40 (разливное)',
          oem: 'DEMO-OIL-1040',
          warehouse: 'Основной склад',
          unit: 'л',
          qty: 5,
          price: 720,
          purchasePrice: 480,
          discountPct: 0,
          source: 'service',
        },
      ],
    });

    // First save: 108 -> 103
    const first = applyWorkOrderStockDelta(state.warehouse, {}, order);
    const oilAfterFirst = first.warehouse.find((w) => w.id === 'wh-oil-10w40')!;
    expect(oilAfterFirst.stockQty).toBe(103);
    expect(first.deductedItems['wh-oil-10w40']).toBe(5);

    // Re-save same order without changes: still 103!
    const second = applyWorkOrderStockDelta(first.warehouse, first.deductedItems, order);
    const oilAfterSecond = second.warehouse.find((w) => w.id === 'wh-oil-10w40')!;
    expect(oilAfterSecond.stockQty).toBe(103);
    expect(second.changes).toHaveLength(0);

    // Increase oil qty from 5 -> 6.5: 103 -> 101.5
    const updatedOrder = {
      ...order,
      products: [{ ...order.products[0], qty: 6.5 }],
    };
    const third = applyWorkOrderStockDelta(second.warehouse, second.deductedItems, updatedOrder);
    expect(third.warehouse.find((w) => w.id === 'wh-oil-10w40')!.stockQty).toBe(101.5);
    expect(third.deductedItems['wh-oil-10w40']).toBe(6.5);

    // Revert status back to booked: 101.5 -> 108
    const revertedOrder = { ...updatedOrder, status: 'booked' as const };
    const fourth = applyWorkOrderStockDelta(third.warehouse, third.deductedItems, revertedOrder);
    expect(fourth.warehouse.find((w) => w.id === 'wh-oil-10w40')!.stockQty).toBe(108);
    expect(fourth.deductedItems['wh-oil-10w40']).toBeUndefined();
  });

  it('restores stock on work order deletion and prevents negative stock', () => {
    const state = buildDemoState();
    const actuator = state.warehouse.find((w) => w.id === 'wh-actuator')!;
    expect(actuator.stockQty).toBe(1);

    // Request 5 when only 1 is in stock -> stock becomes 0 (never negative), actual deducted = 1
    const order = makeEmptyOrder({
      status: 'in_progress',
      products: [
        {
          id: 'p1',
          itemId: 'wh-actuator',
          name: actuator.name,
          oem: actuator.oem,
          warehouse: actuator.warehouse,
          unit: actuator.unit,
          qty: 5,
          price: actuator.salePrice,
          purchasePrice: actuator.purchasePrice,
          discountPct: 0,
          source: 'manual',
        },
      ],
    });
    const res = applyWorkOrderStockDelta(state.warehouse, {}, order);
    expect(res.warehouse.find((w) => w.id === 'wh-actuator')!.stockQty).toBe(0);
    expect(res.deductedItems['wh-actuator']).toBe(1);

    // Delete order -> restores exact 1 back to stock
    const afterDelete = revertWorkOrderStock(res.warehouse, {
      ...order,
      deductedItems: res.deductedItems,
    });
    expect(afterDelete.find((w) => w.id === 'wh-actuator')!.stockQty).toBe(1);
  });

  it('handles stock receipts, adjustments, and stock status correctly', () => {
    const state = buildDemoState();
    const oil = state.warehouse.find((w) => w.id === 'wh-oil-10w40')!;
    expect(getStockStatus(oil)).toBe('critical'); // 108 < 350 * 0.5

    const r1 = applyStockReceipt(state.warehouse, [], {
      itemId: 'wh-oil-10w40',
      qty: 200.5,
      purchasePrice: 490,
      supplier: 'Поставщик',
      comment: 'Довоз',
    });
    expect(r1.warehouse.find((w) => w.id === 'wh-oil-10w40')!.stockQty).toBe(308.5);
    expect(r1.receipts).toHaveLength(1);

    // Reject zero/negative receipt
    const rBad = applyStockReceipt(r1.warehouse, r1.receipts, {
      itemId: 'wh-oil-10w40',
      qty: -10,
      purchasePrice: 490,
      supplier: 'X',
      comment: '',
    });
    expect(rBad.receipt).toBeNull();

    // Adjustment clamps negative values to 0
    const adj = applyStockAdjustment(r1.warehouse, [], {
      itemId: 'wh-oil-10w40',
      newQty: -5,
      reason: 'Проверка',
    });
    expect(adj.warehouse.find((w) => w.id === 'wh-oil-10w40')!.stockQty).toBe(0);
  });
});

describe('reports & CSV export', () => {
  it('computes "Требуется заказать" matching 350 + 16.5 - 108 = 258.5 for 10W-40 oil', () => {
    const state = buildDemoState();
    const rows = calcRequiredOrders(state.warehouse, state.workOrders);
    const oilRow = rows.find((r) => r.itemId === 'wh-oil-10w40')!;
    expect(oilRow).toBeDefined();
    expect(oilRow.stockQty).toBe(108);
    expect(oilRow.demandQty).toBe(16.5);
    expect(oilRow.minStock).toBe(350);
    expect(oilRow.toOrderQty).toBe(258.5);
    expect(oilRow.estimatedCost).toBe(roundMoney(258.5 * 480));
  });

  it('escapes CSV formulas, quotes and delimiters safely with UTF-8 BOM', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+cmd|x')).toBe("'+cmd|x");
    expect(escapeCsvCell('Деталь "ГАЗ"; 10мм')).toBe('"Деталь ""ГАЗ""; 10мм"');
    expect(escapeCsvCell(258.5)).toBe('258.5');

    const csv = exportRequiredOrdersCsv([
      {
        itemId: '1',
        name: 'Масло "10W-40"',
        oem: 'OEM-1',
        unit: 'л',
        stockQty: 108,
        demandQty: 16.5,
        minStock: 350,
        toOrderQty: 258.5,
        purchasePrice: 480,
        estimatedCost: 124080,
      },
    ]);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain('"Масло ""10W-40""";OEM-1;л;108;16.5;350;258.5;480;124080');
  });

  it('computes financial summary from demo orders', () => {
    const state = buildDemoState();
    const closed = state.workOrders.filter((w) => w.status === 'completed_paid' || w.status === 'completed_table');
    const fin = calcFinancialSummary(closed);
    expect(fin.ordersCount).toBe(2);
    expect(fin.totalRevenue).toBeGreaterThan(0);
    expect(fin.grossProfit).toBe(
      roundMoney(fin.totalRevenue - fin.productsCost - fin.laborFot)
    );
  });
});

describe('service linking & merging', () => {
  it('auto-links 9 products for TO and 6 products for rear brakes = 15 items total', () => {
    const state = buildDemoState();
    const toSvc = state.services.find((s) => s.id === 'srv-to')!;
    const brakeSvc = state.services.find((s) => s.id === 'srv-rear-brakes')!;

    let order = makeEmptyOrder();
    const r1 = addServiceWithLinks(order, toSvc, state.services, state.warehouse, state.staff[0]);
    expect(r1.order.services).toHaveLength(1);
    expect(r1.order.products).toHaveLength(9);

    const r2 = addServiceWithLinks(r1.order, brakeSvc, state.services, state.warehouse, state.staff[1]);
    expect(r2.order.services).toHaveLength(2);
    expect(r2.order.products).toHaveLength(15);
  });

  it('merges duplicate service into target and updates references', () => {
    const state = buildDemoState();
    const { services, workOrders } = mergeServices(
      state.services,
      state.workOrders,
      'srv-diag',
      'srv-chassis-diag'
    );
    expect(services.find((s) => s.id === 'srv-diag')).toBeUndefined();
    const actuator = services.find((s) => s.id === 'srv-actuator')!;
    expect(actuator.linkedServiceIds).toContain('srv-chassis-diag');
    const wo104 = workOrders.find((w) => w.id === 'wo-104')!;
    expect(wo104.services.some((s) => s.serviceId === 'srv-chassis-diag')).toBe(true);
  });
});

describe('storage backup & validation', () => {
  it('exports valid JSON backup and rejects malformed/empty/wrong-schema inputs', () => {
    const state = buildDemoState();
    const json = exportBackupJson(state);
    const ok = parseAndValidateBackupJson(json);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.state.warehouse.length).toBe(state.warehouse.length);
    }

    expect(parseAndValidateBackupJson('').ok).toBe(false);
    expect(parseAndValidateBackupJson('{broken json').ok).toBe(false);
    expect(parseAndValidateBackupJson('[]').ok).toBe(false);
    expect(parseAndValidateBackupJson(JSON.stringify({ schemaVersion: 1 })).ok).toBe(false);
    expect(parseAndValidateBackupJson(JSON.stringify({ schemaVersion: 2, bookings: [] })).ok).toBe(false);
  });
});


describe('Splus orders logic (14 statuses, filters, discounts, CSV, duplication, migration)', () => {
  it('defines all 14 exact Splus statuses and 21 configurable list columns (7 default on, без «Оплачено»)', () => {
    expect(STATUSES).toHaveLength(14);
    expect(STATUSES[0].label).toBe('В работе (запчасти в "заявке")');
    expect(STATUSES[13].label).toBe('ГАРАНТИЯ!');
    expect(ORDER_COLUMNS).toHaveLength(21);
    expect(ORDER_COLUMNS.filter((c) => c.defaultVisible)).toHaveLength(7);
  });

  it('filters work orders by search, status, responsible, and date range', () => {
    const state = buildDemoState();
    const byStatus = filterWorkOrders(state.workOrders, {
      search: '',
      status: 'cashless_hold',
      responsibleId: 'all',
      dateFrom: '',
      dateTo: '',
    });
    expect(byStatus).toHaveLength(1);
    expect(byStatus[0].clientName).toContain('НеваПродСнаб');

    const bySearch = filterWorkOrders(state.workOrders, {
      search: 'С627АА78',
      status: 'all',
      responsibleId: 'all',
      dateFrom: '',
      dateTo: '',
    });
    expect(bySearch.length).toBeGreaterThanOrEqual(1);

    const byResp = filterWorkOrders(state.workOrders, {
      search: '',
      status: 'all',
      responsibleId: 'st-3',
      dateFrom: '',
      dateTo: '',
    });
    expect(byResp.length).toBeGreaterThan(0);
    expect(byResp.every((o) => (o.responsibleIds ?? []).includes('st-3'))).toBe(true);
  });

  it('calculates totals with ruble and percentage discounts and balance due', () => {
    const order = makeEmptyOrder({
      serviceDiscountType: 'rub',
      serviceDiscountValue: 500,
      productDiscountType: 'pct',
      productDiscountValue: 10,
      paidAmount: 2000,
      services: [
        {
          id: 's1',
          name: 'Диагностика',
          executorId: 'st-1',
          executorName: 'Мастер',
          qty: 1,
          price: 2500,
          discountPct: 0,
          salaryType: 'percent',
          salaryValue: 40,
        },
      ],
      products: [
        {
          id: 'p1',
          itemId: 'wh-1',
          name: 'Фильтр',
          oem: 'F-1',
          warehouse: 'Основной склад',
          unit: 'шт',
          qty: 2,
          price: 1000,
          purchasePrice: 600,
          discountPct: 0,
          source: 'manual',
          stockGroup: 'warehouse',
        },
      ],
    });
    const t = calcWorkOrderTotals(order);
    expect(t.servicesTotal).toBe(2000); // 2500 - 500 rub
    expect(t.productsTotal).toBe(1800); // 2000 - 10%
    expect(t.grandTotal).toBe(3800);
    expect(t.balanceDue).toBe(1800); // 3800 - 2000 paid
  });

  it('duplicates a work order with clean payment & stock state', () => {
    const state = buildDemoState();
    const paid = state.workOrders.find((w) => w.paidAmount > 0)!;
    const copy = duplicateWorkOrder(paid, '40099');
    expect(copy.id).not.toBe(paid.id);
    expect(copy.number).toBe('40099');
    expect(copy.status).toBe('preliminary');
    expect(copy.paidAmount).toBe(0);
    expect(copy.payments).toEqual([]);
    expect(copy.deductedItems).toEqual({});
    expect(copy.services.length).toBe(paid.services.length);
  });

  it('exports CSV with UTF-8 BOM and formula-injection escaping', () => {
    const state = buildDemoState();
    const risky = makeEmptyOrder({
      number: '40055',
      clientName: '=CMD|evil;test',
      comment: 'Проверка "кавычек"',
    });
    const csv = exportOrdersCsv(
      [risky],
      ['number', 'client', 'comment'],
      { settings: state.settings, staff: state.staff }
    );
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=CMD|evil;test");
    expect(csv).toContain('""кавычек""');
  });

  it('validates configurable required fields', () => {
    const blank = makeEmptyOrder({ clientName: '', vehiclePlate: '' });
    const errs = validateWorkOrderRequired(blank, {
      clientName: true,
      clientPhone: false,
      vehicleModel: false,
      vehiclePlate: true,
      postId: false,
      mileage: false,
      appealReason: false,
    });
    expect(errs).toEqual(['ФИО контрагента', 'Гос. номер']);
  });

  it('migrates legacy v2 backups cleanly to v4', () => {
    const state = buildDemoState();
    const legacyJson = JSON.stringify({
      schemaVersion: 2,
      bookings: [{ ...state.bookings[0], status: 'booked' }],
      workOrders: [{ ...state.workOrders[0], status: 'closed' }],
      warehouse: state.warehouse,
      services: state.services,
      clients: state.clients,
      staff: state.staff,
      receipts: [],
      adjustments: [],
      supplierOrders: [],
    });
    const res = parseAndValidateBackupJson(legacyJson);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.state.schemaVersion).toBe(5);
      expect(res.state.bookings[0].status).toBe('preliminary');
      expect(res.state.workOrders[0].status).toBe('completed_paid');
      expect(res.state.settings.statuses).toHaveLength(14);
    }
  });
});
