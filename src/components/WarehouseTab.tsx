import React, { useEffect, useMemo, useState } from 'react';
import {
  StockAdjustment,
  StockReceipt,
  SupplierOrder,
  WarehouseItem,
  WorkOrder,
  formatMoney,
  formatQty,
  makeId,
} from '../types';
import { getStockStatus } from '../logic/inventory';
import { calcRequiredOrders } from '../logic/reports';
import { WarehouseItemModal } from './WarehouseItemModal';

export type WhSubTab = 'stock' | 'receipts' | 'adjustments' | 'supplier_orders';

interface WarehouseTabProps {
  requestedSubTab?: WhSubTab;
  subTabSeq?: number;
  onSubTabChange?: (sub: WhSubTab) => void;
  warehouse: WarehouseItem[];
  workOrders: WorkOrder[];
  receipts: StockReceipt[];
  adjustments: StockAdjustment[];
  supplierOrders: SupplierOrder[];
  onSaveItem: (item: WarehouseItem, isNew: boolean) => void;
  onDeleteItem: (itemId: string) => void;
  onAddReceipt: (input: {
    itemId: string;
    qty: number;
    purchasePrice: number;
    supplier: string;
    comment: string;
  }) => void;
  onAddAdjustment: (input: { itemId: string; newQty: number; reason: string }) => void;
  onCreateSupplierOrder: (item: WarehouseItem, qty: number, supplier: string) => void;
  onReceiveSupplierOrder: (orderId: string) => void;
}

export const WarehouseTab: React.FC<WarehouseTabProps> = ({
  requestedSubTab,
  subTabSeq,
  onSubTabChange,
  warehouse,
  workOrders,
  receipts,
  adjustments,
  supplierOrders,
  onSaveItem,
  onDeleteItem,
  onAddReceipt,
  onAddAdjustment,
  onCreateSupplierOrder,
  onReceiveSupplierOrder,
}) => {
  const [subTab, setSubTabState] = useState<WhSubTab>(requestedSubTab ?? 'stock');
  useEffect(() => {
    if (requestedSubTab) setSubTabState(requestedSubTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedSubTab, subTabSeq]);
  const setSubTab = (sub: WhSubTab) => {
    setSubTabState(sub);
    onSubTabChange?.(sub);
  };
  const [formError, setFormError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [onlyQuick, setOnlyQuick] = useState(false);
  const [onlyMarked, setOnlyMarked] = useState(false);

  const [editingItem, setEditingItem] = useState<WarehouseItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);

  // Receipt form state
  const [rcptItemId, setRcptItemId] = useState(warehouse[0]?.id ?? '');
  const [rcptQty, setRcptQty] = useState('10');
  const [rcptPrice, setRcptPrice] = useState('');
  const [rcptSupplier, setRcptSupplier] = useState('ООО «ДемоЗапчасти»');
  const [rcptComment, setRcptComment] = useState('');

  // Adjustment form state
  const [adjItemId, setAdjItemId] = useState(warehouse[0]?.id ?? '');
  const [adjNewQty, setAdjNewQty] = useState('0');
  const [adjReason, setAdjReason] = useState('Инвентаризация');

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return warehouse.filter((item) => {
      if (onlyLow && getStockStatus(item) === 'ok') return false;
      if (onlyQuick && !item.quickAccess) return false;
      if (onlyMarked && !item.marked) return false;
      if (q) {
        const hay = `${item.name} ${item.oem} ${item.category} ${item.manufacturer}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [warehouse, search, onlyLow, onlyQuick, onlyMarked]);

  const deficitRows = useMemo(
    () => calcRequiredOrders(warehouse, workOrders, false),
    [warehouse, workOrders]
  );

  const lowCount = useMemo(
    () => warehouse.filter((w) => getStockStatus(w) !== 'ok').length,
    [warehouse]
  );

  const openNewItem = () => {
    setIsNewItem(true);
    setEditingItem({
      id: makeId('wh'),
      name: '',
      oem: '',
      category: 'Запчасти',
      manufacturer: '',
      warehouse: 'Основной склад',
      unit: 'шт',
      type: 'product',
      barcode: '',
      taxSystem: 'УСН',
      minStock: 2,
      stockQty: 0,
      purchasePrice: 0,
      salePrice: 0,
      quickAccess: false,
      marked: false,
    });
  };

  const handleReceiptSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = Number(rcptQty);
    if (!rcptItemId || !Number.isFinite(qty) || qty <= 0) {
      setFormError('Поступление не проведено: укажите позицию и количество больше 0.');
      return;
    }
    setFormError(null);
    const item = warehouse.find((w) => w.id === rcptItemId);
    onAddReceipt({
      itemId: rcptItemId,
      qty,
      purchasePrice: rcptPrice ? Number(rcptPrice) : item?.purchasePrice ?? 0,
      supplier: rcptSupplier,
      comment: rcptComment,
    });
    setRcptComment('');
  };

  const handleAdjustmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const newQty = Number(adjNewQty);
    if (!adjItemId || !Number.isFinite(newQty) || newQty < 0) {
      setFormError('Корректировка не применена: укажите позицию и фактический остаток (0 или больше).');
      return;
    }
    setFormError(null);
    onAddAdjustment({
      itemId: adjItemId,
      newQty,
      reason: adjReason,
    });
  };

  return (
    <div className="tab-page with-subnav">
      <div className="tab-page-header">
        <div>
          <h1>Товары</h1>
          <p>
            Кликните по любой позиции, чтобы редактировать карточку, OEM, цены и мин. остаток · Ниже минимума: <b>{lowCount}</b>
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openNewItem}>
          + Новый товар
        </button>
      </div>

      {/* Subtabs */}
      <div className="subtabs-bar">
        <button
          type="button"
          className={`subtab-btn ${subTab === 'stock' ? 'active' : ''}`}
          onClick={() => setSubTab('stock')}
        >
          Остатки ({warehouse.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'receipts' ? 'active' : ''}`}
          onClick={() => setSubTab('receipts')}
        >
          Поступления ({receipts.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'adjustments' ? 'active' : ''}`}
          onClick={() => setSubTab('adjustments')}
        >
          Корректировка ({adjustments.length})
        </button>
        <button
          type="button"
          className={`subtab-btn ${subTab === 'supplier_orders' ? 'active' : ''}`}
          onClick={() => setSubTab('supplier_orders')}
        >
          Заказы поставщикам ({deficitRows.length})
        </button>
      </div>

      {/* SUBTAB: STOCK */}
      {subTab === 'stock' && (
        <>
          <div className="filter-bar">
            <input
              type="text"
              className="filter-search"
              placeholder="Поиск по названию, OEM, категории или бренду..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label className="filter-check">
              <input
                type="checkbox"
                checked={onlyLow}
                onChange={(e) => setOnlyLow(e.target.checked)}
              />
              <span>Ниже мин. остатка ({lowCount})</span>
            </label>
            <label className="filter-check">
              <input
                type="checkbox"
                checked={onlyQuick}
                onChange={(e) => setOnlyQuick(e.target.checked)}
              />
              <span>Быстрый доступ</span>
            </label>
            <label className="filter-check">
              <input
                type="checkbox"
                checked={onlyMarked}
                onChange={(e) => setOnlyMarked(e.target.checked)}
              />
              <span>Маркированный</span>
            </label>
          </div>

          <div className="card-table-wrap">
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Наименование</th>
                  <th>OEM</th>
                  <th>Категория</th>
                  <th>Производитель</th>
                  <th>Склад</th>
                  <th>Ед.</th>
                  <th>Наличие</th>
                  <th>Мин. ост.</th>
                  <th>Закупка</th>
                  <th>Продажа</th>
                  <th>Статус</th>
                  <th className="th-actions" aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {filteredItems.map((item) => {
                  const st = getStockStatus(item);
                  return (
                    <tr
                      key={item.id}
                      className="clickable-row"
                      onClick={() => {
                        setIsNewItem(false);
                        setEditingItem(item);
                      }}
                    >
                      <td>
                        <div className="td-bold">{item.name}</div>
                        <div className="row-tags">
                          {item.type === 'consumable' && (
                            <span className="mini-tag">Расходник</span>
                          )}
                          {item.quickAccess && (
                            <span className="mini-tag tag-blue">Быстрый</span>
                          )}
                          {item.marked && (
                            <span className="mini-tag tag-purple">Маркировка</span>
                          )}
                        </div>
                      </td>
                      <td className="td-mono">{item.oem || '—'}</td>
                      <td>{item.category}</td>
                      <td>{item.manufacturer}</td>
                      <td className="td-muted">{item.warehouse}</td>
                      <td>{item.unit}</td>
                      <td className="td-num td-bold">{formatQty(item.stockQty)}</td>
                      <td className="td-num td-muted">{formatQty(item.minStock)}</td>
                      <td className="td-num">{formatMoney(item.purchasePrice)}</td>
                      <td className="td-num td-bold">{formatMoney(item.salePrice)}</td>
                      <td>
                        <span className={`stock-badge stock-${st}`}>
                          {st === 'ok' ? 'ОК' : st === 'low' ? 'Мало' : 'Критично'}
                        </span>
                      </td>
                      <td className="td-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="row-action-btn"
                          title="Открыть карточку"
                          aria-label={`Открыть карточку: ${item.name}`}
                          onClick={() => {
                            setIsNewItem(false);
                            setEditingItem(item);
                          }}
                        >
                          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
                        </button>
                        <button
                          type="button"
                          className="row-action-btn row-action-del"
                          title="Удалить позицию"
                          aria-label={`Удалить позицию: ${item.name}`}
                          onClick={() => {
                            if (window.confirm(`Удалить позицию «${item.name}» со склада?`)) {
                              onDeleteItem(item.id);
                            }
                          }}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filteredItems.length === 0 && (
                  <tr>
                    <td colSpan={12} className="empty-row">
                      Ничего не найдено по текущим фильтрам
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* SUBTAB: RECEIPTS */}
      {subTab === 'receipts' && (
        <div className="split-panel">
          <form className="panel-card" onSubmit={handleReceiptSubmit} noValidate>
            <h3>Оприходовать товар на склад</h3>
            {formError && (
              <div className="error-banner" role="alert" style={{ marginBottom: 10 }}>
                {formError}
              </div>
            )}
            <div className="form-grid-2">
              <label className="form-field">
                <span>Позиция</span>
                <select
                  value={rcptItemId}
                  onChange={(e) => {
                    setRcptItemId(e.target.value);
                    const it = warehouse.find((w) => w.id === e.target.value);
                    if (it) setRcptPrice(String(it.purchasePrice));
                  }}
                >
                  {warehouse.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} (ост. {formatQty(w.stockQty)} {w.unit})
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Количество (можно дробное)</span>
                <input
                  type="number"
                  step="any"
                  min={0.1}
                  value={rcptQty}
                  onChange={(e) => setRcptQty(e.target.value)}
                  required
                />
              </label>
              <label className="form-field">
                <span>Цена закупки, ₽</span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={rcptPrice}
                  onChange={(e) => setRcptPrice(e.target.value)}
                  placeholder="Текущая закупочная"
                />
              </label>
              <label className="form-field">
                <span>Поставщик</span>
                <input
                  type="text"
                  value={rcptSupplier}
                  onChange={(e) => setRcptSupplier(e.target.value)}
                />
              </label>
            </div>
            <label className="form-field" style={{ marginTop: 10 }}>
              <span>Комментарий / номер накладной</span>
              <input
                type="text"
                value={rcptComment}
                onChange={(e) => setRcptComment(e.target.value)}
                placeholder="Например: Накладная №204"
              />
            </label>
            <div style={{ marginTop: 12 }}>
              <button type="submit" className="btn-success">
                Провести поступление
              </button>
            </div>
          </form>

          <div className="card-table-wrap" style={{ marginTop: 16 }}>
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Дата</th>
                  <th>Позиция</th>
                  <th>Кол-во</th>
                  <th>Цена закупки</th>
                  <th>Поставщик</th>
                  <th>Комментарий</th>
                </tr>
              </thead>
              <tbody>
                {receipts.map((r) => (
                  <tr key={r.id}>
                    <td className="td-muted">{r.date}</td>
                    <td className="td-bold">{r.itemName}</td>
                    <td className="td-num text-success">+{formatQty(r.qty)}</td>
                    <td className="td-num">{formatMoney(r.purchasePrice)}</td>
                    <td>{r.supplier}</td>
                    <td className="td-muted">{r.comment || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB: ADJUSTMENTS */}
      {subTab === 'adjustments' && (
        <div className="split-panel">
          <form className="panel-card" onSubmit={handleAdjustmentSubmit} noValidate>
            <h3>Инвентаризация / корректировка остатка</h3>
            {formError && (
              <div className="error-banner" role="alert" style={{ marginBottom: 10 }}>
                {formError}
              </div>
            )}
            <div className="form-grid-3">
              <label className="form-field">
                <span>Позиция</span>
                <select
                  value={adjItemId}
                  onChange={(e) => {
                    setAdjItemId(e.target.value);
                    const it = warehouse.find((w) => w.id === e.target.value);
                    if (it) setAdjNewQty(String(it.stockQty));
                  }}
                >
                  {warehouse.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} (сейчас {formatQty(w.stockQty)} {w.unit})
                    </option>
                  ))}
                </select>
              </label>
              <label className="form-field">
                <span>Фактический остаток</span>
                <input
                  type="number"
                  step="any"
                  min={0}
                  value={adjNewQty}
                  onChange={(e) => setAdjNewQty(e.target.value)}
                  required
                />
              </label>
              <label className="form-field">
                <span>Причина</span>
                <input
                  type="text"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                />
              </label>
            </div>
            <div style={{ marginTop: 12 }}>
              <button type="submit" className="btn-primary">
                Применить корректировку
              </button>
            </div>
          </form>

          <div className="card-table-wrap" style={{ marginTop: 16 }}>
            <table className="crm-table">
              <thead>
                <tr>
                  <th>Дата</th>
                  <th>Позиция</th>
                  <th>Было</th>
                  <th>Стало</th>
                  <th>Разница</th>
                  <th>Причина</th>
                </tr>
              </thead>
              <tbody>
                {adjustments.map((a) => (
                  <tr key={a.id}>
                    <td className="td-muted">{a.date}</td>
                    <td className="td-bold">{a.itemName}</td>
                    <td className="td-num">{formatQty(a.prevQty)}</td>
                    <td className="td-num td-bold">{formatQty(a.newQty)}</td>
                    <td className={`td-num ${a.delta >= 0 ? 'text-success' : 'text-danger'}`}>
                      {a.delta >= 0 ? '+' : ''}
                      {formatQty(a.delta)}
                    </td>
                    <td className="td-muted">{a.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUBTAB: SUPPLIER ORDERS */}
      {subTab === 'supplier_orders' && (
        <div className="split-panel">
          <div className="panel-card">
            <h3>Дефицит по расчёту «Требуется заказать»</h3>
            <p className="td-muted" style={{ marginTop: 4, marginBottom: 12 }}>
              Формула: max(0, Мин. остаток + Заявки − Наличие). Нажмите «Заказать», чтобы сформировать заявку поставщику.
            </p>
            <div className="table-scroll">
              <table className="crm-table compact-table">
                <thead>
                  <tr>
                    <th>Наименование</th>
                    <th>Наличие</th>
                    <th>Заявки</th>
                    <th>Мин. ост.</th>
                    <th>К заказу</th>
                    <th>Оценка</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {deficitRows.map((row) => {
                    const wh = warehouse.find((w) => w.id === row.itemId);
                    return (
                      <tr key={row.itemId}>
                        <td className="td-bold">{row.name}</td>
                        <td className="td-num">{formatQty(row.stockQty)}</td>
                        <td className="td-num">{formatQty(row.demandQty)}</td>
                        <td className="td-num">{formatQty(row.minStock)}</td>
                        <td className="td-num td-bold text-danger">
                          {formatQty(row.toOrderQty)} {row.unit}
                        </td>
                        <td className="td-num">{formatMoney(row.estimatedCost)}</td>
                        <td>
                          {wh && (
                            <button
                              type="button"
                              className="btn-outline btn-sm"
                              onClick={() =>
                                onCreateSupplierOrder(wh, row.toOrderQty, 'Основной поставщик')
                              }
                            >
                              Заказать
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel-card" style={{ marginTop: 16 }}>
            <h3>Активные заказы поставщикам ({supplierOrders.length})</h3>
            {supplierOrders.length === 0 ? (
              <p className="td-muted" style={{ marginTop: 8 }}>
                Пока нет оформленных заказов. Нажмите «Заказать» на любой дефицитной позиции выше.
              </p>
            ) : (
              <div className="table-scroll" style={{ marginTop: 10 }}>
                <table className="crm-table compact-table">
                  <thead>
                    <tr>
                      <th>Дата</th>
                      <th>Позиция</th>
                      <th>Кол-во</th>
                      <th>Сумма закупки</th>
                      <th>Статус</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {supplierOrders.map((so) => (
                      <tr key={so.id}>
                        <td className="td-muted">{so.date}</td>
                        <td className="td-bold">{so.itemName}</td>
                        <td className="td-num">
                          {formatQty(so.qty)} {so.unit}
                        </td>
                        <td className="td-num">{formatMoney(so.qty * so.purchasePrice)}</td>
                        <td>
                          <span
                            className={`stock-badge ${so.status === 'received' ? 'stock-ok' : 'stock-low'}`}
                          >
                            {so.status === 'received' ? 'Принят на склад' : 'Заказано'}
                          </span>
                        </td>
                        <td>
                          {so.status === 'ordered' && (
                            <button
                              type="button"
                              className="btn-success btn-sm"
                              onClick={() => onReceiveSupplierOrder(so.id)}
                            >
                              Принять на склад
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      <WarehouseItemModal
        open={Boolean(editingItem)}
        item={editingItem}
        isNew={isNewItem}
        onClose={() => setEditingItem(null)}
        onSave={(saved) => {
          onSaveItem(saved, isNewItem);
          setEditingItem(null);
        }}
        onDelete={(id) => {
          onDeleteItem(id);
          setEditingItem(null);
        }}
      />
    </div>
  );
};
