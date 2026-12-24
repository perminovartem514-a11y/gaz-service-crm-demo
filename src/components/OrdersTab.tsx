import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CrmSettings,
  StaffMember,
  StatusId,
  WorkOrder,
  formatMoney,
  formatMoneyExact,
  formatRuDateTime,
  getStatusMeta,
} from '../types';
import { calcWorkOrderTotals } from '../logic/math';
import {
  ORDER_COLUMNS,
  OrderColumnKey,
  exportOrdersCsv,
  filterWorkOrders,
  getOrderColumnText,
  loadOrdersUiPrefs,
  saveOrdersUiPrefs,
  sortWorkOrders,
} from '../logic/orders';

interface OrdersTabProps {
  workOrders: WorkOrder[];
  staff: StaffMember[];
  settings: CrmSettings;
  onCreateWorkOrder: () => void;
  onOpenWorkOrder: (order: WorkOrder) => void;
  onDuplicateWorkOrder: (order: WorkOrder) => void;
  onDeleteWorkOrder: (orderId: string) => void;
  onChangeWorkOrderStatus: (orderId: string, nextStatus: StatusId) => void;
  onOpenSettings: () => void;
}

const PAGE_SIZE = 50;

export const OrdersTab: React.FC<OrdersTabProps> = ({
  workOrders,
  staff,
  settings,
  onCreateWorkOrder,
  onOpenWorkOrder,
  onDuplicateWorkOrder,
  onDeleteWorkOrder,
  onChangeWorkOrderStatus,
  onOpenSettings,
}) => {
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');

  // Filters
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusId | 'all'>('all');
  const [responsibleFilter, setResponsibleFilter] = useState<string | 'all'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Dropdowns
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [columnsMenuOpen, setColumnsMenuOpen] = useState(false);
  const [rowMenuId, setRowMenuId] = useState<string | null>(null);
  const [confirmDeleteOrder, setConfirmDeleteOrder] = useState<WorkOrder | null>(null);

  // Sorting & pagination
  const [sortCol, setSortCol] = useState<OrderColumnKey>('number');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  // Drag & drop on board
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverStatus, setDragOverStatus] = useState<string | null>(null);

  // Persisted UI column prefs
  const statusIds = useMemo(() => settings.statuses.map((s) => s.id), [settings.statuses]);
  const [prefs, setPrefs] = useState(() => loadOrdersUiPrefs(statusIds));

  // Ensure any newly added status in Settings is visible on Board by default
  useEffect(() => {
    setPrefs((prev) => {
      let changed = false;
      const nextBoard = { ...prev.boardColumns };
      for (const id of statusIds) {
        if (nextBoard[id] === undefined) {
          nextBoard[id] = true;
          changed = true;
        }
      }
      if (!changed) return prev;
      const next = { ...prev, boardColumns: nextBoard };
      saveOrdersUiPrefs(next);
      return next;
    });
  }, [statusIds]);

  const statusDropdownRef = useRef<HTMLDivElement>(null);
  const colsDropdownRef = useRef<HTMLDivElement>(null);

  // Close popovers on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (statusDropdownRef.current && !statusDropdownRef.current.contains(target)) {
        setStatusMenuOpen(false);
      }
      if (colsDropdownRef.current && !colsDropdownRef.current.contains(target)) {
        setColumnsMenuOpen(false);
      }
      if (!(target as HTMLElement).closest?.('.order-row-menu-wrap')) {
        setRowMenuId(null);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const ctx = useMemo(() => ({ settings, staff }), [settings, staff]);

  const filtered = useMemo(
    () =>
      filterWorkOrders(workOrders, {
        search,
        status: statusFilter,
        responsibleId: responsibleFilter,
        dateFrom,
        dateTo,
      }),
    [workOrders, search, statusFilter, responsibleFilter, dateFrom, dateTo]
  );

  const sorted = useMemo(
    () => sortWorkOrders(filtered, sortCol, sortDir, ctx),
    [filtered, sortCol, sortDir, ctx]
  );

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedOrders = useMemo(
    () => sorted.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [sorted, safePage]
  );

  useEffect(() => {
    setPage(1);
  }, [search, statusFilter, responsibleFilter, dateFrom, dateTo]);

  const visibleListColumns = useMemo(
    () => ORDER_COLUMNS.filter((c) => prefs.listColumns[c.key]),
    [prefs.listColumns]
  );

  const visibleBoardStatuses = useMemo(
    () => settings.statuses.filter((s) => prefs.boardColumns[s.id] !== false),
    [settings.statuses, prefs.boardColumns]
  );

  const hasActiveFilters = Boolean(
    search.trim() || statusFilter !== 'all' || responsibleFilter !== 'all' || dateFrom || dateTo
  );

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setResponsibleFilter('all');
    setDateFrom('');
    setDateTo('');
  };

  const toggleListColumn = (key: OrderColumnKey) => {
    setPrefs((prev) => {
      const enabledCount = Object.values(prev.listColumns).filter(Boolean).length;
      if (prev.listColumns[key] && enabledCount <= 1) return prev;
      const next = {
        ...prev,
        listColumns: { ...prev.listColumns, [key]: !prev.listColumns[key] },
      };
      saveOrdersUiPrefs(next);
      return next;
    });
  };

  const toggleBoardColumn = (statusId: string) => {
    setPrefs((prev) => {
      const next = {
        ...prev,
        boardColumns: {
          ...prev.boardColumns,
          [statusId]: prev.boardColumns[statusId] === false,
        },
      };
      saveOrdersUiPrefs(next);
      return next;
    });
  };

  const handleSort = (col: OrderColumnKey, sortable: boolean) => {
    if (!sortable) return;
    if (sortCol === col) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortCol(col);
      setSortDir('asc');
    }
  };

  const handleExportCsv = () => {
    const csv = exportOrdersCsv(
      sorted,
      visibleListColumns.map((c) => c.key),
      ctx
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `gaz-service-orders-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const selectedStatusMeta =
    statusFilter === 'all' ? null : getStatusMeta(settings.statuses, statusFilter);

  return (
    <div className="tab-page orders-page">
      {/* Header */}
      <div className="orders-header-row">
        <div>
          <h1 className="orders-page-title">Заказ-наряды</h1>
        </div>
        <button
          type="button"
          className="orders-settings-btn"
          onClick={onOpenSettings}
          title="Настройки раздела «Заказ-наряды»"
          aria-label="Настройки заказ-нарядов"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
          <span>Настройки</span>
        </button>
      </div>

      {/* Sub-tabs: Список | Доска */}
      <div className="orders-subtabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'list'}
          className={`orders-subtab ${viewMode === 'list' ? 'active' : ''}`}
          onClick={() => setViewMode('list')}
        >
          Список
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'board'}
          className={`orders-subtab ${viewMode === 'board' ? 'active' : ''}`}
          onClick={() => setViewMode('board')}
        >
          Доска
        </button>
      </div>

      {/* Filter bar */}
      <div className="orders-filter-bar">
        <input
          type="text"
          className="orders-filter-input orders-search-input"
          placeholder="Поиск"
          aria-label="Поиск по заказ-нарядам"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {/* Custom status dropdown with colored dots */}
        <div className="orders-dropdown-wrap" ref={statusDropdownRef}>
          <button
            type="button"
            className="orders-filter-select-btn"
            onClick={() => setStatusMenuOpen((v) => !v)}
            aria-expanded={statusMenuOpen}
          >
            <span className="orders-select-label">
              {selectedStatusMeta ? (
                <>
                  <span
                    className="status-dot"
                    style={{ backgroundColor: selectedStatusMeta.color }}
                  />
                  <span className="truncate">{selectedStatusMeta.label}</span>
                </>
              ) : (
                <span className="placeholder-text">Статус</span>
              )}
            </span>
            <span className="caret">▾</span>
          </button>
          {statusMenuOpen && (
            <div className="orders-dropdown-menu status-dropdown-menu">
              <button
                type="button"
                className={`orders-dropdown-item ${statusFilter === 'all' ? 'active' : ''}`}
                onClick={() => {
                  setStatusFilter('all');
                  setStatusMenuOpen(false);
                }}
              >
                <span className="status-dot" style={{ backgroundColor: '#cbd5e1' }} />
                <span>Все статусы</span>
              </button>
              {settings.statuses.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`orders-dropdown-item ${statusFilter === s.id ? 'active' : ''}`}
                  onClick={() => {
                    setStatusFilter(s.id);
                    setStatusMenuOpen(false);
                  }}
                >
                  <span className="status-dot" style={{ backgroundColor: s.color }} />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Responsible select */}
        <select
          className="orders-filter-input orders-resp-select"
          aria-label="Ответственный"
          value={responsibleFilter}
          onChange={(e) => setResponsibleFilter(e.target.value)}
        >
          <option value="all">Ответственный (все)</option>
          {staff.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>

        {/* Date range */}
        <div className="orders-date-range">
          <input
            type="date"
            className="orders-date-input"
            aria-label="Дата с"
            title="Дата с"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
          />
          <span className="orders-date-sep">—</span>
          <input
            type="date"
            className="orders-date-input"
            aria-label="Дата по"
            title="Дата по"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
          />
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            className="btn-secondary orders-reset-btn"
            onClick={resetFilters}
            title="Сбросить фильтры"
          >
            Сбросить
          </button>
        )}

        <button type="button" className="btn-accent orders-add-btn" onClick={onCreateWorkOrder}>
          + Добавить заказ-наряд
        </button>
      </div>

      {/* Right actions row: Выгрузка + Столбцы */}
      <div className="orders-tools-row">
        <div className="orders-tools-left">
          {viewMode === 'list' && (
            <span className="orders-count-hint">Найдено: {sorted.length}</span>
          )}
        </div>
        <div className="orders-tools-right">
          {viewMode === 'list' && (
            <button
              type="button"
              className="orders-tool-link"
              onClick={handleExportCsv}
              title="Скачать текущую выборку в CSV (UTF-8)"
            >
              <span>Выгрузка</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </button>
          )}

          <div className="orders-dropdown-wrap" ref={colsDropdownRef}>
            <button
              type="button"
              className="orders-tool-link"
              onClick={() => setColumnsMenuOpen((v) => !v)}
              aria-expanded={columnsMenuOpen}
            >
              <span>Столбцы</span>
              <span className="caret">▾</span>
            </button>
            {columnsMenuOpen && (
              <div className="orders-dropdown-menu columns-dropdown-menu">
                <div className="columns-dropdown-title">
                  {viewMode === 'list' ? 'Столбцы таблицы (22)' : `Колонки доски (${settings.statuses.length})`}
                </div>
                {viewMode === 'list'
                  ? ORDER_COLUMNS.map((col) => (
                      <label key={col.key} className="columns-check-item">
                        <input
                          type="checkbox"
                          checked={Boolean(prefs.listColumns[col.key])}
                          onChange={() => toggleListColumn(col.key)}
                        />
                        <span>{col.label}</span>
                      </label>
                    ))
                  : settings.statuses.map((st) => (
                      <label key={st.id} className="columns-check-item">
                        <input
                          type="checkbox"
                          checked={prefs.boardColumns[st.id] !== false}
                          onChange={() => toggleBoardColumn(st.id)}
                        />
                        <span className="status-dot" style={{ backgroundColor: st.color }} />
                        <span>{st.label}</span>
                      </label>
                    ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* VIEW MODE: LIST */}
      {viewMode === 'list' ? (
        <div className="orders-table-card">
          <div className="orders-table-scroll">
            <table className="orders-splus-table">
              <thead>
                <tr>
                  {visibleListColumns.map((col) => {
                    const isSorted = sortCol === col.key;
                    const arrow = !col.sortable ? '' : isSorted ? (sortDir === 'asc' ? '↑' : '↓') : '↕';
                    return (
                      <th
                        key={col.key}
                        className={`${col.sortable ? 'sortable-th' : ''} ${col.key === 'total' || col.key === 'paid' ? 'th-num' : ''}`}
                        onClick={() => handleSort(col.key, col.sortable)}
                      >
                        <span className="th-inner">
                          <span>{col.label}</span>
                          {col.sortable && (
                            <span className={`sort-arrow ${isSorted ? 'active' : ''}`}>{arrow}</span>
                          )}
                        </span>
                      </th>
                    );
                  })}
                  <th className="th-actions" aria-label="Действия" />
                </tr>
              </thead>
              <tbody>
                {pagedOrders.map((wo) => {
                  const st = getStatusMeta(settings.statuses, wo.status);
                  const totals = calcWorkOrderTotals(wo);
                  return (
                    <tr
                      key={wo.id}
                      className="orders-splus-row"
                      onClick={() => onOpenWorkOrder(wo)}
                    >
                      {visibleListColumns.map((col, idx) => {
                        const isFirst = idx === 0;
                        if (col.key === 'number') {
                          return (
                            <td
                              key={col.key}
                              className="td-order-num"
                              style={{ borderLeft: `4px solid ${st.color}` }}
                            >
                              {wo.number}
                            </td>
                          );
                        }
                        if (col.key === 'total') {
                          return (
                            <td key={col.key} className="td-num td-bold">
                              {formatMoney(totals.grandTotal)}
                            </td>
                          );
                        }
                        if (col.key === 'paid') {
                          return (
                            <td
                              key={col.key}
                              className={`td-num ${totals.paidAmount > 0 ? 'text-success' : 'td-muted'}`}
                            >
                              {totals.paidAmount > 0 ? formatMoney(totals.paidAmount) : '0 ₽'}
                            </td>
                          );
                        }
                        if (col.key === 'status') {
                          return (
                            <td key={col.key} className="td-status-col">
                              <span
                                className="splus-status-badge"
                                style={{
                                  backgroundColor: st.softBg,
                                  color: st.textColor,
                                  borderColor: st.color + '44',
                                }}
                              >
                                <span
                                  className="status-dot"
                                  style={{ backgroundColor: st.color }}
                                />
                                <span>{st.label}</span>
                              </span>
                            </td>
                          );
                        }
                        const text = getOrderColumnText(wo, col.key, ctx);
                        return (
                          <td
                            key={col.key}
                            style={isFirst ? { borderLeft: `4px solid ${st.color}` } : undefined}
                            className={
                              col.key === 'comment' || col.key === 'commentFull'
                                ? 'td-comment-col'
                                : col.key === 'vin'
                                  ? 'td-mono'
                                  : ''
                            }
                            title={
                              col.key === 'comment' || col.key === 'recommendations'
                                ? wo.comment
                                : undefined
                            }
                          >
                            {text || <span className="td-muted">—</span>}
                          </td>
                        );
                      })}
                      <td
                        className="td-row-actions"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="order-row-actions-inner">
                          <button
                            type="button"
                            className="row-icon-btn"
                            title="Редактировать заказ-наряд"
                            aria-label={`Редактировать заказ-наряд ${wo.number}`}
                            onClick={() => onOpenWorkOrder(wo)}
                          >
                            ✎
                          </button>
                          <div className="order-row-menu-wrap">
                            <button
                              type="button"
                              className="row-icon-btn"
                              title="Ещё действия"
                              aria-label="Действия со строкой"
                              onClick={() =>
                                setRowMenuId((cur) => (cur === wo.id ? null : wo.id))
                              }
                            >
                              ▾
                            </button>
                            {rowMenuId === wo.id && (
                              <div className="row-action-popover">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRowMenuId(null);
                                    onDuplicateWorkOrder(wo);
                                  }}
                                >
                                  Копировать
                                </button>
                                <button
                                  type="button"
                                  className="danger"
                                  onClick={() => {
                                    setRowMenuId(null);
                                    setConfirmDeleteOrder(wo);
                                  }}
                                >
                                  ✕ Удалить
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {pagedOrders.length === 0 && (
                  <tr>
                    <td colSpan={visibleListColumns.length + 1} className="empty-row">
                      Заказ-наряды по заданным фильтрам не найдены
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="orders-pagination-bar">
            <span>Всего: {sorted.length} записей</span>
            <div className="orders-pagination-controls">
              <button
                type="button"
                className="btn-secondary btn-xs"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ← Назад
              </button>
              <span className="pagination-page-label">
                Стр. {safePage} из {totalPages}
              </span>
              <button
                type="button"
                className="btn-secondary btn-xs"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Вперёд →
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* VIEW MODE: KANBAN BOARD */
        <div className="kanban-board-scroll">
          <div className="kanban-board">
            {visibleBoardStatuses.map((st) => {
              const colOrders = sorted.filter((wo) => wo.status === st.id);
              const isDropTarget = dragOverStatus === st.id;
              return (
                <div
                  key={st.id}
                  className={`kanban-col ${isDropTarget ? 'drop-target' : ''}`}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverStatus !== st.id) setDragOverStatus(st.id);
                  }}
                  onDragLeave={() => {
                    if (dragOverStatus === st.id) setDragOverStatus(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const draggedOrderId = e.dataTransfer.getData('text/plain') || draggingId;
                    setDragOverStatus(null);
                    setDraggingId(null);
                    if (draggedOrderId) {
                      onChangeWorkOrderStatus(draggedOrderId, st.id);
                    }
                  }}
                >
                  <div
                    className="kanban-col-header"
                    style={{ borderTop: `3px solid ${st.color}` }}
                  >
                    <span className="kanban-col-title">{st.label}</span>
                    <span className="kanban-col-count" title="Количество заказ-нарядов">
                      {colOrders.length}
                    </span>
                  </div>

                  <div className="kanban-col-body">
                    {colOrders.map((wo) => {
                      const totals = calcWorkOrderTotals(wo);
                      return (
                        <div
                          key={wo.id}
                          className={`kanban-card ${draggingId === wo.id ? 'dragging' : ''}`}
                          style={{
                            borderLeft: `4px solid ${st.color}`,
                            backgroundColor: st.softBg,
                          }}
                          draggable
                          onDragStart={(e) => {
                            setDraggingId(wo.id);
                            e.dataTransfer.setData('text/plain', wo.id);
                            e.dataTransfer.effectAllowed = 'move';
                          }}
                          onDragEnd={() => {
                            setDraggingId(null);
                            setDragOverStatus(null);
                          }}
                          onClick={() => onOpenWorkOrder(wo)}
                        >
                          <div className="kanban-card-top">
                            <span className="kanban-card-num" style={{ color: st.textColor }}>
                              №{wo.number}
                            </span>
                            <span className="kanban-card-date">
                              {formatRuDateTime(wo.startDateTime)}
                            </span>
                          </div>

                          <div className="kanban-card-vehicle">
                            {wo.vehicleModel || 'Авто не указано'}
                            {wo.vehiclePlate ? ` (${wo.vehiclePlate})` : ''}
                          </div>

                          <div className="kanban-card-client">
                            {wo.clientName || 'Контрагент не указан'}
                          </div>

                          <div className="kanban-card-bottom">
                            <span className="kanban-card-phone">
                              {wo.clientPhone || '—'}
                            </span>
                            <span className="kanban-card-sum">
                              {formatMoneyExact(totals.grandTotal)}
                            </span>
                          </div>

                          {/* Mobile-friendly quick status switcher */}
                          <div
                            className="kanban-card-move"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <select
                              aria-label={`Сменить статус наряда №${wo.number}`}
                              value={wo.status}
                              onChange={(e) =>
                                onChangeWorkOrderStatus(wo.id, e.target.value)
                              }
                            >
                              {settings.statuses.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  → {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Delete confirmation dialog */}
      {confirmDeleteOrder && (
        <div className="modal-backdrop" onClick={() => setConfirmDeleteOrder(null)}>
          <div className="confirm-dialog" onClick={(e) => e.stopPropagation()}>
            <h3>Удалить заказ-наряд № {confirmDeleteOrder.number}?</h3>
            <p className="td-muted">
              Заказ-наряд ({confirmDeleteOrder.clientName || 'без клиента'}) и связанная запись в
              календаре будут удалены, а списанные со склада запчасти вернутся на остаток.
            </p>
            <div className="confirm-dialog-actions">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setConfirmDeleteOrder(null)}
              >
                Отмена
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={() => {
                  const id = confirmDeleteOrder.id;
                  setConfirmDeleteOrder(null);
                  onDeleteWorkOrder(id);
                }}
              >
                Удалить
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
