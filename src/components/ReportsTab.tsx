import React, { useMemo, useState } from 'react';
import {
  STATUSES,
  StatusId,
  StatusMeta,
  getStatusMeta,
  WarehouseItem,
  WorkOrder,
  formatMoney,
  formatQty,
} from '../types';
import {
  calcFinancialSummary,
  calcRequiredOrders,
  exportRequiredOrdersCsv,
} from '../logic/reports';

type ReportSubTab = 'required' | 'orders' | 'revenue' | 'profit';

interface ReportsTabProps {
  statuses?: StatusMeta[];
  warehouse: WarehouseItem[];
  workOrders: WorkOrder[];
  onOpenWorkOrder: (order: WorkOrder) => void;
  onCreateSupplierOrder: (item: WarehouseItem, qty: number, supplier: string) => void;
}

export const ReportsTab: React.FC<ReportsTabProps> = ({
  statuses = STATUSES,
  warehouse,
  workOrders,
  onOpenWorkOrder,
  onCreateSupplierOrder,
}) => {
  const [subTab, setSubTab] = useState<ReportSubTab>('required');
  const [showAllWithMin, setShowAllWithMin] = useState(false);
  const [statusFilter, setStatusFilter] = useState<StatusId | 'all'>('all');

  const requiredRows = useMemo(
    () => calcRequiredOrders(warehouse, workOrders, showAllWithMin),
    [warehouse, workOrders, showAllWithMin]
  );

  const totalEstimatedOrderCost = useMemo(
    () => requiredRows.reduce((sum, r) => sum + r.estimatedCost, 0),
    [requiredRows]
  );

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return workOrders;
    return workOrders.filter((w) => w.status === statusFilter);
  }, [workOrders, statusFilter]);

  const financialAll = useMemo(() => calcFinancialSummary(workOrders), [workOrders]);
  const financialFiltered = useMemo(
    () => calcFinancialSummary(filteredOrders),
    [filteredOrders]
  );

  const handleDownloadCsv = () => {
    const csv = exportRequiredOrdersCsv(requiredRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trebuetsya-zakazat-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Отчёты</h1>
          <p>
            Живые расчёты по складу, открытым заявкам, выручке, себестоимости и ФОТ мастеров
          </p>
        </div>
      </div>

      <div className="subtabs-bar no-print">
        <button
          type="button"
          className={`subtab-btn ${subTab === 'required' ? 'active' : ''}`}
          onClick={() => setSubTab('required')}
        >
          Требуется заказать ({requiredRows.filter((r) => r.toOrderQty > 0).length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'orders' ? 'active' : ''}`}
          onClick={() => setSubTab('orders')}
        >
          Заказ-наряды ({workOrders.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'revenue' ? 'active' : ''}`}
          onClick={() => setSubTab('revenue')}
        >
          Выручка и расходы
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'profit' ? 'active' : ''}`}
          onClick={() => setSubTab('profit')}
        >
          Валовая прибыль
        </button>
      </div>

      {/* SUBTAB 1: REQUIRED ORDERS */}
      {subTab === 'required' && (
        <div>
          <div className="report-toolbar no-print">
            <div className="report-toolbar-left">
              <button
                type="button"
                className="btn-primary"
                onClick={handleDownloadCsv}
              >
                Экспорт CSV (Excel)
              </button>
              <button
                type="button"
                className="btn-outline"
                onClick={() => window.print()}
              >
                Печать
              </button>
              <label className="filter-check">
                <input
                  type="checkbox"
                  checked={showAllWithMin}
                  onChange={(e) => setShowAllWithMin(e.target.checked)}
                />
                <span>Показать все позиции с мин. остатком</span>
              </label>
            </div>
            <div className="report-kpi-inline">
              Оценка закупки: <strong>{formatMoney(totalEstimatedOrderCost)}</strong>
            </div>
          </div>

          <div className="formula-hint">
            Формула расчёта: <b>К заказу = max(0, (Мин. остаток + Заявки в открытых нарядах) − Наличие)</b>
          </div>

          <div className="card-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Наименование</th>
                  <th>OEM</th>
                  <th>Ед.</th>
                  <th>Наличие</th>
                  <th>Заявки</th>
                  <th>Мин. остаток</th>
                  <th>К заказу</th>
                  <th>Оценка закупки</th>
                  <th className="no-print">Действие</th>
                </tr>
              </thead>
              <tbody>
                {requiredRows.map((row) => {
                  const wh = warehouse.find((w) => w.id === row.itemId);
                  return (
                    <tr key={row.itemId}>
                      <td className="td-bold">{row.name}</td>
                      <td className="td-mono">{row.oem || '—'}</td>
                      <td>{row.unit}</td>
                      <td className="td-num">{formatQty(row.stockQty)}</td>
                      <td className="td-num">
                        {row.demandQty > 0 ? (
                          <strong className="text-primary">{formatQty(row.demandQty)}</strong>
                        ) : (
                          '0'
                        )}
                      </td>
                      <td className="td-num">{formatQty(row.minStock)}</td>
                      <td className="td-num">
                        {row.toOrderQty > 0 ? (
                          <span className="stock-badge stock-critical">
                            {formatQty(row.toOrderQty)} {row.unit}
                          </span>
                        ) : (
                          <span className="stock-badge stock-ok">0</span>
                        )}
                      </td>
                      <td className="td-num td-bold">{formatMoney(row.estimatedCost)}</td>
                      <td className="no-print">
                        {row.toOrderQty > 0 && wh && (
                          <button
                            type="button"
                            className="btn-outline btn-sm"
                            onClick={() =>
                              onCreateSupplierOrder(wh, row.toOrderQty, 'Основной поставщик')
                            }
                          >
                            В заказ
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {requiredRows.length === 0 && (
                  <tr>
                    <td colSpan={9} className="empty-row">
                      Дефицита по складу нет — все остатки выше минимума
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 2: WORK ORDERS SUMMARY */}
      {subTab === 'orders' && (
        <div>
          <div className="filter-bar no-print">
            <select
              className="status-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusId | 'all')}
            >
              <option value="all">Все статусы ({workOrders.length})</option>
              {statuses.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
            <div className="report-kpi-inline">
              Итого по выборке: <strong>{formatMoney(financialFiltered.totalRevenue)}</strong>
            </div>
          </div>

          <div className="card-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>№</th>
                  <th>Дата</th>
                  <th>Статус</th>
                  <th>Клиент</th>
                  <th>Госномер</th>
                  <th>Услуги</th>
                  <th>Товары</th>
                  <th>Сумма</th>
                </tr>
              </thead>
              <tbody>
                {financialFiltered.rows.map((r) => {
                  const wo = workOrders.find((w) => w.id === r.orderId);
                  const st = getStatusMeta(statuses, r.status);
                  return (
                    <tr
                      key={r.orderId}
                      className="clickable-row"
                      onClick={() => wo && onOpenWorkOrder(wo)}
                    >
                      <td className="td-bold">№{r.number}</td>
                      <td>{r.date}</td>
                      <td>
                        <span className="status-pill" style={{ backgroundColor: st.color }}>
                          {st.shortLabel}
                        </span>
                      </td>
                      <td>{r.clientName}</td>
                      <td className="td-mono">{r.vehiclePlate}</td>
                      <td className="td-num">{formatMoney(r.servicesTotal)}</td>
                      <td className="td-num">{formatMoney(r.productsTotal)}</td>
                      <td className="td-num td-bold">{formatMoney(r.grandTotal)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB 3: REVENUE & EXPENSES */}
      {subTab === 'revenue' && (
        <div>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Выручка по услугам</div>
              <div className="kpi-value">{formatMoney(financialAll.servicesRevenue)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Выручка по товарам</div>
              <div className="kpi-value">{formatMoney(financialAll.productsRevenue)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Себестоимость товаров (закупка)</div>
              <div className="kpi-value text-danger">
                −{formatMoney(financialAll.productsCost)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">ФОТ мастеров</div>
              <div className="kpi-value text-danger">−{formatMoney(financialAll.laborFot)}</div>
            </div>
          </div>

          <div className="kpi-grid" style={{ marginTop: 12 }}>
            <div className="kpi-card">
              <div className="kpi-label">Общая сумма нарядов</div>
              <div className="kpi-value">{formatMoney(financialAll.totalRevenue)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Оплачено клиентами</div>
              <div className="kpi-value text-success">{formatMoney(financialAll.paidTotal)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">К доплате (дебиторка)</div>
              <div className="kpi-value">{formatMoney(financialAll.unpaidTotal)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Валовая прибыль</div>
              <div className="kpi-value text-success">
                {formatMoney(financialAll.grossProfit)} ({financialAll.marginPct}%)
              </div>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 4: GROSS PROFIT */}
      {subTab === 'profit' && (
        <div>
          <div className="kpi-grid" style={{ marginBottom: 14 }}>
            <div className="kpi-card">
              <div className="kpi-label">Выручка (все наряды)</div>
              <div className="kpi-value">{formatMoney(financialAll.totalRevenue)}</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Закупка запчастей + ФОТ</div>
              <div className="kpi-value">
                {formatMoney(financialAll.productsCost + financialAll.laborFot)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Валовая прибыль</div>
              <div className="kpi-value text-success">
                {formatMoney(financialAll.grossProfit)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Рентабельность</div>
              <div className="kpi-value">{financialAll.marginPct}%</div>
            </div>
          </div>

          <div className="card-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Наряд</th>
                  <th>Статус</th>
                  <th>Клиент</th>
                  <th>Выручка</th>
                  <th>Себестоимость</th>
                  <th>ФОТ мастеров</th>
                  <th>Валовая прибыль</th>
                </tr>
              </thead>
              <tbody>
                {financialAll.rows.map((r) => {
                  const wo = workOrders.find((w) => w.id === r.orderId);
                  const st = getStatusMeta(statuses, r.status);
                  return (
                    <tr
                      key={r.orderId}
                      className="clickable-row"
                      onClick={() => wo && onOpenWorkOrder(wo)}
                    >
                      <td className="td-bold">№{r.number}</td>
                      <td>
                        <span className="status-pill" style={{ backgroundColor: st.color }}>
                          {st.shortLabel}
                        </span>
                      </td>
                      <td>{r.clientName}</td>
                      <td className="td-num">{formatMoney(r.grandTotal)}</td>
                      <td className="td-num td-muted">{formatMoney(r.productCost)}</td>
                      <td className="td-num td-muted">{formatMoney(r.laborFot)}</td>
                      <td className="td-num td-bold text-success">
                        {formatMoney(r.grossProfit)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
