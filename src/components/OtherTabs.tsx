import React, { useState } from 'react';
import {
  Booking,
  NavTab,
  POSTS,
  STATUSES,
  STATUS_MAP,
  StatusId,
  formatDayTitle,
  formatMin,
} from '../types';
import { SERVICES_CATALOG, STAFF_LIST, WAREHOUSE_ITEMS } from '../demoData';

interface OtherTabsProps {
  tab: Exclude<NavTab, 'calendar'>;
  bookings: Booking[];
  onEditBooking: (b: Booking) => void;
  onQuickStatus: (id: string, status: StatusId) => void;
  onCreateNew: () => void;
}

export const OtherTabs: React.FC<OtherTabsProps> = ({
  tab,
  bookings,
  onEditBooking,
  onQuickStatus,
  onCreateNew,
}) => {
  const [search, setSearch] = useState('');
  const [warehouseFilter, setWarehouseFilter] = useState<'Все' | 'Грузовой' | 'Кузовной'>('Все');

  if (tab === 'orders') {
    const q = search.trim().toLowerCase();
    const list = bookings
      .filter((b) =>
        !q
          ? true
          : b.orderNumber.toLowerCase().includes(q) ||
            b.vehicle.toLowerCase().includes(q) ||
            b.plate.toLowerCase().includes(q) ||
            b.client.toLowerCase().includes(q) ||
            b.work.toLowerCase().includes(q)
      )
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.startMin - b.startMin));

    return (
      <div className="subpage">
        <div className="subpage-header">
          <div>
            <h1>Заказ-наряды</h1>
            <p className="subpage-hint">Все записи календаря синхронизированы со списком нарядов (демо-режим).</p>
          </div>
          <div className="subpage-actions">
            <input
              className="search-input"
              placeholder="Поиск по номеру, авто, клиенту..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <button type="button" className="btn-primary" onClick={onCreateNew}>
              + Новая запись
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Номер</th>
                <th>Дата и время</th>
                <th>Пост</th>
                <th>Автомобиль</th>
                <th>Клиент</th>
                <th>Работы</th>
                <th>Статус</th>
              </tr>
            </thead>
            <tbody>
              {list.map((b) => {
                const st = STATUS_MAP[b.status];
                return (
                  <tr key={b.id} onClick={() => onEditBooking(b)} className="clickable-row">
                    <td className="mono">{b.orderNumber}</td>
                    <td>
                      {formatDayTitle(b.date)}
                      <div className="cell-sub">{formatMin(b.startMin)}–{formatMin(b.endMin)}</div>
                    </td>
                    <td>Пост №{b.postId}</td>
                    <td>
                      <strong>{b.vehicle}</strong>
                      <div className="cell-sub">{b.plate}</div>
                    </td>
                    <td>
                      {b.client}
                      <div className="cell-sub">{b.phone}</div>
                    </td>
                    <td>{b.work}</td>
                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        className="inline-status-select"
                        style={{ backgroundColor: st.color }}
                        value={b.status}
                        onChange={(e) => onQuickStatus(b.id, e.target.value as StatusId)}
                      >
                        {STATUSES.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.label}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'warehouse') {
    const q = search.trim().toLowerCase();
    const items = WAREHOUSE_ITEMS.filter(
      (i) =>
        (warehouseFilter === 'Все' || i.warehouse === warehouseFilter) &&
        (!q || i.name.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q))
    );
    return (
      <div className="subpage">
        <div className="subpage-header">
          <div>
            <h1>Склад</h1>
            <p className="subpage-hint">Два склада сервиса: «Грузовой» и «Кузовной» (пример справочника).</p>
          </div>
          <div className="subpage-actions">
            <div className="segmented">
              {(['Все', 'Грузовой', 'Кузовной'] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`seg-btn ${warehouseFilter === w ? 'active' : ''}`}
                  onClick={() => setWarehouseFilter(w)}
                >
                  {w}
                </button>
              ))}
            </div>
            <input
              className="search-input"
              placeholder="Артикул или название..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Артикул</th>
                <th>Наименование</th>
                <th>Склад</th>
                <th>Остаток</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="mono">{item.sku}</td>
                  <td><strong>{item.name}</strong></td>
                  <td>{item.warehouse}</td>
                  <td>
                    <span className={`qty-badge ${item.qty <= 2 ? 'low' : ''}`}>
                      {item.qty} {item.unit}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'services') {
    return (
      <div className="subpage">
        <div className="subpage-header">
          <div>
            <h1>Услуги</h1>
            <p className="subpage-hint">Базовый справочник работ для быстрой подстановки в заказ-наряд.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Категория</th>
                <th>Наименование работы</th>
                <th>Норма времени</th>
              </tr>
            </thead>
            <tbody>
              {SERVICES_CATALOG.map((s) => (
                <tr key={s.id}>
                  <td><span className="cat-badge">{s.category}</span></td>
                  <td><strong>{s.name}</strong></td>
                  <td>{s.hours} н/ч</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'clients') {
    const byClient = new Map<string, { name: string; phone: string; vehicles: Set<string>; count: number }>();
    bookings.forEach((b) => {
      const existing = byClient.get(b.client) || {
        name: b.client,
        phone: b.phone,
        vehicles: new Set<string>(),
        count: 0,
      };
      existing.vehicles.add(`${b.vehicle} (${b.plate})`);
      existing.count += 1;
      byClient.set(b.client, existing);
    });
    const rows = Array.from(byClient.values());
    return (
      <div className="subpage">
        <div className="subpage-header">
          <div>
            <h1>Клиенты</h1>
            <p className="subpage-hint">Контрагенты и их парк автомобилей из текущих записей.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Клиент</th>
                <th>Телефон</th>
                <th>Автомобили</th>
                <th>Записей</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.name}>
                  <td><strong>{c.name}</strong></td>
                  <td className="mono">{c.phone || '—'}</td>
                  <td>{Array.from(c.vehicles).join(', ')}</td>
                  <td>{c.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (tab === 'staff') {
    return (
      <div className="subpage">
        <div className="subpage-header">
          <div>
            <h1>Сотрудники</h1>
            <p className="subpage-hint">Команда сервиса и закрепление по постам.</p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Сотрудник</th>
                <th>Роль</th>
                <th>Пост</th>
                <th>Телефон</th>
              </tr>
            </thead>
            <tbody>
              {STAFF_LIST.map((s) => (
                <tr key={s.id}>
                  <td><strong>{s.name}</strong></td>
                  <td>{s.role}</td>
                  <td>{s.post}</td>
                  <td className="mono">{s.phone}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // reports
  return (
    <div className="subpage">
      <div className="subpage-header">
        <div>
          <h1>Отчёты по загрузке</h1>
          <p className="subpage-hint">Сводка по записям и загрузке постов в текущей демо-базе.</p>
        </div>
      </div>
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-label">Всего записей</div>
          <div className="stat-val">{bookings.length}</div>
        </div>
        {POSTS.map((p) => {
          const count = bookings.filter((b) => b.postId === p.id).length;
          return (
            <div key={p.id} className="stat-card">
              <div className="stat-label">{p.name} ({p.master.split(' ')[0]})</div>
              <div className="stat-val">{count}</div>
            </div>
          );
        })}
      </div>
      <div className="status-breakdown">
        <h3>Распределение по статусам</h3>
        <div className="breakdown-list">
          {STATUSES.map((st) => {
            const count = bookings.filter((b) => b.status === st.id).length;
            const pct = bookings.length ? Math.round((count / bookings.length) * 100) : 0;
            return (
              <div key={st.id} className="breakdown-row">
                <div className="breakdown-label">
                  <span className="dot" style={{ backgroundColor: st.color }} />
                  {st.label}
                </div>
                <div className="breakdown-bar-wrap">
                  <div className="breakdown-bar" style={{ width: `${pct}%`, backgroundColor: st.color }} />
                </div>
                <div className="breakdown-count">{count}</div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
