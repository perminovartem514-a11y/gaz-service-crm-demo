import { SettingsIconButton, SettingsInput } from './SettingsControls';
import { isColumnVisible } from '../logic/appSettings';
import React, { useEffect, useMemo, useState } from 'react';
import { useUnsavedChanges } from './useUnsavedChanges';
import { CrmSettings, ServiceItem, StaffMember, WarehouseItem, formatMoney, makeId } from '../types';
import { escapeCsvCell } from '../logic/reports';
import { ServiceItemModal } from './ServiceItemModal';
import { CategoryTree } from './CategoryTree';
import {
  categoryMatchesSelection,
  collectCategoryPaths,
  countItemsInCategory,
  previewDeleteCategory,
} from '../logic/categories';

type ServicesSubTab = 'services' | 'norms';

interface ServicesTabProps {
  services: ServiceItem[];
  warehouse: WarehouseItem[];
  staff?: StaffMember[];
  settings?: CrmSettings;
  categories: string[];
  complexities: string[];
  onAddCategory: (name: string, parentPath?: string | null) => string | null;
  onRenameCategory: (path: string, newName: string) => string | null;
  onDeleteCategory: (path: string) => string | null;
  onSaveService: (service: ServiceItem, isNew: boolean) => void;
  onDeleteService: (serviceId: string) => void | Promise<boolean>;
  onMergeServices: (sourceId: string, targetId: string) => void;
}

interface NormHourRow {
  id: string;
  year: string;
  brand: string;
  model: string;
  series: string;
  fuel: string;
  volume: string;
  code: string;
  name: string;
  hours: number;
  rate: number;
}

const DEMO_NORM_HOURS: NormHourRow[] = [
  { id: 'nh-1', year: '2022', brand: 'ГАЗ', model: 'ГАЗель Next', series: 'A21R22', fuel: 'Дизель', volume: '2.8 л', code: 'NH-101', name: 'ТО-1: замена масла и 4 фильтров', hours: 1.5, rate: 2200 },
  { id: 'nh-2', year: '2022', brand: 'ГАЗ', model: 'ГАЗель Next', series: 'A21R22', fuel: 'Дизель', volume: '2.8 л', code: 'NH-102', name: 'Снятие/установка ГБЦ и притирка клапанов', hours: 6.5, rate: 2200 },
  { id: 'nh-3', year: '2022', brand: 'ГАЗ', model: 'ГАЗель Next', series: 'A21R22', fuel: 'Дизель', volume: '2.8 л', code: 'NH-103', name: 'Замена комплекта сцепления', hours: 3.5, rate: 2200 },
  { id: 'nh-4', year: '2021', brand: 'ГАЗ', model: 'ГАЗель Бизнес', series: '3302', fuel: 'Бензин/ГБО', volume: '2.7 л', code: 'NH-201', name: 'Замена прокладки клапанной крышки и регулировка клапанов', hours: 1.8, rate: 2000 },
  { id: 'nh-5', year: '2021', brand: 'ГАЗ', model: 'ГАЗель Бизнес', series: '3302', fuel: 'Дизель', volume: '2.8 л', code: 'NH-202', name: 'Замена задних тормозных колодок (ось)', hours: 1.6, rate: 2000 },
  { id: 'nh-6', year: '2023', brand: 'ГАЗ', model: 'ГАЗон Next', series: 'C41R13', fuel: 'Дизель', volume: '4.4 л', code: 'NH-301', name: 'Замена актуатора ТНВД + адаптация сканером', hours: 2.2, rate: 2400 },
  { id: 'nh-7', year: '2024', brand: 'ГАЗ', model: 'Соболь NN', series: 'A31R22', fuel: 'Дизель', volume: '2.5 л', code: 'NH-401', name: 'Компьютерная диагностика систем ДВС и ABS', hours: 0.7, rate: 2200 },
  { id: 'nh-8', year: '2024', brand: 'ГАЗ', model: 'Соболь NN', series: 'A31R22', fuel: 'Дизель', volume: '2.5 л', code: 'NH-402', name: 'Стартер — снять / поставить', hours: 1.2, rate: 2200 },
];

const SRV_COLS = [
  { id: 'name', label: 'Наименование' },
  { id: 'price', label: 'Цена' },
  { id: 'code', label: 'Код' },
  { id: 'normHours', label: 'Количество н/ч' },
  { id: 'complexity', label: 'Сложность' },
  { id: 'description', label: 'Описание' },
] as const;

export const ServicesTab: React.FC<ServicesTabProps> = ({
  services,
  warehouse,
  staff = [],
  settings,
  categories,
  complexities,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onSaveService,
  onDeleteService,
  onMergeServices,
}) => {
  const [subTab, setSubTab] = useState<ServicesSubTab>('services');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [complexityFilter, setComplexityFilter] = useState('all');
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>({
    name: true,
    price: true,
    code: false,
    normHours: true,
    complexity: true,
    description: false,
  });

  useEffect(() => {
    if (!settings) return;
    setVisibleCols((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) next[key] = isColumnVisible(settings, 'services', key);
      return next;
    });
  }, [settings]);

  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Norm-hours cascade state
  const [nhYear, setNhYear] = useState('all');
  const [nhBrand, setNhBrand] = useState('ГАЗ');
  const [nhModel, setNhModel] = useState('all');
  const [nhFuel, setNhFuel] = useState('all');
  const [nhSearch, setNhSearch] = useState('');

  const allCategories = useMemo(
    () => collectCategoryPaths(categories, services.map((svc) => svc.category).filter(Boolean)),
    [categories, services]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return services.filter((s) => {
      if (!categoryMatchesSelection(s.category, selectedCategory)) return false;
      if (complexityFilter !== 'all' && (s.complexity ?? 'Базовая') !== complexityFilter) return false;
      if (q && !(s.name + ' ' + s.category + ' ' + (s.code ?? '')).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [services, search, selectedCategory, complexityFilter]);

  const filteredNorms = useMemo(() => {
    const q = nhSearch.trim().toLowerCase();
    return DEMO_NORM_HOURS.filter((r) => {
      if (nhYear !== 'all' && r.year !== nhYear) return false;
      if (nhBrand !== 'all' && r.brand !== nhBrand) return false;
      if (nhModel !== 'all' && r.model !== nhModel) return false;
      if (nhFuel !== 'all' && r.fuel !== nhFuel) return false;
      if (q && !(r.name + ' ' + r.code + ' ' + r.model).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [nhYear, nhBrand, nhModel, nhFuel, nhSearch]);

  const exportCsv = () => {
    const header = ['Код', 'Категория', 'Наименование', 'Сложность', 'Нормо-часы', 'Цена (₽)', 'Описание'];
    const rows = filtered.map((s) =>
      [s.code ?? '', s.category, s.name, s.complexity ?? '', s.normHours, s.price, s.description]
        .map(escapeCsvCell)
        .join(';')
    );
    const csv = '\uFEFF' + [header.map(escapeCsvCell).join(';'), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'uslugi.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const openNew = () => {
    setIsNew(true);
    setEditing({
      id: makeId('srv'),
      code: 'SRV-' + String(services.length + 1).padStart(3, '0'),
      complexity: complexities[0] ?? 'Базовая',
      name: '',
      category: selectedCategory !== 'all' ? selectedCategory : allCategories[0] ?? 'Плановое ТО',
      taxSystem: 'УСН',
      quickAccess: false,
      price: 1500,
      normHours: 1,
      salaryType: 'percent',
      salaryValue: settings?.salaryDefaults?.servicePercent ?? 40,
      description: '',
      consumables: [],
      linkedProducts: [],
      linkedServiceIds: [],
    });
  };

    const [categorySaveError, setCategorySaveError] = useState('');
  const categoryGuard = useUnsavedChanges({
    id: 'services-category',
    open: catModalOpen,
    name: 'Новая категория',
    value: newCatName,
    initial: '',
    errors: {
      category: categorySaveError || (!newCatName.trim() ? 'Укажите название категории.' : categories.some((c) => c.trim().toLowerCase() === newCatName.trim().toLowerCase()) ? 'Категория с таким названием уже существует.' : ''),
    },
    save: () => {
      const err = onAddCategory(newCatName.trim(), null);
      if (err) { setCategorySaveError(err); return false; }
      setCategorySaveError('');
      setNewCatName('');
      setCatModalOpen(false);
      return true;
    },
    close: () => { setNewCatName(''); setCategorySaveError(''); setCatModalOpen(false); },
  });

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Услуги</h1>
          <p>Справочник работ (8-вкладочная карточка) и каскад нормо-часов ГАЗ</p>
        </div>
        <div className="header-actions-inline">
          {subTab === 'services' && (
            <>
              <button type="button" className="btn-outline" onClick={exportCsv}>
                Выгрузка
              </button>
              <button type="button" className="btn-outline" onClick={() => setCatModalOpen(true)}>
                + Добавить категорию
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
                    {SRV_COLS.map((c) => (
                      <label key={c.id} className="col-picker-item">
                        <input
                          type="checkbox"
                          checked={Boolean(visibleCols[c.id])}
                          onChange={(e) =>
                            setVisibleCols((p) => ({ ...p, [c.id]: e.target.checked }))
                          }
                        />
                        <span>{c.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <button type="button" className="btn-primary" onClick={openNew}>
                + Добавить услугу
              </button>
            </>
          )}
        </div>
      </div>

      {/* 2 Splus Tabs */}
      <div className="subtabs-bar">
        <button
          type="button"
          className={'subtab-btn ' + (subTab === 'services' ? 'active' : '')}
          onClick={() => setSubTab('services')}
        >
          Услуги ({services.length})
        </button>
        <button
          type="button"
          className={'subtab-btn ' + (subTab === 'norms' ? 'active' : '')}
          onClick={() => setSubTab('norms')}
        >
          Нормо-часы ({DEMO_NORM_HOURS.length})
        </button>
      </div>

      {subTab === 'services' && (
        <div className="folder-split-layout">
          <CategoryTree
            title="Категории услуг"
            allLabel="Все услуги"
            categories={allCategories}
            selected={selectedCategory}
            totalCount={services.length}
            countFor={(path) => countItemsInCategory(services.map((s) => s.category), path)}
            itemNoun={['услуга', 'услуги', 'услуг']}
            onSelect={setSelectedCategory}
            onAdd={(name, parentPath) => onAddCategory(name, parentPath)}
            onRename={(path, newName) => {
              const err = onRenameCategory(path, newName);
              if (!err && (selectedCategory === path || selectedCategory.startsWith(path + ' / '))) {
                const parent = path.includes(' / ') ? path.slice(0, path.lastIndexOf(' / ')) : null;
                const next = parent ? parent + ' / ' + newName.trim() : newName.trim();
                setSelectedCategory(selectedCategory === path ? next : next + selectedCategory.slice(path.length));
              }
              return err;
            }}
            onDelete={(path) => {
              const err = onDeleteCategory(path);
              if (!err && (selectedCategory === path || selectedCategory.startsWith(path + ' / '))) {
                setSelectedCategory('all');
              }
              return err;
            }}
            describeDelete={(path) =>
              previewDeleteCategory(
                allCategories,
                services.map((s) => s.category),
                path
              )
            }
          />

          <div className="folder-main-panel">
            <div className="filter-bar">
              <input
                type="text"
                className="filter-search"
                placeholder="Поиск услуги по названию или коду..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="post-select"
                value={complexityFilter}
                onChange={(e) => setComplexityFilter(e.target.value)}
              >
                <option value="all">Любая сложность</option>
                {Array.from(new Set(['Базовая', 'Средняя', 'Высокая', ...complexities])).map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    {visibleCols.code && <th>Код</th>}
                    {visibleCols.name && <th>Наименование</th>}
                    {visibleCols.complexity && <th>Сложность</th>}
                    {visibleCols.normHours && <th className="num">Н/ч</th>}
                    {visibleCols.price && <th className="num">Цена</th>}
                    {visibleCols.description && <th>Описание</th>}
                    <th className="num">Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((s) => (
                    <tr key={s.id}>
                      {visibleCols.code && <td className="mono">{s.code || '—'}</td>}
                      {visibleCols.name && (
                        <td className="font-medium">
                          {s.name}
                          {s.quickAccess && <span className="quick-dot" title="Быстрый доступ">★</span>}
                        </td>
                      )}
                      {visibleCols.complexity && <td>{s.complexity || 'Базовая'}</td>}
                      {visibleCols.normHours && <td className="num mono">{s.normHours}</td>}
                      {visibleCols.price && <td className="num mono font-medium">{formatMoney(s.price)}</td>}
                      {visibleCols.description && <td className="muted-cell">{s.description || '—'}</td>}
                      <td className="num row-actions-cell">
                        <button
                          type="button"
                          className="icon-btn-sm"
                          title="Редактировать (8 вкладок)"
                          onClick={() => {
                            setIsNew(false);
                            setEditing({ ...s });
                          }}
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          className="icon-btn-sm danger"
                          title="Удалить"
                          onClick={() => onDeleteService(s.id)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                  {filtered.length === 0 && (
                    <tr>
                      <td colSpan={7} className="empty-table-cell">
                        Услуги не найдены
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="table-footer-bar">
                <span>Всего: {filtered.length} записей</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: НОРМО-ЧАСЫ */}
      {subTab === 'norms' && (
        <div className="catalog-card">
          <div className="catalog-result-banner">
            <div>
              <strong>Справочник нормо-часов</strong> · Каскад Год → Марка → Модель → Серия → Топливо → Объём
            </div>
            <span className="badge-pill badge-co-ordered">Демо режим</span>
          </div>
          <div className="filter-bar">
            <select className="post-select" value={nhYear} onChange={(e) => setNhYear(e.target.value)}>
              <option value="all">Все годы</option>
              <option value="2021">2021</option>
              <option value="2022">2022</option>
              <option value="2023">2023</option>
              <option value="2024">2024</option>
            </select>
            <select className="post-select" value={nhBrand} onChange={(e) => setNhBrand(e.target.value)}>
              <option value="all">Все марки</option>
              <option value="ГАЗ">ГАЗ</option>
            </select>
            <select className="post-select" value={nhModel} onChange={(e) => setNhModel(e.target.value)}>
              <option value="all">Все модели</option>
              <option value="ГАЗель Next">ГАЗель Next</option>
              <option value="ГАЗель Бизнес">ГАЗель Бизнес</option>
              <option value="ГАЗон Next">ГАЗон Next</option>
              <option value="Соболь NN">Соболь NN</option>
            </select>
            <select className="post-select" value={nhFuel} onChange={(e) => setNhFuel(e.target.value)}>
              <option value="all">Любое топливо</option>
              <option value="Дизель">Дизель</option>
              <option value="Бензин/ГБО">Бензин/ГБО</option>
            </select>
            <input
              type="text"
              className="filter-search"
              placeholder="Поиск работы по названию или коду..."
              value={nhSearch}
              onChange={(e) => setNhSearch(e.target.value)}
            />
          </div>

          <div className="data-table-wrap compact">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Код</th>
                  <th>Автомобиль</th>
                  <th>Топливо / Объём</th>
                  <th>Наименование работы</th>
                  <th className="num">Норма (ч)</th>
                  <th className="num">Расчётная цена</th>
                  <th className="num">В справочник</th>
                </tr>
              </thead>
              <tbody>
                {filteredNorms.map((row) => (
                  <tr key={row.id}>
                    <td className="mono">{row.code}</td>
                    <td>
                      {row.year} {row.brand} {row.model} ({row.series})
                    </td>
                    <td>
                      {row.fuel}, {row.volume}
                    </td>
                    <td className="font-medium">{row.name}</td>
                    <td className="num mono">{row.hours} н/ч</td>
                    <td className="num mono font-medium">{formatMoney(Math.round(row.hours * row.rate))}</td>
                    <td className="num">
                      <button
                        type="button"
                        className="btn-xs-outline"
                        onClick={() => {
                          onSaveService(
                            {
                              id: makeId('srv'),
                              code: row.code,
                              complexity: row.hours >= 3 ? 'Высокая' : 'Средняя',
                              name: row.name + ' (' + row.model + ')',
                              category: 'Плановое ТО',
                              taxSystem: 'УСН',
                              quickAccess: false,
                              price: Math.round(row.hours * row.rate),
                              normHours: row.hours,
                              salaryType: 'percent',
                              salaryValue: settings?.salaryDefaults?.servicePercent ?? 40,
                              description: 'Импортировано из нормо-часов: ' + row.brand + ' ' + row.model,
                              consumables: [],
                              linkedProducts: [],
                              linkedServiceIds: [],
                            },
                            true
                          );
                          setSubTab('services');
                        }}
                      >
                        + В услуги
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {catModalOpen && (
        <div className="modal-backdrop" {...categoryGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) categoryGuard.close(); }}>
          <div className="modal-card settings-controls" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Новая категория услуг</h2>
              <SettingsIconButton icon="close" label="Закрыть" onClick={categoryGuard.close} />
            </div>
            <div className="modal-body">
              <label className="field-label">
                Название категории
                <SettingsInput data-field="category"
                  type="text"
                  value={newCatName}
                  placeholder="Например: Рулевое управление"
                  onChange={(e) => { setNewCatName(e.target.value); setCategorySaveError(''); }}
                />
              </label>
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={categoryGuard.close}>
                  Закрыть
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!categoryGuard.canSave}
                  onClick={() => void categoryGuard.save()}
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editing && (
        <ServiceItemModal
          open={Boolean(editing)}
          service={editing}
          isNew={isNew}
          allServices={services}
          warehouse={warehouse}
          staff={staff}
          settings={settings}
          onClose={() => setEditing(null)}
          onSave={(saved) => {
            onSaveService(saved, isNew);
            setEditing(null);
          }}
          onDelete={(id) => {
            void Promise.resolve(onDeleteService(id)).then((deleted) => {
              if (deleted !== false) setEditing(null);
            });
          }}
          onMerge={(srcId, dstId) => {
            onMergeServices(srcId, dstId);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
};
