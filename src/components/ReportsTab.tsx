import React, { useMemo, useState } from 'react';
import {
  ClientRecord,
  CrmSettings,
  CrmTask,
  CustomerOrder,
  SalaryAccrual,
  Sale,
  ServiceItem,
  SupplierOrder,
  StockAdjustment,
  StockReceipt,
  StockTransfer,
  StaffMember,
  TimesheetRecord,
  WarehouseItem,
  WorkOrder,
  formatMoney,
  formatQty,
  formatRuDateTime,
} from '../types';
import { calcServiceLineSalary, calcWorkOrderTotals } from '../logic/math';
import { calcGrossProfitReport, calcRequiredOrders, escapeCsvCell } from '../logic/reports';
import { calcCompanySalarySummary, calcOrderSalaryBreakdown } from '../logic/salary';
import { calcSaleTotals } from '../logic/sales';
import { getTaskBoardColumn, todayIso } from '../logic/tasks';
import { summarizeTimesheet } from '../logic/timesheet';
import { TimesheetLegend } from './TimesheetCell';
import { DateRangePresets, RuDateInput } from './RuDateFields';
import { ListPrintButton } from './ListPrint';

export type ReportTabId =
  | 'summary'
  | 'stock_balance'
  | 'revenue_expenses'
  | 'sales_stats'
  | 'required_orders'
  | 'work_orders'
  | 'stock_movement'
  | 'salaries'
  | 'timesheet'
  | 'recommendations'
  | 'gross_profit'
  | 'messages'
  | 'tasks'
  | 'appeals'
  | 'requests_stats'
  | 'discount_cards';

export const REPORT_TABS: { id: ReportTabId; label: string }[] = [
  { id: 'summary', label: 'Сводный' },
  { id: 'stock_balance', label: 'Остаток на складах' },
  { id: 'revenue_expenses', label: 'Выручка и расходы' },
  { id: 'sales_stats', label: 'Статистика продаж' },
  { id: 'required_orders', label: 'Требуется заказать' },
  { id: 'work_orders', label: 'Заказ-наряды' },
  { id: 'stock_movement', label: 'Движение товаров' },
  { id: 'salaries', label: 'Зарплаты' },
  { id: 'timesheet', label: 'Табель' },
  { id: 'recommendations', label: 'Рекомендации' },
  { id: 'gross_profit', label: 'Валовая прибыль' },
  { id: 'messages', label: 'Сообщения' },
  { id: 'tasks', label: 'Задачи' },
  { id: 'appeals', label: 'Обращения' },
  { id: 'requests_stats', label: 'Статистика запросов' },
  { id: 'discount_cards', label: 'Дисконтные карты' },
];

interface ReportsTabProps {
  warehouse: WarehouseItem[];
  workOrders: WorkOrder[];
  sales: Sale[];
  clients: ClientRecord[];
  staff: StaffMember[];
  tasks: CrmTask[];
  receipts: StockReceipt[];
  adjustments: StockAdjustment[];
  transfers: StockTransfer[];
  salaryAccruals: SalaryAccrual[];
  timesheets: TimesheetRecord[];
  services?: ServiceItem[];
  supplierOrders?: SupplierOrder[];
  customerOrders?: CustomerOrder[];
  settings: CrmSettings;
  onOpenWorkOrder: (wo: WorkOrder) => void;
  onCreateSupplierOrder: (item: WarehouseItem, qty: number, supplier: string) => void;
}

function downloadCsv(filename: string, header: string[], rows: (string | number)[][]) {
  const csv =
    '\uFEFF' +
    [
      header.map(escapeCsvCell).join(';'),
      ...rows.map((r) => r.map(escapeCsvCell).join(';')),
    ].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const ReportsTab: React.FC<ReportsTabProps> = ({
  warehouse,
  workOrders,
  sales,
  clients,
  staff,
  tasks,
  receipts,
  adjustments,
  transfers,
  salaryAccruals,
  timesheets,
  services = [],
  supplierOrders = [],
  customerOrders = [],
  settings,
  onOpenWorkOrder,
  onCreateSupplierOrder,
}) => {
  const [activeReport, setActiveReport] = useState<ReportTabId>('summary');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [whFilter, setWhFilter] = useState('all');
  const [salesStatsMode, setSalesStatsMode] = useState<'all' | 'products' | 'services'>('all');
  const [trendMetric, setTrendMetric] = useState<'profit' | 'revenue' | 'orders'>('profit');
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [woCols, setWoCols] = useState<Record<string, boolean>>({
    number: true,
    start: true,
    client: true,
    vehicle: true,
    total: true,
    status: true,
    comment: true,
    vin: false,
    mileage: false,
  });

  const activeWarehouse = useMemo(() => warehouse.filter((w) => !w.deleted), [warehouse]);
  const activeStaff = useMemo(() => staff.filter((s) => !s.deleted), [staff]);
  const today = todayIso();

  const inRange = (iso?: string) => {
    if (!iso) return true;
    const d = iso.slice(0, 10);
    if (dateFrom && d < dateFrom) return false;
    if (dateTo && d > dateTo) return false;
    return true;
  };

  const filteredWOs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workOrders.filter((w) => {
      if (!inRange(w.startDateTime)) return false;
      if (
        q &&
        !(w.number + ' ' + w.clientName + ' ' + w.vehicleModel + ' ' + w.vehiclePlate)
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [workOrders, dateFrom, dateTo, search]);

  const filteredSales = useMemo(
    () => sales.filter((s) => inRange(s.date)),
    [sales, dateFrom, dateTo]
  );

  // Core KPI metrics (ZERO cashbox / payment intake)
  const stockCostTotal = useMemo(
    () => activeWarehouse.reduce((s, w) => s + w.stockQty * w.purchasePrice, 0),
    [activeWarehouse]
  );
  const woRevenueTotal = useMemo(
    () => filteredWOs.reduce((s, w) => s + calcWorkOrderTotals(w).grandTotal, 0),
    [filteredWOs]
  );
  const salesRevenueTotal = useMemo(
    () =>
      filteredSales
        .filter((s) => s.status !== 'cancelled')
        .reduce((s, x) => s + calcSaleTotals(x).total, 0),
    [filteredSales]
  );
  const totalStaffSalaries = useMemo(() => {
    let sum = salaryAccruals.filter((a) => inRange(a.date)).reduce((s, a) => s + a.amount, 0);
    for (const wo of filteredWOs) {
      for (const srv of wo.services) sum += calcServiceLineSalary(srv);
    }
    return sum;
  }, [filteredWOs, salaryAccruals, dateFrom, dateTo]);

  const grossProfitRows = useMemo(() => {
    return filteredWOs.map((wo) => {
      const totals = calcWorkOrderTotals(wo);
      const cogs = wo.products.reduce((s, p) => s + p.qty * p.purchasePrice, 0);
      const salary = wo.services.reduce((s, l) => s + calcServiceLineSalary(l), 0);
      const profit = Math.round(totals.grandTotal - cogs - salary);
      return { wo, total: totals.grandTotal, cogs, salary, profit };
    });
  }, [filteredWOs]);

  const totalGrossProfit = useMemo(
    () => grossProfitRows.reduce((s, r) => s + r.profit, 0),
    [grossProfitRows]
  );

  const requiredRows = useMemo(
    () => calcRequiredOrders(activeWarehouse, workOrders, false, supplierOrders, customerOrders),
    [activeWarehouse, workOrders, supplierOrders, customerOrders]
  );

  const splusGrossProfit = useMemo(
    () => calcGrossProfitReport(filteredWOs, filteredSales, activeWarehouse, services, staff, settings),
    [filteredWOs, filteredSales, activeWarehouse, services, staff, settings]
  );

  const splusSalarySummary = useMemo(
    () => calcCompanySalarySummary(filteredWOs, filteredSales, services, staff, timesheets, settings),
    [filteredWOs, filteredSales, services, staff, timesheets, settings]
  );

  const stockBalanceRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeWarehouse.filter((w) => {
      if (whFilter !== 'all' && w.warehouse !== whFilter) return false;
      if (q && !(w.name + ' ' + w.oem + ' ' + w.category).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [activeWarehouse, whFilter, search]);

  const movementRows = useMemo(() => {
    const rows: {
      date: string;
      name: string;
      oem: string;
      doc: string;
      warehouse: string;
      qty: number;
      price: number;
      total: number;
    }[] = [];
    for (const r of receipts) {
      if (!inRange(r.date)) continue;
      rows.push({
        date: r.date,
        name: r.itemName,
        oem: activeWarehouse.find((w) => w.id === r.itemId)?.oem ?? '',
        doc: 'Поступление (' + r.supplier + ')',
        warehouse: 'Основной склад',
        qty: r.qty,
        price: r.purchasePrice,
        total: r.qty * r.purchasePrice,
      });
    }
    for (const tr of transfers) {
      if (!inRange(tr.date)) continue;
      for (const l of tr.lines) {
        rows.push({
          date: tr.date,
          name: l.name,
          oem: l.oem,
          doc: 'Перемещение №' + tr.number + ' (' + tr.fromWarehouse + ' → ' + tr.toWarehouse + ')',
          warehouse: tr.toWarehouse,
          qty: l.qty,
          price: 0,
          total: 0,
        });
      }
    }
    for (const adj of adjustments) {
      if (!inRange(adj.date)) continue;
      rows.push({
        date: adj.date,
        name: adj.itemName,
        oem: '',
        doc: 'Корректировка: ' + adj.reason,
        warehouse: adj.warehouse || 'Основной склад',
        qty: adj.delta,
        price: 0,
        total: adj.totalAmount ?? 0,
      });
    }
    for (const wo of filteredWOs) {
      for (const p of wo.products) {
        rows.push({
          date: wo.startDateTime,
          name: p.name,
          oem: p.oem,
          doc: 'Заказ-наряд №' + wo.number,
          warehouse: p.warehouse,
          qty: -p.qty,
          price: p.price,
          total: p.qty * p.price,
        });
      }
    }
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [receipts, transfers, adjustments, filteredWOs, activeWarehouse, dateFrom, dateTo]);

  const allAppeals = useMemo(() => {
    const out: {
      date: string;
      type: string;
      direction: string;
      clientName: string;
      phone: string;
      comment: string;
      responsible: string;
    }[] = [];
    for (const c of clients) {
      for (const ap of c.appeals ?? []) {
        if (!inRange(ap.date)) continue;
        out.push({
          date: ap.date,
          type: ap.type,
          direction: ap.direction,
          clientName: c.name,
          phone: c.phone,
          comment: ap.comment,
          responsible: ap.responsible ?? 'Администратор',
        });
      }
    }
    return out.sort((a, b) => b.date.localeCompare(a.date));
  }, [clients, dateFrom, dateTo]);

  const recommendationsRows = useMemo(() => {
    const out: {
      date: string;
      orderNumber: string;
      client: string;
      phone: string;
      vehicle: string;
      text: string;
      urgency: string;
    }[] = [];
    for (const wo of filteredWOs) {
      for (const rec of wo.recommendations) {
        out.push({
          date: wo.startDateTime,
          orderNumber: wo.number,
          client: wo.clientName,
          phone: wo.clientPhone,
          vehicle: wo.vehicleModel + ' (' + wo.vehiclePlate + ')',
          text: rec.text,
          urgency: rec.urgency || 'Средняя',
        });
      }
    }
    return out;
  }, [filteredWOs]);

  const handleExportCurrent = () => {
    if (activeReport === 'timesheet') {
      downloadCsv(
        'tabel.csv',
        ['№', 'Сотрудник', 'Должность', 'Отработано дней', 'Отработано часов', 'Выходные', 'Больничные', 'Отпуск', 'Прогулы', 'Командировки'],
        activeStaff.map((s, idx) => {
          const t = summarizeTimesheet(timesheets, s.id, dateFrom, dateTo);
          return [idx + 1, s.name, s.role, t.workedDays, t.workedHours, t.daysOff, t.sick, t.vacation, t.absent, t.trips];
        })
      );
      return;
    }
    if (activeReport === 'stock_balance') {
      downloadCsv(
        'ostatok_na_skladah.csv',
        ['Категория', 'Наименование', 'Производитель', 'Артикул', 'Склад', 'Количество', 'Цена', 'Всего'],
        stockBalanceRows.map((w) => [
          w.category,
          w.name,
          w.manufacturer,
          w.oem,
          w.warehouse,
          w.stockQty,
          w.salePrice,
          w.stockQty * w.salePrice,
        ])
      );
      return;
    }
    if (activeReport === 'gross_profit') {
      downloadCsv(
        'valovaya_pribyl.csv',
        ['Дата', 'Документ', 'Контрагент', 'Автомобиль', 'Сумма', 'Себестоимость', 'Зарплата', 'Прибыль'],
        grossProfitRows.map((r) => [
          r.wo.startDateTime,
          'ЗН №' + r.wo.number,
          r.wo.clientName,
          r.wo.vehicleModel,
          r.total,
          r.cogs,
          r.salary,
          r.profit,
        ])
      );
      return;
    }
    downloadCsv(
      'otchet_' + activeReport + '.csv',
      ['№ ЗН', 'Дата', 'Контрагент', 'Автомобиль', 'Сумма (₽)', 'Статус'],
      filteredWOs.map((w) => [
        w.number,
        w.startDateTime,
        w.clientName,
        w.vehicleModel,
        calcWorkOrderTotals(w).grandTotal,
        settings.statuses.find((s) => s.id === w.status)?.shortLabel ?? w.status,
      ])
    );
  };

  // Monthly demo trend points for SVG chart in Сводный
  const monthlySeries = useMemo(() => {
    const months = ['Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
    const baseRev = Math.max(120000, woRevenueTotal + salesRevenueTotal);
    const factors = [0.68, 0.74, 0.82, 0.79, 0.91, 1];
    return months.map((m, i) => ({
      label: m,
      revenue: Math.round(baseRev * factors[i]!),
      profit: Math.round(Math.max(45000, totalGrossProfit) * factors[i]!),
      orders: Math.max(6, Math.round(filteredWOs.length * factors[i]! * 1.4)),
    }));
  }, [woRevenueTotal, salesRevenueTotal, totalGrossProfit, filteredWOs.length]);

  const maxTrendVal = Math.max(
    1,
    ...monthlySeries.map((p) =>
      trendMetric === 'profit' ? p.profit : trendMetric === 'revenue' ? p.revenue : p.orders
    )
  );

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Отчёты</h1>
          <p>16 аналитических отчётов сервиса (без «Истории касс» и кассовых операций)</p>
        </div>
        <div className="header-actions-inline">
          <RuDateInput

            className="date-input-sm"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="Дата с"
          />
          <RuDateInput

            className="date-input-sm"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="Дата по"
          />
          <DateRangePresets from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
          {activeReport === 'work_orders' && (
            <div className="col-picker-wrap">
              <button
                type="button"
                className="btn-outline"
                onClick={() => setColPickerOpen((v) => !v)}
              >
                Столбцы ▾
              </button>
              {colPickerOpen && (
                <div className="col-picker-menu">
                  {Object.keys(woCols).map((k) => (
                    <label key={k} className="col-picker-item">
                      <input
                        type="checkbox"
                        checked={Boolean(woCols[k])}
                        onChange={(e) => setWoCols((p) => ({ ...p, [k]: e.target.checked }))}
                      />
                      <span>{k}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}
          <button type="button" className="btn-outline" onClick={handleExportCurrent}>
            Экспорт CSV
          </button>
          <ListPrintButton settings={settings} title="auto" />
        </div>
      </div>

      {/* 16 Non-Cash Splus Report Tabs */}
      <div className="subtabs-bar scrollable-subtabs report-tabs-strip">
        {REPORT_TABS.map((rt) => (
          <button
            key={rt.id}
            type="button"
            className={'subtab-btn ' + (activeReport === rt.id ? 'active' : '')}
            onClick={() => setActiveReport(rt.id)}
          >
            {rt.label}
          </button>
        ))}
      </div>

      {/* 1. СВОДНЫЙ */}
      {activeReport === 'summary' && (
        <div className="reports-summary-wrap">
          <div className="kpi-grid-5">
            <div className="kpi-card">
              <span className="kpi-label">Склады (в закупе)</span>
              <strong className="kpi-val mono">{formatMoney(stockCostTotal)}</strong>
              <span className="kpi-sub">{activeWarehouse.length} позиций</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Оборот по заказ-нарядам</span>
              <strong className="kpi-val mono">{formatMoney(woRevenueTotal)}</strong>
              <span className="kpi-sub">{filteredWOs.length} заказ-нарядов</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Отгрузки (Продажи)</span>
              <strong className="kpi-val mono">{formatMoney(salesRevenueTotal)}</strong>
              <span className="kpi-sub">{filteredSales.length} документов</span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">Начисления сотрудникам</span>
              <strong className="kpi-val mono">{formatMoney(totalStaffSalaries)}</strong>
              <span className="kpi-sub">{activeStaff.length} сотрудников</span>
            </div>
            <div className="kpi-card kpi-accent">
              <span className="kpi-label">Валовая прибыль</span>
              <strong className="kpi-val mono">{formatMoney(totalGrossProfit)}</strong>
              <span className="kpi-sub">ЗН минус закуп и ФОТ</span>
            </div>
          </div>

          <div className="charts-grid-2">
            {/* Воронка продаж */}
            <div className="chart-panel">
              <h3>Воронка продаж</h3>
              <div className="funnel-bars">
                {[
                  { label: 'Всего обращений', val: Math.max(allAppeals.length + 12, filteredWOs.length + 6), pct: 100, color: '#2563eb' },
                  { label: 'Обработано обращений', val: Math.max(allAppeals.length + 9, filteredWOs.length + 3), pct: 82, color: '#3b82f6' },
                  { label: 'Создано заказ-нарядов', val: filteredWOs.length, pct: 64, color: '#0ea5e9' },
                  {
                    label: 'Выполнено заказ-нарядов',
                    val: filteredWOs.filter((w) => w.status.startsWith('completed')).length,
                    pct: 46,
                    color: '#16a34a',
                  },
                ].map((step) => (
                  <div key={step.label} className="funnel-row">
                    <div className="funnel-meta">
                      <span>{step.label}</span>
                      <strong className="mono">{step.val}</strong>
                    </div>
                    <div className="funnel-track">
                      <div
                        className="funnel-fill"
                        style={{ width: step.pct + '%', backgroundColor: step.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Упущенная выгода */}
            <div className="chart-panel">
              <h3>Упущенная выгода (дефицит и отложенные рекомендации)</h3>
              <div className="funnel-bars">
                {[
                  {
                    label: 'Нет в наличии (требуется заказать)',
                    val: requiredRows.reduce((s, r) => s + r.estimatedCost, 0),
                    pct: 72,
                    color: '#ea580c',
                  },
                  {
                    label: 'Отложенные рекомендации клиентов',
                    val: recommendationsRows.length * 4200,
                    pct: 48,
                    color: '#d97706',
                  },
                  {
                    label: 'Отменённые задачи согласования',
                    val: tasks.filter((t) => t.cancelled).length * 3500,
                    pct: 22,
                    color: '#64748b',
                  },
                ].map((b) => (
                  <div key={b.label} className="funnel-row">
                    <div className="funnel-meta">
                      <span>{b.label}</span>
                      <strong className="mono">{formatMoney(b.val)}</strong>
                    </div>
                    <div className="funnel-track">
                      <div
                        className="funnel-fill"
                        style={{ width: b.pct + '%', backgroundColor: b.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Линейный график динамики */}
          <div className="chart-panel">
            <div className="chart-panel-head">
              <h3>Динамика по месяцам</h3>
              <div className="view-switcher">
                {(
                  [
                    { id: 'profit', label: 'Валовая прибыль' },
                    { id: 'revenue', label: 'Выручка' },
                    { id: 'orders', label: 'Заказ-наряды' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={'view-btn ' + (trendMetric === m.id ? 'active' : '')}
                    onClick={() => setTrendMetric(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <svg viewBox="0 0 600 180" className="trend-svg" role="img" aria-label="Динамика показателей">
              {[30, 75, 120, 155].map((y) => (
                <line key={y} x1={40} y1={y} x2={580} y2={y} stroke="#e5e7eb" strokeDasharray="3 3" />
              ))}
              <polyline
                fill="none"
                stroke="#2563eb"
                strokeWidth="3"
                points={monthlySeries
                  .map((p, idx) => {
                    const x = 65 + idx * 96;
                    const val =
                      trendMetric === 'profit'
                        ? p.profit
                        : trendMetric === 'revenue'
                        ? p.revenue
                        : p.orders;
                    const y = 150 - Math.round((val / maxTrendVal) * 115);
                    return x + ',' + y;
                  })
                  .join(' ')}
              />
              {monthlySeries.map((p, idx) => {
                const x = 65 + idx * 96;
                const val =
                  trendMetric === 'profit'
                    ? p.profit
                    : trendMetric === 'revenue'
                    ? p.revenue
                    : p.orders;
                const y = 150 - Math.round((val / maxTrendVal) * 115);
                return (
                  <g key={p.label}>
                    <circle cx={x} cy={y} r={5} fill="#2563eb" />
                    <text x={x} y={172} textAnchor="middle" fontSize="11" fill="#64748b">
                      {p.label}
                    </text>
                    <text x={x} y={y - 10} textAnchor="middle" fontSize="10" fill="#1e293b">
                      {trendMetric === 'orders' ? val : Math.round(val / 1000) + 'к'}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* 2. ОСТАТОК НА СКЛАДАХ */}
      {activeReport === 'stock_balance' && (
        <div>
          <div className="filter-bar">
            <input
              type="text"
              className="filter-search"
              placeholder="Поиск по наименованию или артикулу..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select className="post-select" value={whFilter} onChange={(e) => setWhFilter(e.target.value)}>
              <option value="all">Все склады</option>
              {Array.from(new Set(activeWarehouse.map((w) => w.warehouse))).map((wn) => (
                <option key={wn} value={wn}>
                  {wn}
                </option>
              ))}
            </select>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Категория</th>
                  <th>Наименование</th>
                  <th>Производитель</th>
                  <th>Артикул</th>
                  <th>Склад</th>
                  <th className="num">Количество</th>
                  <th className="num">Цена</th>
                  <th className="num">Всего</th>
                </tr>
              </thead>
              <tbody>
                {stockBalanceRows.map((w) => (
                  <tr key={w.id}>
                    <td>{w.category}</td>
                    <td className="font-medium">{w.name}</td>
                    <td>{w.manufacturer}</td>
                    <td className="mono">{w.oem}</td>
                    <td>{w.warehouse}</td>
                    <td className="num mono">{formatQty(w.stockQty)} {w.unit}</td>
                    <td className="num mono">{formatMoney(w.salePrice)}</td>
                    <td className="num mono font-medium">{formatMoney(w.stockQty * w.salePrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. ВЫРУЧКА И РАСХОДЫ (БЕЗ КАССЫ) */}
      {activeReport === 'revenue_expenses' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Дата документа</th>
                <th>Тип</th>
                <th>Контрагент</th>
                <th>Статья</th>
                <th className="num">Сумма</th>
              </tr>
            </thead>
            <tbody>
              {filteredWOs.map((w) => (
                <tr key={w.id}>
                  <td className="mono">{formatRuDateTime(w.startDateTime)}</td>
                  <td><span className="badge-pill badge-sale-shipped">Выручка</span></td>
                  <td>{w.clientName}</td>
                  <td>Заказ-наряд №{w.number}</td>
                  <td className="num mono font-medium">+{formatMoney(calcWorkOrderTotals(w).grandTotal)}</td>
                </tr>
              ))}
              {receipts.filter((r) => inRange(r.date)).map((r) => (
                <tr key={r.id}>
                  <td className="mono">{r.date}</td>
                  <td><span className="badge-pill badge-co-cancelled">Расход</span></td>
                  <td>{r.supplier}</td>
                  <td>Закупка: {r.itemName}</td>
                  <td className="num mono">−{formatMoney(r.qty * r.purchasePrice)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. СТАТИСТИКА ПРОДАЖ */}
      {activeReport === 'sales_stats' && (
        <div>
          <div className="subtabs-bar compact-subtabs">
            {(
              [
                { id: 'all', label: 'Общая статистика' },
                { id: 'products', label: 'Подробный по товарам' },
                { id: 'services', label: 'Подробный по услугам' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                className={'subtab-btn ' + (salesStatsMode === m.id ? 'active' : '')}
                onClick={() => setSalesStatsMode(m.id)}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Тип</th>
                  <th>Документ</th>
                  <th>Наименование</th>
                  <th className="num">Кол-во</th>
                  <th className="num">Сумма</th>
                </tr>
              </thead>
              <tbody>
                {salesStatsMode !== 'products' &&
                  filteredWOs.flatMap((wo) =>
                    wo.services.map((s) => (
                      <tr key={wo.id + '-' + s.id}>
                        <td>Услуга</td>
                        <td className="mono">ЗН №{wo.number}</td>
                        <td className="font-medium">{s.name}</td>
                        <td className="num mono">{s.qty}</td>
                        <td className="num mono">{formatMoney(s.qty * s.price * (1 - s.discountPct / 100))}</td>
                      </tr>
                    ))
                  )}
                {salesStatsMode !== 'services' &&
                  filteredWOs.flatMap((wo) =>
                    wo.products.map((p) => (
                      <tr key={wo.id + '-' + p.id}>
                        <td>Товар (ЗН)</td>
                        <td className="mono">ЗН №{wo.number}</td>
                        <td className="font-medium">{p.name}</td>
                        <td className="num mono">{formatQty(p.qty)}</td>
                        <td className="num mono">{formatMoney(p.qty * p.price * (1 - p.discountPct / 100))}</td>
                      </tr>
                    ))
                  )}
                {salesStatsMode !== 'services' &&
                  filteredSales.flatMap((sl) =>
                    sl.lines.map((l) => (
                      <tr key={sl.id + '-' + l.id}>
                        <td>Товар (Продажа)</td>
                        <td className="mono">{sl.number}</td>
                        <td className="font-medium">{l.name}</td>
                        <td className="num mono">{formatQty(l.qty)}</td>
                        <td className="num mono">{formatMoney(l.qty * l.price * (1 - l.discountPct / 100))}</td>
                      </tr>
                    ))
                  )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. ТРЕБУЕТСЯ ЗАКАЗАТЬ */}
      {activeReport === 'required_orders' && (
        <div className="data-table-wrap">
          <div style={{ padding: '10px 14px', fontSize: 12, color: '#475569', background: '#f8fafc', borderBottom: '1px solid var(--border)' }}>
            Формула Splus: <strong>Требуется = Заявки + max(0, Мин. остаток − На складе) − Заказано</strong>
          </div>
          <table className="data-table">
            <thead>
              <tr>
                <th>Артикул</th>
                <th>Производитель</th>
                <th>Наименование</th>
                <th className="num">Заявки</th>
                <th className="num">Мин. остатки</th>
                <th className="num">На складе</th>
                <th className="num">Заказано</th>
                <th className="num">Требуется</th>
                <th className="num">Оценка закупки</th>
                <th className="num">Действие</th>
              </tr>
            </thead>
            <tbody>
              {requiredRows.map((r) => {
                const item = activeWarehouse.find((w) => w.id === r.itemId);
                return (
                  <tr key={r.itemId}>
                    <td className="mono">{r.oem}</td>
                    <td className="muted-cell">{r.manufacturer ?? '—'}</td>
                    <td className="font-medium">{r.name}</td>
                    <td className="num mono">{formatQty(r.demandQty)}</td>
                    <td className="num mono">{formatQty(r.minStock)}</td>
                    <td className="num mono">{formatQty(r.stockQty)}</td>
                    <td className="num mono">{formatQty(r.orderedQty ?? 0)}</td>
                    <td className="num mono font-medium" style={{ color: '#b91c1c' }}>
                      {formatQty(r.toOrderQty)} {r.unit}
                    </td>
                    <td className="num mono">{formatMoney(r.estimatedCost)}</td>
                    <td className="num">
                      {item && (
                        <button
                          type="button"
                          className="btn-xs-outline"
                          onClick={() =>
                            onCreateSupplierOrder(item, r.toOrderQty, 'ООО «ГАЗ-Деталь Опт»')
                          }
                        >
                          + Заказать
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {requiredRows.length === 0 && (
                <tr>
                  <td colSpan={10} className="empty-table-cell">
                    Все остатки в норме — заказывать ничего не требуется
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 6. ЗАКАЗ-НАРЯДЫ (БЕЗ ОПЛАЧЕНО) */}
      {activeReport === 'work_orders' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {woCols.number && <th>№</th>}
                {woCols.start && <th>Дата начала работ</th>}
                {woCols.client && <th>Контрагент</th>}
                {woCols.vehicle && <th>Авто</th>}
                {woCols.vin && <th>VIN</th>}
                {woCols.mileage && <th className="num">Пробег</th>}
                {woCols.total && <th className="num">Сумма</th>}
                {woCols.status && <th>Статус</th>}
                {woCols.comment && <th>Комментарий</th>}
              </tr>
            </thead>
            <tbody>
              {filteredWOs.map((wo) => {
                const st = settings.statuses.find((s) => s.id === wo.status);
                return (
                  <tr key={wo.id} className="clickable-row" onClick={() => onOpenWorkOrder(wo)}>
                    {woCols.number && <td className="mono font-medium">{wo.number}</td>}
                    {woCols.start && <td className="mono">{formatRuDateTime(wo.startDateTime)}</td>}
                    {woCols.client && <td>{wo.clientName}</td>}
                    {woCols.vehicle && <td>{wo.vehicleModel} ({wo.vehiclePlate})</td>}
                    {woCols.vin && <td className="mono">{wo.vehicleVin}</td>}
                    {woCols.mileage && <td className="num mono">{wo.mileage.toLocaleString('ru-RU')}</td>}
                    {woCols.total && (
                      <td className="num mono font-medium">
                        {formatMoney(calcWorkOrderTotals(wo).grandTotal)}
                      </td>
                    )}
                    {woCols.status && <td>{st?.shortLabel ?? wo.status}</td>}
                    {woCols.comment && <td className="muted-cell">{wo.comment || '—'}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 7. ДВИЖЕНИЕ ТОВАРОВ */}
      {activeReport === 'stock_movement' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Дата документа</th>
                <th>Наименование</th>
                <th>ОЕМ</th>
                <th>Документ</th>
                <th>Склад</th>
                <th className="num">Количество</th>
                <th className="num">Сумма</th>
              </tr>
            </thead>
            <tbody>
              {movementRows.map((m, i) => (
                <tr key={i}>
                  <td className="mono">{formatRuDateTime(m.date)}</td>
                  <td className="font-medium">{m.name}</td>
                  <td className="mono">{m.oem || '—'}</td>
                  <td>{m.doc}</td>
                  <td>{m.warehouse}</td>
                  <td className="num mono">{m.qty > 0 ? '+' : ''}{formatQty(m.qty)}</td>
                  <td className="num mono">{formatMoney(m.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 8. ЗАРПЛАТЫ */}
      {activeReport === 'salaries' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div className="data-table-wrap">
            <div style={{ padding: '10px 14px', fontWeight: 600, fontSize: 13, background: '#f8fafc', borderBottom: '1px solid var(--border)' }}>
              Сводный отчёт по зарплате (движок Splus)
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Сотрудник</th>
                  <th className="num">Выработка</th>
                  <th className="num">Ответственный</th>
                  <th className="num">Оклад</th>
                  <th className="num">Табель</th>
                  <th className="num">Доп. % комп.</th>
                  <th className="num">Итого ЗП</th>
                </tr>
              </thead>
              <tbody>
                {splusSalarySummary.map((r) => (
                  <tr key={r.staffId}>
                    <td className="font-medium">{r.staffName}</td>
                    <td className="num mono">{formatMoney(r.outputPay)}</td>
                    <td className="num mono">{formatMoney(r.responsiblePay)}</td>
                    <td className="num mono">{formatMoney(r.baseSalaryPay)}</td>
                    <td className="num mono">{formatMoney(r.timesheetPay)}</td>
                    <td className="num mono">{formatMoney(r.extraCompanyPay)}</td>
                    <td className="num mono font-medium">{formatMoney(r.totalPay)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="data-table-wrap">
            <div style={{ padding: '10px 14px', fontWeight: 600, fontSize: 13, background: '#f8fafc', borderBottom: '1px solid var(--border)' }}>
              Детализация начислений по заказ-нарядам и работам
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Дата</th>
                  <th>Заказ-наряд</th>
                  <th>Авто</th>
                  <th>Сотрудник</th>
                  <th className="num">Зарплата</th>
                  <th>Правило / Комментарий</th>
                </tr>
              </thead>
              <tbody>
                {filteredWOs.flatMap((wo) => {
                  const gCost = wo.products
                    .filter((p) => p.source !== 'consumable' && p.stockGroup !== 'client')
                    .reduce((s, p) => s + (p.fifoCostTotal ?? p.qty * p.purchasePrice), 0);
                  const cCost = wo.products
                    .filter((p) => p.source === 'consumable')
                    .reduce((s, p) => s + (p.fifoCostTotal ?? p.qty * p.purchasePrice), 0);
                  const br = calcOrderSalaryBreakdown(wo, services, staff, settings, gCost, cCost);
                  return [
                    ...br.executorLines.map((el, i) => (
                      <tr key={`${wo.id}-ex-${i}`}>
                        <td className="mono">{el.date}</td>
                        <td className="mono">№{el.workOrderNumber}</td>
                        <td>{el.vehicle}</td>
                        <td className="font-medium">{el.staffName}</td>
                        <td className="num mono font-medium">{formatMoney(el.payAmount)}</td>
                        <td className="muted-cell">{el.serviceName} · {el.comment}</td>
                      </tr>
                    )),
                    ...br.responsibleLines.map((rl, i) => (
                      <tr key={`${wo.id}-rp-${i}`}>
                        <td className="mono">{wo.startDateTime.slice(0, 10)}</td>
                        <td className="mono">№{wo.number}</td>
                        <td>{wo.vehicleModel}</td>
                        <td className="font-medium">{rl.staffName}</td>
                        <td className="num mono font-medium">{formatMoney(rl.amount)}</td>
                        <td className="muted-cell">Приёмщик / ответственный · {rl.comment}</td>
                      </tr>
                    )),
                  ];
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 9. ТАБЕЛЬ */}
      {activeReport === 'timesheet' && (
        <div className="ts-report">
          <TimesheetLegend />
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>№</th>
                  <th>Сотрудник</th>
                  <th>Должность</th>
                  <th className="num">Отработано дней</th>
                  <th className="num">Отработано часов</th>
                  <th className="num">Выходные</th>
                  <th className="num">Больничные</th>
                  <th className="num">Отпуск</th>
                  <th className="num">Прогулы</th>
                  <th className="num">Командировки</th>
                </tr>
              </thead>
              <tbody>
                {activeStaff.map((s, idx) => {
                  const t = summarizeTimesheet(timesheets, s.id, dateFrom, dateTo);
                  return (
                    <tr key={s.id}>
                      <td className="mono">{idx + 1}</td>
                      <td className="font-medium">{s.name}</td>
                      <td>{s.role}</td>
                      <td className="num mono">{t.workedDays}</td>
                      <td className="num mono font-medium">{t.workedHours}</td>
                      <td className="num mono">{t.daysOff}</td>
                      <td className="num mono">{t.sick}</td>
                      <td className="num mono">{t.vacation}</td>
                      <td className="num mono">{t.absent}</td>
                      <td className="num mono">{t.trips}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 10. РЕКОМЕНДАЦИИ */}
      {activeReport === 'recommendations' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Дата</th>
                <th>ЗН</th>
                <th>Контрагент</th>
                <th>Телефон</th>
                <th>Авто</th>
                <th>Рекомендация</th>
                <th>Срочность</th>
              </tr>
            </thead>
            <tbody>
              {recommendationsRows.map((r, i) => (
                <tr key={i}>
                  <td className="mono">{formatRuDateTime(r.date)}</td>
                  <td className="mono">№{r.orderNumber}</td>
                  <td className="font-medium">{r.client}</td>
                  <td className="mono">{r.phone}</td>
                  <td>{r.vehicle}</td>
                  <td>{r.text}</td>
                  <td>{r.urgency}</td>
                </tr>
              ))}
              {recommendationsRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-table-cell">Рекомендаций за период нет</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 11. ВАЛОВАЯ ПРИБЫЛЬ */}
      {activeReport === 'gross_profit' && (
        <div className="data-table-wrap">
          <div style={{ padding: '10px 14px', fontSize: 12, color: '#475569', background: '#f8fafc', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <span>
              Формула Splus: <strong>Прибыль = Сумма со скидкой − Себест. товаров (FIFO) − Себест. расходников − ЗП исполнителей − ЗП приёмщиков</strong>
            </span>
            <span className="tabular-nums">
              Рентабельность: <strong>{splusGrossProfit.marginPct}%</strong>
            </span>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Дата</th>
                  <th>Документ</th>
                  <th>Контрагент</th>
                  <th>Автомобиль</th>
                  <th className="num">Сумма со скидкой</th>
                  <th className="num">Себест. товаров (FIFO)</th>
                  <th className="num">Себест. расходников</th>
                  <th className="num">ЗП исполнителей</th>
                  <th className="num">ЗП приёмщиков</th>
                  <th className="num">Прибыль</th>
                </tr>
              </thead>
              <tbody>
                {splusGrossProfit.rows.map((r) => {
                  const matchedWo = r.docType === 'workOrder' ? workOrders.find((w) => w.id === r.docId) : undefined;
                  return (
                    <tr
                      key={r.docId}
                      className={matchedWo ? 'clickable-row' : undefined}
                      onClick={() => matchedWo && onOpenWorkOrder(matchedWo)}
                    >
                      <td className="mono">{r.date}</td>
                      <td className="mono font-medium">{r.docLabel}</td>
                      <td>{r.clientName}</td>
                      <td>{r.vehicle}</td>
                      <td className="num mono">{formatMoney(r.revenueWithDiscount)}</td>
                      <td className="num mono">{formatMoney(r.goodsCostFifo)}</td>
                      <td className="num mono">{formatMoney(r.consumablesCost)}</td>
                      <td className="num mono">{formatMoney(r.executorsPay)}</td>
                      <td className="num mono">{formatMoney(r.responsiblesPay)}</td>
                      <td className="num mono font-medium" style={{ color: r.grossProfit >= 0 ? '#15803d' : '#b91c1c' }}>
                        {formatMoney(r.grossProfit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                  <td colSpan={4}>Итого ({splusGrossProfit.rows.length} док.)</td>
                  <td className="num mono">{formatMoney(splusGrossProfit.totalRevenue)}</td>
                  <td className="num mono">{formatMoney(splusGrossProfit.totalGoodsCostFifo)}</td>
                  <td className="num mono">{formatMoney(splusGrossProfit.totalConsumablesCost)}</td>
                  <td className="num mono">{formatMoney(splusGrossProfit.totalExecutorsPay)}</td>
                  <td className="num mono">{formatMoney(splusGrossProfit.totalResponsiblesPay)}</td>
                  <td className="num mono" style={{ color: '#15803d' }}>{formatMoney(splusGrossProfit.totalGrossProfit)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}

      {/* 12. СООБЩЕНИЯ */}
      {activeReport === 'messages' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Дата</th>
                <th>Документ</th>
                <th>Текст сообщения</th>
                <th className="num">Кол-во</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {filteredWOs.slice(0, 5).map((wo) => (
                <tr key={wo.id}>
                  <td className="mono">{formatRuDateTime(wo.startDateTime)}</td>
                  <td className="mono">ЗН №{wo.number}</td>
                  <td>
                    Уведомление клиенту {wo.clientName}: статус по авто {wo.vehicleModel} ({wo.vehiclePlate})
                  </td>
                  <td className="num mono">1</td>
                  <td><span className="badge-pill badge-sale-shipped">Доставлено (демо)</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 13. ЗАДАЧИ */}
      {activeReport === 'tasks' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Исполнитель</th>
                <th className="num">Назначено</th>
                <th className="num">Просрочено</th>
                <th className="num">Выполнено</th>
                <th className="num">Отменено</th>
                <th className="num">Всего</th>
              </tr>
            </thead>
            <tbody>
              {activeStaff.map((s) => {
                const stTasks = tasks.filter((t) => t.assigneeId === s.id);
                const overdue = stTasks.filter((t) => getTaskBoardColumn(t, today) === 'overdue').length;
                const todo = stTasks.filter((t) => getTaskBoardColumn(t, today) === 'todo').length;
                const done = stTasks.filter((t) => getTaskBoardColumn(t, today) === 'done').length;
                const cancelled = stTasks.filter((t) => getTaskBoardColumn(t, today) === 'cancelled').length;
                return (
                  <tr key={s.id}>
                    <td className="font-medium">{s.name}</td>
                    <td className="num mono">{todo}</td>
                    <td className="num mono">{overdue}</td>
                    <td className="num mono">{done}</td>
                    <td className="num mono">{cancelled}</td>
                    <td className="num mono font-medium">{stTasks.length}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 14. ОБРАЩЕНИЯ */}
      {activeReport === 'appeals' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Дата создания</th>
                <th>Тип</th>
                <th>Направление</th>
                <th>Контрагент</th>
                <th>Телефон клиента</th>
                <th>Комментарий</th>
                <th>Ответственный</th>
              </tr>
            </thead>
            <tbody>
              {allAppeals.map((a, idx) => (
                <tr key={idx}>
                  <td className="mono">{formatRuDateTime(a.date)}</td>
                  <td>{a.type}</td>
                  <td>{a.direction}</td>
                  <td className="font-medium">{a.clientName}</td>
                  <td className="mono">{a.phone}</td>
                  <td>{a.comment}</td>
                  <td>{a.responsible}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 15. СТАТИСТИКА ЗАПРОСОВ */}
      {activeReport === 'requests_stats' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Источник рекламы / канал</th>
                <th className="num">Заказ-нарядов</th>
                <th className="num">Сумма (₽)</th>
              </tr>
            </thead>
            <tbody>
              {Array.from(new Set(filteredWOs.map((w) => w.adSource || 'Не указан'))).map((src) => {
                const list = filteredWOs.filter((w) => (w.adSource || 'Не указан') === src);
                const sum = list.reduce((s, w) => s + calcWorkOrderTotals(w).grandTotal, 0);
                return (
                  <tr key={src}>
                    <td className="font-medium">{src}</td>
                    <td className="num mono">{list.length}</td>
                    <td className="num mono font-medium">{formatMoney(sum)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 16. ДИСКОНТНЫЕ КАРТЫ */}
      {activeReport === 'discount_cards' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Контрагент</th>
                <th>Название карты</th>
                <th>Тип карты</th>
                <th className="num">Скидка на работы</th>
                <th className="num">Скидка на товары</th>
              </tr>
            </thead>
            <tbody>
              {clients
                .filter((c) => Boolean(c.discountCardId))
                .map((c) => {
                  const dc = settings.discountCards.find((d) => d.id === c.discountCardId);
                  return (
                    <tr key={c.id}>
                      <td className="font-medium">{c.name}</td>
                      <td>{dc?.name ?? 'Карта клиента'}</td>
                      <td>Скидочная</td>
                      <td className="num mono">{dc?.discountPct ?? 5}%</td>
                      <td className="num mono">{dc?.discountPct ?? 5}%</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
