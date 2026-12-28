import { catalogColor, catalogLabel } from '../logic/statusCatalog';
import { isColumnVisible } from '../logic/appSettings';
import React, { useEffect, useMemo, useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useDraftRemoval } from './useDraftRemoval';
import {
  CUSTOMER_ORDER_STATUS_LABELS,
  ClientRecord,
  CrmSettings,
  CustomerOrder,
  CustomerOrderStatus,
  SALE_KIND_LABELS,
  SALE_STATUS_LABELS,
  Sale,
  SaleLine,
  SaleStatus,
  WarehouseItem,
  formatMoney,
  formatMoneyExact,
  formatQty,
  formatRuDateTime,
  makeId,
} from '../types';
import {
  calcSaleLineTotal,
  calcSaleTotals,
  createEmptyCustomerOrder,
  createEmptySale,
  exportCustomerOrdersCsv,
  exportSalesCsv,
  filterCustomerOrders,
  filterSales,
  makeSaleLine,
} from '../logic/sales';

type SalesSubTab = 'sales' | 'orders';
type SalePrintType = 'torg12' | 'upd' | 'invoice';

interface SalesTabProps {
  sales: Sale[];
  customerOrders: CustomerOrder[];
  clients: ClientRecord[];
  warehouse: WarehouseItem[];
  settings: CrmSettings;
  onSaveSale: (sale: Sale, isNew: boolean) => void;
  onDeleteSale: (saleId: string) => void;
  onSaveCustomerOrder: (order: CustomerOrder, isNew: boolean) => void;
  onDeleteCustomerOrder: (orderId: string) => void;
  onConvertOrderToSale: (order: CustomerOrder) => void;
}

const SALE_COLUMNS = [
  { id: 'number', label: '№' },
  { id: 'date', label: 'Дата создания' },
  { id: 'client', label: 'Контрагент' },
  { id: 'kind', label: 'Тип' },
  { id: 'status', label: 'Статус' },
  { id: 'total', label: 'Сумма' },
  { id: 'comment', label: 'Комментарий' },
] as const;

const ORDER_COLUMNS = [
  { id: 'number', label: '№' },
  { id: 'createdAt', label: 'Дата создания' },
  { id: 'deliveryDate', label: 'Дата поставки' },
  { id: 'client', label: 'Контрагент' },
  { id: 'phone', label: 'Телефон' },
  { id: 'total', label: 'Сумма' },
  { id: 'status', label: 'Статус' },
  { id: 'comment', label: 'Комментарий' },
] as const;

function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const SalesTab: React.FC<SalesTabProps> = ({
  sales,
  customerOrders,
  clients,
  warehouse,
  settings,
  onSaveSale,
  onDeleteSale,
  onSaveCustomerOrder,
  onDeleteCustomerOrder,
  onConvertOrderToSale,
}) => {
  const [subTab, setSubTab] = useState<SalesSubTab>('sales');
  const [search, setSearch] = useState('');
  const [saleStatus, setSaleStatus] = useState<SaleStatus | 'all'>('all');
  const [orderStatus, setOrderStatus] = useState<CustomerOrderStatus | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [visibleSaleCols, setVisibleSaleCols] = useState<Record<string, boolean>>({
    number: true,
    date: true,
    client: true,
    kind: true,
    status: true,
    total: true,
    comment: true,
  });
  const [visibleOrderCols, setVisibleOrderCols] = useState<Record<string, boolean>>({
    number: true,
    createdAt: true,
    deliveryDate: true,
    client: true,
    phone: true,
    total: true,
    status: true,
    comment: true,
  });

  useEffect(() => {
    setVisibleSaleCols((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) next[key] = isColumnVisible(settings, 'sales', key);
      return next;
    });
    setVisibleOrderCols((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) next[key] = isColumnVisible(settings, 'customerOrders', key);
      return next;
    });
  }, [settings]);

  const [editingSale, setEditingSale] = useState<{ data: Sale; isNew: boolean } | null>(null);
  const [editingOrder, setEditingOrder] = useState<{ data: CustomerOrder; isNew: boolean } | null>(null);
  const [printDoc, setPrintDoc] = useState<{ sale: Sale; form: SalePrintType } | null>(null);
  const [partPickId, setPartPickId] = useState('');

  const activeWarehouse = useMemo(() => warehouse.filter((w) => !w.deleted), [warehouse]);

  const filteredSales = useMemo(
    () => filterSales(sales, { search, status: saleStatus, kind: 'all', dateFrom, dateTo }, clients),
    [sales, search, saleStatus, dateFrom, dateTo, clients]
  );

  const filteredOrders = useMemo(
    () => filterCustomerOrders(customerOrders, search, orderStatus),
    [customerOrders, search, orderStatus]
  );

  const salesSum = useMemo(
    () => filteredSales.reduce((s, item) => s + calcSaleTotals(item).total, 0),
    [filteredSales]
  );
  const ordersSum = useMemo(
    () => filteredOrders.reduce((s, item) => s + calcSaleTotals(item).total, 0),
    [filteredOrders]
  );

  const addLineToSale = () => {
    if (!editingSale) return;
    const item = activeWarehouse.find((w) => w.id === (partPickId || activeWarehouse[0]?.id));
    if (!item) return;
    const line = makeSaleLine(item, editingSale.data.kind);
    setEditingSale({
      ...editingSale,
      data: { ...editingSale.data, lines: [...editingSale.data.lines, line] },
    });
  };

  const addLineToOrder = () => {
    if (!editingOrder) return;
    const item = activeWarehouse.find((w) => w.id === (partPickId || activeWarehouse[0]?.id));
    if (!item) return;
    const line: SaleLine = makeSaleLine(item, 'retail');
    setEditingOrder({
      ...editingOrder,
      data: { ...editingOrder.data, lines: [...editingOrder.data.lines, line] },
    });
  };

    const removeSaleLine = useDraftRemoval(editingSale, setEditingSale);
  const removeOrderLine = useDraftRemoval(editingOrder, setEditingOrder);

    const { confirm: confirmPosting } = useConfirm();
  const lineError = (lines: SaleLine[]): string => {
    if (lines.length === 0) return 'Добавьте хотя бы один товар.';
    if (lines.some((l) => !Number.isFinite(l.qty) || l.qty <= 0)) return 'Количество каждого товара должно быть больше 0.';
    if (lines.some((l) => !Number.isFinite(l.price) || l.price < 0)) return 'Цена товара не может быть отрицательной.';
    if (lines.some((l) => !Number.isFinite(l.discountPct) || l.discountPct < 0 || l.discountPct > 100)) return 'Скидка должна быть от 0 до 100%.';
    return '';
  };
  const saleGuard = useUnsavedChanges({
    id: 'sale',
    open: Boolean(editingSale),
    session: editingSale?.data.id,
    name: editingSale ? (editingSale.isNew ? 'Новая продажа' : 'Продажа №' + editingSale.data.number) : 'Продажа',
    value: editingSale?.data ?? null,
    errors: editingSale ? {
      lines: lineError(editingSale.data.lines),
      discount: (!Number.isFinite(editingSale.data.discountPct) || editingSale.data.discountPct < 0 || editingSale.data.discountPct > 100) && 'Скидка должна быть от 0 до 100%.',
    } : {},
    save: async () => {
      if (!editingSale) return false;
      const sale = editingSale.data;
      const previous = sales.find((s) => s.id === sale.id);
      const changedLines = !previous || JSON.stringify(previous.lines.map((l) => [l.itemId, l.qty])) !== JSON.stringify(sale.lines.map((l) => [l.itemId, l.qty]));
      if (sale.status === 'shipped' && (previous?.status !== 'shipped' || changedLines)) {
        const ok = await confirmPosting({
          kind: 'action',
          title: 'Провести отгрузку продажи №' + sale.number + '?',
          description: 'Товары из продажи (' + sale.lines.length + ' поз.) будут списаны со склада по партиям FIFO. Продажа попадёт в отчёты.',
          confirmLabel: 'Провести отгрузку',
        });
        if (!ok) return false;
      }
      onSaveSale(sale, editingSale.isNew);
      setEditingSale(null);
      return true;
    },
    close: () => setEditingSale(null),
  });
  const orderGuard = useUnsavedChanges({
    id: 'customer-order',
    open: Boolean(editingOrder),
    session: editingOrder?.data.id,
    name: editingOrder ? (editingOrder.isNew ? 'Новый заказ клиента' : 'Заказ клиента №' + editingOrder.data.number) : 'Заказ клиента',
    value: editingOrder?.data ?? null,
    errors: editingOrder ? {
      client: !editingOrder.data.clientId && !editingOrder.data.clientName.trim() && 'Выберите контрагента.',
      lines: lineError(editingOrder.data.lines),
    } : {},
    save: () => {
      if (!editingOrder) return false;
      onSaveCustomerOrder(editingOrder.data, editingOrder.isNew);
      setEditingOrder(null);
      return true;
    },
    close: () => setEditingOrder(null),
  });

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Продажи</h1>
          <p>Отгрузки со склада и заказы клиентов (без кассы и приёма оплаты)</p>
        </div>
        <div className="header-actions-inline">
          <button
            type="button"
            className="btn-outline"
            onClick={() =>
              subTab === 'sales'
                ? downloadCsv('prodazhi.csv', exportSalesCsv(filteredSales))
                : downloadCsv('zakazy_klientov.csv', exportCustomerOrdersCsv(filteredOrders))
            }
          >
            Экспорт CSV
          </button>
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
                {(subTab === 'sales' ? SALE_COLUMNS : ORDER_COLUMNS).map((col) => {
                  const map = subTab === 'sales' ? visibleSaleCols : visibleOrderCols;
                  return (
                    <label key={col.id} className="col-picker-item">
                      <input
                        type="checkbox"
                        checked={Boolean(map[col.id])}
                        onChange={(e) => {
                          if (subTab === 'sales') {
                            setVisibleSaleCols((p) => ({ ...p, [col.id]: e.target.checked }));
                          } else {
                            setVisibleOrderCols((p) => ({ ...p, [col.id]: e.target.checked }));
                          }
                        }}
                      />
                      <span>{col.label}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          {subTab === 'sales' ? (
            <button
              type="button"
              className="btn-primary"
              onClick={() => setEditingSale({ data: createEmptySale(sales, new Date(), settings), isNew: true })}
            >
              + Добавить отгрузку
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              onClick={() =>
                setEditingOrder({ data: createEmptyCustomerOrder(customerOrders, new Date(), settings), isNew: true })
              }
            >
              + Добавить заказ
            </button>
          )}
        </div>
      </div>

      <div className="subtabs-bar">
        <button
          type="button"
          className={'subtab-btn ' + (subTab === 'sales' ? 'active' : '')}
          onClick={() => setSubTab('sales')}
        >
          Продажи ({sales.length})
        </button>
        <button
          type="button"
          className={'subtab-btn ' + (subTab === 'orders' ? 'active' : '')}
          onClick={() => setSubTab('orders')}
        >
          Заказы клиентов ({customerOrders.length})
        </button>
      </div>

      <div className="filter-bar">
        <input
          type="text"
          className="filter-search"
          placeholder="Поиск: №, контрагент, телефон, товар или OEM..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {subTab === 'sales' ? (
          <>
            <select
              className="post-select"
              value={saleStatus}
              onChange={(e) => setSaleStatus(e.target.value as SaleStatus | 'all')}
            >
              <option value="all">Все статусы</option>
              {(settings.saleStatuses ?? []).map((st) => (
                <option key={st.id} value={st.id}>{st.label}</option>
              ))}
            </select>
            <input
              type="date"
              className="date-input-sm"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="Дата с"
            />
            <input
              type="date"
              className="date-input-sm"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="Дата по"
            />
          </>
        ) : (
          <select
            className="post-select"
            value={orderStatus}
            onChange={(e) => setOrderStatus(e.target.value as CustomerOrderStatus | 'all')}
          >
            <option value="all">Все статусы</option>
            {(settings.customerOrderStatuses ?? []).map((st) => (
              <option key={st.id} value={st.id}>{st.label}</option>
            ))}
          </select>
        )}
      </div>

      {subTab === 'sales' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {visibleSaleCols.number && <th>№</th>}
                {visibleSaleCols.date && <th>Дата создания</th>}
                {visibleSaleCols.client && <th>Контрагент</th>}
                {visibleSaleCols.kind && <th>Тип</th>}
                {visibleSaleCols.status && <th>Статус</th>}
                {visibleSaleCols.total && <th className="num">Сумма</th>}
                {visibleSaleCols.comment && <th>Комментарий</th>}
                <th className="num">Действия</th>
              </tr>
            </thead>
            <tbody>
              {filteredSales.map((s) => {
                const totals = calcSaleTotals(s);
                return (
                  <tr key={s.id}>
                    {visibleSaleCols.number && <td className="mono font-medium">{s.number}</td>}
                    {visibleSaleCols.date && <td>{formatRuDateTime(s.date)}</td>}
                    {visibleSaleCols.client && <td>{s.clientName || 'Розничный покупатель'}</td>}
                    {visibleSaleCols.kind && <td>{SALE_KIND_LABELS[s.kind]}</td>}
                    {visibleSaleCols.status && (
                      <td>
                        <span className={'badge-pill badge-sale-' + s.status}>
                          {catalogLabel(settings.saleStatuses ?? [], s.status) || SALE_STATUS_LABELS[s.status] || s.status}
                        </span>
                      </td>
                    )}
                    {visibleSaleCols.total && (
                      <td className="num mono font-medium">{formatMoney(totals.total)}</td>
                    )}
                    {visibleSaleCols.comment && <td className="muted-cell">{s.comment || '—'}</td>}
                    <td className="num row-actions-cell">
                      <button
                        type="button"
                        className="icon-btn-sm"
                        title="Печать (ТОРГ-12 / УПД / Счёт)"
                        onClick={() => setPrintDoc({ sale: s, form: 'torg12' })}
                      >
                        🖨
                      </button>
                      <button
                        type="button"
                        className="icon-btn-sm"
                        title="Редактировать"
                        onClick={() =>
                          setEditingSale({
                            data: { ...s, lines: s.lines.map((l) => ({ ...l })) },
                            isNew: false,
                          })
                        }
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        title="Удалить"
                        onClick={() => onDeleteSale(s.id)}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredSales.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty-table-cell">
                    Нет отгрузок по выбранным фильтрам
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="table-footer-bar">
            <span>Всего: {filteredSales.length} записей</span>
            <span className="mono font-medium">Итого: {formatMoney(salesSum)}</span>
          </div>
        </div>
      )}

      {subTab === 'orders' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                {visibleOrderCols.number && <th>№</th>}
                {visibleOrderCols.createdAt && <th>Дата создания</th>}
                {visibleOrderCols.deliveryDate && <th>Дата поставки</th>}
                {visibleOrderCols.client && <th>Контрагент</th>}
                {visibleOrderCols.phone && <th>Телефон</th>}
                {visibleOrderCols.total && <th className="num">Сумма</th>}
                {visibleOrderCols.status && <th>Статус</th>}
                {visibleOrderCols.comment && <th>Комментарий</th>}
                <th className="num">Действия</th>
              </tr>
            </thead>
            <tbody>
              {filteredOrders.map((o) => {
                const totals = calcSaleTotals(o);
                return (
                  <tr key={o.id}>
                    {visibleOrderCols.number && <td className="mono font-medium">{o.number}</td>}
                    {visibleOrderCols.createdAt && <td>{formatRuDateTime(o.createdAt)}</td>}
                    {visibleOrderCols.deliveryDate && <td className="mono">{o.deliveryDate}</td>}
                    {visibleOrderCols.client && <td>{o.clientName || '—'}</td>}
                    {visibleOrderCols.phone && <td className="mono">{o.phone || '—'}</td>}
                    {visibleOrderCols.total && (
                      <td className="num mono font-medium">{formatMoney(totals.total)}</td>
                    )}
                    {visibleOrderCols.status && (
                      <td>
                        <span className={'badge-pill badge-co-' + o.status}>
                          {catalogLabel(settings.customerOrderStatuses ?? [], o.status) || CUSTOMER_ORDER_STATUS_LABELS[o.status] || o.status}
                        </span>
                      </td>
                    )}
                    {visibleOrderCols.comment && <td className="muted-cell">{o.comment || '—'}</td>}
                    <td className="num row-actions-cell">
                      {o.status !== 'shipped' && o.status !== 'cancelled' && (
                        <button
                          type="button"
                          className="btn-xs-outline"
                          title="Создать отгрузку и списать со склада"
                          onClick={async () => {
  const ok = await confirmPosting({
    kind: 'action',
    title: 'Отгрузить заказ клиента №' + o.number + '?',
    description: 'Будет создана продажа, а товары заказа (' + o.lines.length + ' поз.) спишутся со склада по партиям FIFO. Заказ получит статус «Отгружено».',
    confirmLabel: 'Отгрузить',
  });
  if (ok) onConvertOrderToSale(o);
}}
                        >
                          Отгрузить
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn-sm"
                        title="Редактировать"
                        onClick={() =>
                          setEditingOrder({
                            data: { ...o, lines: o.lines.map((l) => ({ ...l })) },
                            isNew: false,
                          })
                        }
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        title="Удалить"
                        onClick={() => onDeleteCustomerOrder(o.id)}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filteredOrders.length === 0 && (
                <tr>
                  <td colSpan={9} className="empty-table-cell">
                    Нет заказов клиентов
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="table-footer-bar">
            <span>Всего: {filteredOrders.length} записей</span>
            <span className="mono font-medium">Итого: {formatMoney(ordersSum)}</span>
          </div>
        </div>
      )}

      {editingSale && (
        <div className="modal-backdrop" {...saleGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) saleGuard.close(); }}>
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {(editingSale.isNew ? 'Новая отгрузка ' : 'Отгрузка ') + editingSale.data.number}
              </h2>
              <button type="button" className="modal-close" onClick={saleGuard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid-3">
                <label className="field-label">
                  Контрагент
                  <select
                    value={editingSale.data.clientId ?? ''}
                    onChange={(e) => {
                      const c = clients.find((x) => x.id === e.target.value);
                      setEditingSale({
                        ...editingSale,
                        data: {
                          ...editingSale.data,
                          clientId: c?.id,
                          clientName: c ? c.name : editingSale.data.clientName,
                        },
                      });
                    }}
                  >
                    <option value="">Розничный покупатель</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Тип продажи
                  <select
                    value={editingSale.data.kind}
                    onChange={(e) =>
                      setEditingSale({
                        ...editingSale,
                        data: { ...editingSale.data, kind: e.target.value as Sale['kind'] },
                      })
                    }
                  >
                    <option value="retail">Розница</option>
                    <option value="wholesale">Опт (-10%)</option>
                  </select>
                </label>
                <label className="field-label">
                  Статус (при «Отгружено» списывается склад)
                  <select
                    value={editingSale.data.status}
                    onChange={(e) =>
                      setEditingSale({
                        ...editingSale,
                        data: { ...editingSale.data, status: e.target.value as SaleStatus },
                      })
                    }
                  >
                    {(settings.saleStatuses ?? []).map((st) => (
                      <option key={st.id} value={st.id}>{st.label}</option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="inline-add-row" data-field="lines">
                <select
                  className="post-select flex-1"
                  value={partPickId || activeWarehouse[0]?.id || ''}
                  onChange={(e) => setPartPickId(e.target.value)}
                >
                  {activeWarehouse.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.oem}) — ост. {formatQty(w.stockQty)} {w.unit} · {formatMoney(w.salePrice)}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn-outline" onClick={addLineToSale}>
                  + Добавить товар
                </button>
              </div>

              <div className="data-table-wrap compact">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Наименование</th>
                      <th>OEM</th>
                      <th className="num">Кол-во</th>
                      <th className="num">Цена</th>
                      <th className="num">Скидка %</th>
                      <th className="num">Сумма</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {editingSale.data.lines.map((line) => (
                      <tr key={line.id}>
                        <td>{line.name}</td>
                        <td className="mono">{line.oem}</td>
                        <td className="num">
                          <input
                            type="number"
                            min={0.1}
                            step="any"
                            className="cell-num-input"
                            value={line.qty}
                            onChange={(e) =>
                              setEditingSale({
                                ...editingSale,
                                data: {
                                  ...editingSale.data,
                                  lines: editingSale.data.lines.map((l) =>
                                    l.id === line.id ? { ...l, qty: Number(e.target.value) } : l
                                  ),
                                },
                              })
                            }
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            min={0}
                            className="cell-num-input"
                            value={line.price}
                            onChange={(e) =>
                              setEditingSale({
                                ...editingSale,
                                data: {
                                  ...editingSale.data,
                                  lines: editingSale.data.lines.map((l) =>
                                    l.id === line.id ? { ...l, price: Number(e.target.value) } : l
                                  ),
                                },
                              })
                            }
                          />
                        </td>
                        <td className="num">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            className="cell-num-input"
                            value={line.discountPct}
                            onChange={(e) =>
                              setEditingSale({
                                ...editingSale,
                                data: {
                                  ...editingSale.data,
                                  lines: editingSale.data.lines.map((l) =>
                                    l.id === line.id
                                      ? { ...l, discountPct: Number(e.target.value) }
                                      : l
                                  ),
                                },
                              })
                            }
                          />
                        </td>
                        <td className="num mono">{formatMoney(calcSaleLineTotal(line))}</td>
                        <td className="num">
                          <button
                            type="button"
                            className="icon-btn-sm danger"
                            data-delete-action="SalesTab" onClick={() => void removeSaleLine({
  title: "Удалить «" + line.name + "» из продажи?",
  name: line.name,
  description: "Позиция исчезнет из продажи, сумма будет пересчитана. Остаток на складе изменится только после сохранения продажи.",
  remove: (cur) => cur ? { ...cur, data: { ...cur.data, lines: cur.data.lines.filter((x) => x.id !== line.id) } } : cur,
})}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    ))}
                    {editingSale.data.lines.length === 0 && (
                      <tr>
                        <td colSpan={7} className="empty-table-cell">
                          Добавьте товары со склада
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              <div className="form-grid-2">
                <label className="field-label">
                  Общая скидка на отгрузку (%)
                  <input data-field="discount"
                    type="number"
                    min={0}
                    max={100}
                    value={editingSale.data.discountPct}
                    onChange={(e) =>
                      setEditingSale({
                        ...editingSale,
                        data: { ...editingSale.data, discountPct: Number(e.target.value) },
                      })
                    }
                  />
                </label>
                <label className="field-label">
                  Комментарий
                  <input
                    type="text"
                    value={editingSale.data.comment}
                    onChange={(e) =>
                      setEditingSale({
                        ...editingSale,
                        data: { ...editingSale.data, comment: e.target.value },
                      })
                    }
                  />
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <div className="modal-footer-total">
                Итого: <strong className="mono">{formatMoney(calcSaleTotals(editingSale.data).total)}</strong>
              </div>
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={saleGuard.close}>
                  Закрыть
                </button>
                <button type="button" className="btn-primary" disabled={!saleGuard.canSave} onClick={() => void saleGuard.save()}>
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingOrder && (
        <div className="modal-backdrop" {...orderGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) orderGuard.close(); }}>
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {(editingOrder.isNew ? 'Новый заказ клиента ' : 'Заказ клиента ') + editingOrder.data.number}
              </h2>
              <button type="button" className="modal-close" onClick={orderGuard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid-3">
                <label className="field-label">
                  Контрагент
                  <select data-field="client"
                    value={editingOrder.data.clientId ?? ''}
                    onChange={(e) => {
                      const c = clients.find((x) => x.id === e.target.value);
                      setEditingOrder({
                        ...editingOrder,
                        data: {
                          ...editingOrder.data,
                          clientId: c?.id,
                          clientName: c ? c.name : editingOrder.data.clientName,
                          phone: c ? c.phone : editingOrder.data.phone,
                        },
                      });
                    }}
                  >
                    <option value="">Выбрать контрагента...</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Телефон
                  <input
                    type="text"
                    value={editingOrder.data.phone}
                    onChange={(e) =>
                      setEditingOrder({
                        ...editingOrder,
                        data: { ...editingOrder.data, phone: e.target.value },
                      })
                    }
                  />
                </label>
                <label className="field-label">
                  Дата поставки
                  <input
                    type="date"
                    value={editingOrder.data.deliveryDate}
                    onChange={(e) =>
                      setEditingOrder({
                        ...editingOrder,
                        data: { ...editingOrder.data, deliveryDate: e.target.value },
                      })
                    }
                  />
                </label>
              </div>
              <div className="form-grid-2">
                <label className="field-label">
                  Статус заказа
                  <select
                    value={editingOrder.data.status}
                    onChange={(e) =>
                      setEditingOrder({
                        ...editingOrder,
                        data: {
                          ...editingOrder.data,
                          status: e.target.value as CustomerOrderStatus,
                        },
                      })
                    }
                  >
                    {(settings.customerOrderStatuses ?? []).map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Комментарий
                  <input
                    type="text"
                    value={editingOrder.data.comment}
                    onChange={(e) =>
                      setEditingOrder({
                        ...editingOrder,
                        data: { ...editingOrder.data, comment: e.target.value },
                      })
                    }
                  />
                </label>
              </div>

              <div className="inline-add-row" data-field="lines">
                <select
                  className="post-select flex-1"
                  value={partPickId || activeWarehouse[0]?.id || ''}
                  onChange={(e) => setPartPickId(e.target.value)}
                >
                  {activeWarehouse.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.oem}) · {formatMoney(w.salePrice)}
                    </option>
                  ))}
                </select>
                <button type="button" className="btn-outline" onClick={addLineToOrder}>
                  + Добавить позицию
                </button>
              </div>

              <div className="data-table-wrap compact">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Наименование</th>
                      <th>OEM</th>
                      <th className="num">Кол-во</th>
                      <th className="num">Цена</th>
                      <th className="num">Сумма</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {editingOrder.data.lines.map((l) => (
                      <tr key={l.id}>
                        <td>{l.name}</td>
                        <td className="mono">{l.oem}</td>
                        <td className="num">
                          <input
                            type="number"
                            min={1}
                            className="cell-num-input"
                            value={l.qty}
                            onChange={(e) =>
                              setEditingOrder({
                                ...editingOrder,
                                data: {
                                  ...editingOrder.data,
                                  lines: editingOrder.data.lines.map((x) =>
                                    x.id === l.id ? { ...x, qty: Number(e.target.value) } : x
                                  ),
                                },
                              })
                            }
                          />
                        </td>
                        <td className="num mono">{formatMoney(l.price)}</td>
                        <td className="num mono">{formatMoney(calcSaleLineTotal(l))}</td>
                        <td className="num">
                          <button
                            type="button"
                            className="icon-btn-sm danger"
                            data-delete-action="SalesTab" onClick={() => void removeOrderLine({
  title: "Удалить «" + l.name + "» из заказа клиента?",
  name: l.name,
  remove: (cur) => cur ? { ...cur, data: { ...cur.data, lines: cur.data.lines.filter((x) => x.id !== l.id) } } : cur,
})}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            <div className="modal-footer">
              <div className="modal-footer-total">
                Итого: <strong className="mono">{formatMoney(calcSaleTotals(editingOrder.data).total)}</strong>
              </div>
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={orderGuard.close}>
                  Закрыть
                </button>
                <button type="button" className="btn-primary" disabled={!orderGuard.canSave} onClick={() => void orderGuard.save()}>
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {printDoc && (
        <div className="print-modal-backdrop" onClick={() => setPrintDoc(null)}>
          <div className="print-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header no-print">
              <div className="subtabs-bar compact-subtabs">
                {(
                  [
                    { id: 'torg12', label: 'ТОРГ-12' },
                    { id: 'upd', label: 'УПД' },
                    { id: 'invoice', label: 'Счёт' },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={'subtab-btn ' + (printDoc.form === f.id ? 'active' : '')}
                    onClick={() => setPrintDoc({ ...printDoc, form: f.id })}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <div className="modal-footer-btns">
                <button type="button" className="btn-primary" onClick={() => window.print()}>
                  Печать
                </button>
                <button type="button" className="modal-close" onClick={() => setPrintDoc(null)}>
                  ✕
                </button>
              </div>
            </div>
            <div className="print-sheet">
              <h2 className="print-doc-title">
                {printDoc.form === 'torg12'
                  ? 'Товарная накладная (ТОРГ-12) № ' + printDoc.sale.number
                  : printDoc.form === 'upd'
                  ? 'Универсальный передаточный документ (УПД) № ' + printDoc.sale.number
                  : 'Счёт на отгрузку № ' + printDoc.sale.number}
              </h2>
              <div className="print-info-grid">
                <div>
                  <strong>Поставщик:</strong> {settings.companyName}, ИНН {settings.companyInn},{' '}
                  {settings.companyAddress}, тел. {settings.companyPhone}
                </div>
                <div>
                  <strong>Покупатель:</strong> {printDoc.sale.clientName || 'Розничный покупатель'}
                  <br />
                  <strong>Дата документа:</strong> {formatRuDateTime(printDoc.sale.date)}
                </div>
              </div>
              <table className="data-table print-table">
                <thead>
                  <tr>
                    <th>№</th>
                    <th>Наименование</th>
                    <th>OEM</th>
                    <th className="num">Кол-во</th>
                    <th>Ед.</th>
                    <th className="num">Цена</th>
                    <th className="num">Сумма</th>
                  </tr>
                </thead>
                <tbody>
                  {printDoc.sale.lines.map((l, idx) => (
                    <tr key={l.id || makeId('pr')}>
                      <td>{idx + 1}</td>
                      <td>{l.name}</td>
                      <td className="mono">{l.oem}</td>
                      <td className="num mono">{formatQty(l.qty)}</td>
                      <td>{l.unit}</td>
                      <td className="num mono">{formatMoneyExact(l.price)}</td>
                      <td className="num mono">{formatMoneyExact(calcSaleLineTotal(l))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="print-total-row">
                <strong>Итого по документу: {formatMoneyExact(calcSaleTotals(printDoc.sale).total)}</strong>
              </div>
              <div className="print-signatures">
                <div>Отпустил: ________________________</div>
                <div>Получил: ________________________</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
