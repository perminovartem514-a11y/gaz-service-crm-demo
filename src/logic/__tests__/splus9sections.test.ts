import { describe, expect, it } from 'vitest';
import { buildDemoState } from '../../demoData';
import {
  applyMultiLineAdjustment,
  applyStockTransfer,
  calcAdjustmentLine,
} from '../inventory';
import {
  applySaleStockDelta,
  calcSaleTotals,
  createEmptyCustomerOrder,
  createEmptySale,
  exportCustomerOrdersCsv,
  inferCounterpartyKind,
  makeSaleLine,
} from '../sales';
import {
  filterTasksSplus,
  getTaskBoardColumn,
  mirrorTasksIntoOrders,
  moveTaskToBoardColumn,
  replaceOrderTasks,
  todayIso,
} from '../tasks';
import { calcServiceLineSalary } from '../math';
import { parseAndValidateBackupJson } from '../storage';
import { REPORT_TABS } from '../../components/ReportsTab';

describe('Splus 9 sections (no cash / no payment intake)', () => {
  it('Продажи: deducts stock on shipped sale, reverts on cancel, and exports CustomerOrder CSV', () => {
    const state = buildDemoState();
    const item = state.warehouse.find((w) => !w.deleted && w.stockQty >= 5)!;
    const initialQty = item.stockQty;

    const sale = createEmptySale(state.sales);
    sale.status = 'shipped';
    sale.lines = [{ ...makeSaleLine(item, 'retail'), qty: 3 }];

    const shipped = applySaleStockDelta(state.warehouse, {}, sale);
    expect(shipped.warehouse.find((w) => w.id === item.id)!.stockQty).toBe(initialQty - 3);
    expect(shipped.deductedItems[item.id]).toBe(3);

    // Cancel restores stock idempotently
    const cancelled = applySaleStockDelta(
      shipped.warehouse,
      shipped.deductedItems,
      { ...sale, status: 'cancelled' }
    );
    expect(cancelled.warehouse.find((w) => w.id === item.id)!.stockQty).toBe(initialQty);
    expect(cancelled.deductedItems).toEqual({});

    const co = createEmptyCustomerOrder(state.customerOrders ?? []);
    co.clientName = 'ООО «ТестЛогистик»';
    co.phone = '+7 (900) 111-22-33';
    co.lines = [{ ...makeSaleLine(item, 'retail'), qty: 2 }];
    expect(calcSaleTotals(co).total).toBe(item.salePrice * 2);
    const csv = exportCustomerOrdersCsv([co]);
    expect(csv).toContain('Дата поставки');
    expect(csv).toContain('ООО «ТестЛогистик»');
    expect(csv).not.toContain('Оплачено');
  });

  it('Склад: Корректировка calculates НДС/отклонение and updates stock; Перемещение moves stock between warehouses', () => {
    const state = buildDemoState();
    const item = state.warehouse.find((w) => !w.deleted && w.warehouse === 'Основной склад' && w.stockQty >= 4)!;

    const line = calcAdjustmentLine(item, item.stockQty - 2, 1000, true, 20);
    expect(line.deviation).toBe(-2);
    expect(line.vatPct).toBe(20);
    expect(line.vatAmount).toBe(-400);
    expect(line.total).toBe(-2400);

    const adjRes = applyMultiLineAdjustment(state.warehouse, state.adjustments, {
      warehouseName: 'Основной склад',
      withVat: true,
      counterparty: 'Инвентаризация',
      reason: 'Проверка остатков',
      lines: [{ itemId: item.id, factQty: item.stockQty - 2, price: 1000, vatPct: 20 }],
    });
    expect(adjRes.adjustment).not.toBeNull();
    expect(adjRes.warehouse.find((w) => w.id === item.id)!.stockQty).toBe(item.stockQty - 2);

    // Transfer 2 units to Склад моторного цеха
    const beforeSrc = adjRes.warehouse.find((w) => w.id === item.id)!.stockQty;
    const trRes = applyStockTransfer(adjRes.warehouse, state.transfers ?? [], {
      fromWarehouse: 'Основной склад',
      toWarehouse: 'Склад моторного цеха',
      lines: [{ itemId: item.id, qty: 2 }],
      comment: 'В моторный цех',
    });
    expect(trRes.transfer).not.toBeNull();
    expect(trRes.warehouse.find((w) => w.id === item.id)!.stockQty).toBe(beforeSrc - 2);
    const destItem = trRes.warehouse.find(
      (w) => w.warehouse === 'Склад моторного цеха' && w.oem === item.oem
    );
    expect(destItem).toBeDefined();
    expect(destItem!.stockQty).toBeGreaterThanOrEqual(2);
  });

  it('Услуги & Контрагенты & Сотрудники: demo data has Splus fields (Физ/Юр, реквизиты, зарплаты)', () => {
    const state = buildDemoState();
    expect(state.services.every((s) => Boolean(s.code) && Boolean(s.complexity))).toBe(true);

    const company = state.clients.find((c) => inferCounterpartyKind(c) === 'company')!;
    const person = state.clients.find((c) => inferCounterpartyKind(c) === 'person')!;
    expect(company.inn).toBeTruthy();
    expect(company.ogrn).toBeTruthy();
    expect(company.bik).toBeTruthy();
    expect(company.checkingAccount).toBeTruthy();
    expect(person.birthDate).toBeTruthy();

    expect(
      calcServiceLineSalary({
        qty: 2,
        price: 1500,
        discountPct: 0,
        salaryType: 'percent',
        salaryValue: 40,
      })
    ).toBe(1200);
    expect(
      calcServiceLineSalary({
        qty: 2,
        price: 1500,
        discountPct: 0,
        salaryType: 'fixed',
        salaryValue: 700,
      })
    ).toBe(1400);
  });

  it('Задачник: 4-column Splus board, filters, and bidirectional sync with WorkOrderModal', () => {
    const state = buildDemoState();
    const today = todayIso();
    const cols = new Set(state.tasks.map((t) => getTaskBoardColumn(t, today)));
    expect(cols.has('overdue')).toBe(true);
    expect(cols.has('todo')).toBe(true);
    expect(cols.has('done')).toBe(true);
    expect(cols.has('cancelled')).toBe(true);

    const moved = moveTaskToBoardColumn(state.tasks[0]!, 'cancelled', today);
    expect(getTaskBoardColumn(moved, today)).toBe('cancelled');

    const byPlate = filterTasksSplus(state.tasks, {
      search: 'А341КМ52',
      taskType: 'all',
      responsibleId: 'all',
      assigneeId: 'all',
      dateFrom: '',
      dateTo: '',
      myOnly: false,
    });
    expect(byPlate.length).toBeGreaterThanOrEqual(1);

    // Sync from WorkOrderModal into global tasks and back
    const wo = state.workOrders[0]!;
    const updatedTasks = replaceOrderTasks(state.tasks, wo, [
      { id: 'tsk-sync-1', title: 'Проверить давление масла', assigneeId: 'st-1', assigneeName: 'Алексей Морозов', done: false },
    ]);
    const mirrored = mirrorTasksIntoOrders(state.workOrders, updatedTasks);
    expect(mirrored.find((w) => w.id === wo.id)!.tasks.some((t) => t.id === 'tsk-sync-1')).toBe(true);
  });

  it('Отчеты & Storage: exactly 16 non-cash report tabs, zero История касс, safe v4 persistence', () => {
    expect(REPORT_TABS.length).toBe(16);
    const labels = REPORT_TABS.map((t) => t.label);
    expect(labels).not.toContain('История касс');
    expect(labels).toContain('Сводный');
    expect(labels).toContain('Дисконтные карты');

    const state = buildDemoState();
    const migrated = parseAndValidateBackupJson(JSON.stringify(state));
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.state.schemaVersion).toBe(6);
      expect((migrated.state.customerOrders ?? []).length).toBeGreaterThan(0);
      expect((migrated.state.transfers ?? []).length).toBeGreaterThan(0);
    }
  });
});
