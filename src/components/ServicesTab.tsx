import React, { useMemo, useState } from 'react';
import { ServiceItem, WarehouseItem, formatMoney, makeId } from '../types';
import { ServiceItemModal } from './ServiceItemModal';

interface ServicesTabProps {
  services: ServiceItem[];
  warehouse: WarehouseItem[];
  onSaveService: (service: ServiceItem, isNew: boolean) => void;
  onDeleteService: (serviceId: string) => void;
  onMergeServices: (sourceId: string, targetId: string) => void;
}

export const ServicesTab: React.FC<ServicesTabProps> = ({
  services,
  warehouse,
  onSaveService,
  onDeleteService,
  onMergeServices,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [isNew, setIsNew] = useState(false);

  const categories = useMemo(
    () => Array.from(new Set(services.map((s) => s.category))).sort(),
    [services]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (categoryFilter !== 'all' && s.category !== categoryFilter) return false;
      if (q && !`${s.name} ${s.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, search, categoryFilter]);

  const openNew = () => {
    setIsNew(true);
    setEditing({
      id: makeId('srv'),
      name: '',
      category: 'Плановое ТО',
      taxSystem: 'УСН',
      quickAccess: false,
      price: 1500,
      normHours: 1,
      salaryType: 'percent',
      salaryValue: 40,
      description: '',
      consumables: [],
      linkedProducts: [],
      linkedServiceIds: [],
    });
  };

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Услуги</h1>
          <p>
            Кликните по любой услуге, чтобы настроить цену, зарплату мастера и связанные товары/расходники (8 вкладок)
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={openNew}>
          + Новая услуга
        </button>
      </div>

      <div className="filter-bar">
        <input
          type="text"
          className="filter-search"
          placeholder="Поиск услуги по названию..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="post-select"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">Все категории ({services.length})</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div className="card-table-wrap">
        <table className="crm-table">
          <thead>
            <tr>
              <th>Наименование услуги</th>
              <th>Категория</th>
              <th>Цена</th>
              <th>Норма-час</th>
              <th>Зарплата мастера</th>
              <th>Связанные позиции</th>
              <th>Быстрый доступ</th>
              <th className="th-actions" aria-label="Действия" />
            </tr>
          </thead>
          <tbody>
            {filtered.map((s) => {
              const linkedCount = s.linkedProducts.length + s.consumables.length;
              return (
                <tr
                  key={s.id}
                  className="clickable-row"
                  onClick={() => {
                    setIsNew(false);
                    setEditing(s);
                  }}
                >
                  <td className="td-bold">{s.name}</td>
                  <td>{s.category}</td>
                  <td className="td-num td-bold">{formatMoney(s.price)}</td>
                  <td className="td-num">{s.normHours} н/ч</td>
                  <td>
                    {s.salaryType === 'percent'
                      ? `${s.salaryValue}%`
                      : formatMoney(s.salaryValue)}
                  </td>
                  <td>
                    {linkedCount > 0 ? (
                      <span className="badge-link">
                        {s.linkedProducts.length} тов. · {s.consumables.length} расх.
                      </span>
                    ) : (
                      <span className="td-muted">Нет связей</span>
                    )}
                  </td>
                  <td>
                    {s.quickAccess ? (
                      <span className="mini-tag tag-blue">Да</span>
                    ) : (
                      <span className="td-muted">Нет</span>
                    )}
                  </td>
                  <td className="td-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="row-action-btn"
                      title="Открыть карточку услуги"
                      aria-label={`Открыть услугу: ${s.name}`}
                      onClick={() => {
                        setIsNew(false);
                        setEditing(s);
                      }}
                    >
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
                    </button>
                    <button
                      type="button"
                      className="row-action-btn row-action-del"
                      title="Удалить услугу"
                      aria-label={`Удалить услугу: ${s.name}`}
                      onClick={() => {
                        if (window.confirm(`Удалить услугу «${s.name}»?`)) {
                          onDeleteService(s.id);
                        }
                      }}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8} className="empty-row">
                  Услуги не найдены
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <ServiceItemModal
        open={Boolean(editing)}
        service={editing}
        isNew={isNew}
        allServices={services}
        warehouse={warehouse}
        onClose={() => setEditing(null)}
        onSave={(saved) => {
          onSaveService(saved, isNew);
          setEditing(null);
        }}
        onDelete={(id) => {
          onDeleteService(id);
          setEditing(null);
        }}
        onMerge={(srcId, tgtId) => {
          onMergeServices(srcId, tgtId);
          setEditing(null);
        }}
      />
    </div>
  );
};
