import { describe, expect, it } from 'vitest';
import { buildDemoState } from '../../demoData';
import type { WorkOrder } from '../../types';
import { calcWorkOrderTotals } from '../math';
import { consumeFifoLots } from '../inventory';
import { calcOrderSalaryBreakdown } from '../salary';
import { calcGrossProfitReport, calcRequiredOrders } from '../reports';

function fixture() {
  const s = buildDemoState();
  const item = { ...s.warehouse[0], id: 'control-item', name: 'Контрольный фильтр', oem: 'CONTROL-1', stockQty: 10, minStock: 8, purchasePrice: 300, deleted: false };
  s.services[0] = { ...s.services[0], salaryType: 'percent', salaryValue: 30, salaryOverridesByStaff: { [s.staff[1].id]: { type: 'percent', value: 50 } } };
  const order: WorkOrder = {
    ...s.workOrders[0],
    services: [{ ...s.workOrders[0].services[0], serviceId: s.services[0].id, executorId: s.staff[1].id, qty: 2, price: 1500, discountPct: 0 }],
    products: [{ ...s.workOrders[0].products[0], itemId: item.id, name: item.name, qty: 7, price: 500, purchasePrice: 300, discountPct: 0, source: 'manual', stockGroup: 'warehouse', fifoCostTotal: undefined }],
    serviceDiscountType: 'rub',
    serviceDiscountValue: 300,
    serviceDiscountPct: 0,
    productDiscountType: 'pct',
    productDiscountValue: 5,
    productDiscountPct: 5,
    responsibleIds: [s.staff[0].id],
  };
  return { s, item, order };
}

describe('контрольный заказ-наряд по формулам S+', () => {
  it('учитывает скидку в рублях на работы при расчёте ЗП и валовой прибыли', () => {
    const { s, item, order } = fixture();
    const lots = [
      { id: 'new', itemId: item.id, receiptNumber: '2', date: '2026-12-20', warehouse: item.warehouse, initialQty: 5, remainingQty: 5, purchasePrice: 300, supplier: 'Поставщик' },
      { id: 'old', itemId: item.id, receiptNumber: '1', date: '2026-12-10', warehouse: item.warehouse, initialQty: 5, remainingQty: 5, purchasePrice: 200, supplier: 'Поставщик' },
    ];
    const fifo = consumeFifoLots(lots, item.id, 7, 0);
    expect(fifo.consumedCost).toBe(1600);
    order.fifoCogsByItem = { [item.id]: fifo.consumedCost };
    expect(calcWorkOrderTotals(order).grandTotal).toBe(6025);
    expect(calcOrderSalaryBreakdown(order, s.services, s.staff, s.settings, 1600, 0).executorsPayTotal).toBe(1350);
    const gross = (o: WorkOrder, settings = s.settings) => calcGrossProfitReport([o], [], [item], s.services, s.staff, settings).rows[0];
    expect(gross(order).executorsPay).toBe(1350);
    expect(gross(order).responsiblesPay).toBe(334.5);
    expect(gross(order).grossProfit).toBe(2740.5);

    const percent: WorkOrder = { ...order, serviceDiscountType: 'pct', serviceDiscountValue: 10, serviceDiscountPct: 10 };
    expect(gross(percent).executorsPay).toBe(1350);
    expect(gross(order, { ...s.settings, applyDiscountToOutputPay: false }).executorsPay).toBe(1500);
    expect(gross({ ...order, serviceDiscountValue: 5000 }).executorsPay).toBe(0);
  });
});
