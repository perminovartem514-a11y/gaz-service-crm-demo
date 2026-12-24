import React, { useMemo, useState } from 'react';
import {
  ClientRecord,
  POSTS,
  STATUSES,
  STATUS_MAP,
  StaffMember,
  StatusId,
  WorkOrder,
  formatMoney,
  makeId,
} from '../types';
import { calcLineTotal, calcWorkOrderTotals } from '../logic/math';

/* ===================== ORDERS TAB ===================== */
interface OrdersTabProps {
  workOrders: WorkOrder[];
  onCreateWorkOrder: () => void;
  onOpenWorkOrder: (order: WorkOrder) => void;
  onDeleteWorkOrder?: (order: WorkOrder) => void;
}

export const OrdersTab: React.FC<OrdersTabProps> = ({
  workOrders,
  onCreateWorkOrder,
  onOpenWorkOrder,
  onDeleteWorkOrder,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusId | 'all'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workOrders.filter((wo) => {
      if (statusFilter !== 'all' && wo.status !== statusFilter) return false;
      if (q) {
        const hay = `${wo.number} ${wo.clientName} ${wo.vehiclePlate} ${wo.vehicleModel} ${wo.clientPhone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [workOrders, search, statusFilter]);

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Заказ-наряды</h1>
          <p>
            Кликните по любому наряду, чтобы открыть вкладки Клиент · Услуги · Товары · Быстрое · Рекомендации · Задачи
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={onCreateWorkOrder}>
          Добавить заказ-наряд +
        </button>
      </div>

      <div className="filter-bar">
        <input
          type="text"
          className="filter-search"
          placeholder="Поиск по № наряда, госномеру (С627), клиенту или авто..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="status-select"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StatusId | 'all')}
        >
          <option value="all">Все статусы ({workOrders.length})</option>
          {STATUSES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      <div className="card-table-wrap">
        <table className="crm-table">
          <thead>
            <tr>
              <th>№</th>
              <th>Дата</th>
              <th>Статус</th>
              <th>Клиент</th>
              <th>Авто и госномер</th>
              <th>Услуги / Товары</th>
              <th>Сумма</th>
              <th>К оплате</th>
              <th className="th-actions" aria-label="Действия" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((wo) => {
              const t = calcWorkOrderTotals(wo);
              const st = STATUS_MAP[wo.status];
              return (
                <tr
                  key={wo.id}
                  className="clickable-row"
                  onClick={() => onOpenWorkOrder(wo)}
                >
                  <td className="td-bold">№{wo.number}</td>
                  <td className="td-muted">{wo.startDateTime.replace('T', ' ')}</td>
                  <td>
                    <span className="status-pill" style={{ backgroundColor: st.color }}>
                      {st.shortLabel}
                    </span>
                  </td>
                  <td>
                    <div className="td-bold">{wo.clientName || 'Не указан'}</div>
                    <div className="td-muted">{wo.clientPhone}</div>
                  </td>
                  <td>
                    <div>{wo.vehicleModel}</div>
                    <div className="td-mono">{wo.vehiclePlate}</div>
                  </td>
                  <td>
                    <span className="badge-link">
                      Усл: {wo.services.length} · Тов: {wo.products.length}
                    </span>
                  </td>
                  <td className="td-num td-bold">{formatMoney(t.grandTotal)}</td>
                  <td
                    className={`td-num ${t.balanceDue > 0 ? 'text-danger' : 'text-success'}`}
                  >
                    {formatMoney(t.balanceDue)}
                  </td>
                  <td className="td-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="row-action-btn"
                      title="Открыть заказ-наряд"
                      aria-label={`Открыть заказ-наряд №${wo.number}`}
                      onClick={() => onOpenWorkOrder(wo)}
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
                    </button>
                    {onDeleteWorkOrder && (
                      <button
                        type="button"
                        className="row-action-btn row-action-del"
                        title="Удалить заказ-наряд"
                        aria-label={`Удалить заказ-наряд №${wo.number}`}
                        onClick={() => {
                          if (
                            window.confirm(
                              `Удалить заказ-наряд №${wo.number}? Списанные товары вернутся на склад.`
                            )
                          ) {
                            onDeleteWorkOrder(wo);
                          }
                        }}
                      >
                        ×
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={9} className="empty-row">
                  Заказ-наряды не найдены
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

/* ===================== CLIENTS TAB ===================== */
interface ClientsTabProps {
  clients: ClientRecord[];
  workOrders: WorkOrder[];
  onAddClient: (client: ClientRecord) => void;
  onCreateWorkOrderForClient: (
    client: ClientRecord,
    vehicle: ClientRecord['vehicles'][number]
  ) => void;
}

export const ClientsTab: React.FC<ClientsTabProps> = ({
  clients,
  workOrders,
  onAddClient,
  onCreateWorkOrderForClient,
}) => {
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [model, setModel] = useState('ГАЗель Next');
  const [plate, setPlate] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (!q) return true;
      const vehs = c.vehicles.map((v) => `${v.plate} ${v.model} ${v.vin}`).join(' ');
      return `${c.name} ${c.phone} ${vehs}`.toLowerCase().includes(q);
    });
  }, [clients, search]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !plate.trim()) return;
    onAddClient({
      id: makeId('cl'),
      name: name.trim(),
      phone: phone.trim() || '+7 (900) 000-00-00',
      vehicles: [
        {
          id: makeId('veh'),
          model: model.trim() || 'ГАЗель Next',
          plate: plate.trim().toUpperCase(),
          vin: 'X96DEMO' + Math.floor(100000 + Math.random() * 899999),
          mileage: 0,
        },
      ],
    });
    setName('');
    setPhone('');
    setPlate('');
    setShowAdd(false);
  };

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Клиенты и автомобили</h1>
          <p>База клиентов для мгновенного поиска по госномеру в заказ-наряде</p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => setShowAdd((v) => !v)}
        >
          {showAdd ? 'Скрыть форму' : '+ Новый клиент'}
        </button>
      </div>

      {showAdd && (
        <form className="panel-card" style={{ marginBottom: 14 }} onSubmit={handleAdd}>
          <h3>Добавить клиента и автомобиль</h3>
          <div className="form-grid-2">
            <label className="form-field">
              <span>ФИО или компания *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="ООО «ДемоТранс»"
              />
            </label>
            <label className="form-field">
              <span>Телефон</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+7 (900) 000-00-00"
              />
            </label>
            <label className="form-field">
              <span>Автомобиль</span>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
              />
            </label>
            <label className="form-field">
              <span>Госномер *</span>
              <input
                type="text"
                required
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                placeholder="А123ВС52"
              />
            </label>
          </div>
          <div style={{ marginTop: 10 }}>
            <button type="submit" className="btn-success btn-sm">
              Сохранить клиента
            </button>
          </div>
        </form>
      )}

      <div className="filter-bar">
        <input
          type="text"
          className="filter-search"
          placeholder="Поиск по имени, телефону, госномеру (С627, А341)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="card-table-wrap">
        <table className="crm-table">
          <thead>
            <tr>
              <th>Клиент</th>
              <th>Телефон</th>
              <th>Автомобили</th>
              <th>Нарядов</th>
              <th>Действие</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => {
              const count = workOrders.filter((w) => w.clientId === c.id).length;
              return (
                <tr key={c.id}>
                  <td>
                    <div className="td-bold">{c.name}</div>
                    {c.notes && <div className="td-muted">{c.notes}</div>}
                  </td>
                  <td>{c.phone}</td>
                  <td>
                    {c.vehicles.map((v) => (
                      <div key={v.id} className="veh-chip">
                        <span className="ac-plate">{v.plate}</span> {v.model}
                      </div>
                    ))}
                  </td>
                  <td className="td-num">{count}</td>
                  <td>
                    {c.vehicles[0] && (
                      <button
                        type="button"
                        className="btn-outline btn-sm"
                        onClick={() => onCreateWorkOrderForClient(c, c.vehicles[0])}
                      >
                        + Наряд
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
  );
};

/* ===================== STAFF TAB ===================== */
interface StaffTabProps {
  staff: StaffMember[];
  workOrders: WorkOrder[];
}

export const StaffTab: React.FC<StaffTabProps> = ({ staff, workOrders }) => {
  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Сотрудники</h1>
          <p>Мастера постов, загрузка и начисленный ФОТ по заказ-нарядам</p>
        </div>
      </div>

      <div className="card-table-wrap">
        <table className="crm-table">
          <thead>
            <tr>
              <th>Сотрудник</th>
              <th>Должность</th>
              <th>Пост</th>
              <th>Телефон</th>
              <th>Ставка</th>
              <th>Работ в нарядах</th>
              <th>Начислено ФОТ</th>
            </tr>
          </thead>
          <tbody>
            {staff.map((st) => {
              let worksCount = 0;
              let fot = 0;
              for (const wo of workOrders) {
                for (const line of wo.services) {
                  if (line.executorId === st.id) {
                    worksCount += 1;
                    const rev =
                      calcLineTotal(line.qty, line.price, line.discountPct) *
                      (1 - wo.serviceDiscountPct / 100);
                    fot +=
                      line.salaryType === 'fixed'
                        ? line.salaryValue * line.qty
                        : (rev * line.salaryValue) / 100;
                  }
                }
              }
              const post = POSTS.find((p) => p.id === st.postId);
              return (
                <tr key={st.id}>
                  <td className="td-bold">{st.name}</td>
                  <td>{st.role}</td>
                  <td>{post ? post.name : 'Универсал'}</td>
                  <td>{st.phone}</td>
                  <td>{st.defaultSalaryPercent}%</td>
                  <td className="td-num">{worksCount}</td>
                  <td className="td-num td-bold text-success">{formatMoney(fot)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
