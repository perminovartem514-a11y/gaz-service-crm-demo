import { SettingsIconButton, SettingsInput } from './SettingsControls';
import { isColumnVisible } from '../logic/appSettings';
import React, { useEffect, useMemo, useState } from 'react';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useDraftRemoval } from './useDraftRemoval';
import {
  ClientAppeal,
  ClientContract,
  ClientRecord,
  ContractKind,
  CounterpartyKind,
  CrmSettings,
  buildDefaultSettings,
  DiscountCardItem,
  Sale,
  VehicleRecord,
  WorkOrder,
  formatMoney,
  formatRuDateTime,
  makeId,
} from '../types';
import { calcWorkOrderTotals } from '../logic/math';
import { calcReconciliation } from '../logic/reports';
import { CategoryTree } from './CategoryTree';
import {
  categoryMatchesSelection,
  collectCategoryPaths,
  countItemsInCategory,
  previewDeleteCategory,
} from '../logic/categories';
import { calcSaleTotals, inferCounterpartyKind } from '../logic/sales';
import { escapeCsvCell } from '../logic/reports';
import { DateRangePresets, RuDateInput } from './RuDateFields';
import { ListPrintButton } from './ListPrint';

type CardTab = 'main' | 'contracts' | 'vehicles' | 'discount' | 'appeals' | 'reconcile';

interface ContractorsTabProps {
  clients: ClientRecord[];
  workOrders: WorkOrder[];
  sales: Sale[];
  discountCards: DiscountCardItem[];
  settings?: CrmSettings;
  categories: string[];
  onAddCategory: (name: string, parentPath?: string | null) => string | null;
  onRenameCategory: (path: string, newName: string) => string | null;
  onDeleteCategory: (path: string) => string | null;
  onSaveClient: (client: ClientRecord, isNew: boolean) => void;
  onDeleteClient: (clientId: string) => void;
  onCreateWorkOrderForClient: (client: ClientRecord, vehicle: VehicleRecord) => void;
}

const COLS = [
  { id: 'name', label: 'Контрагент' },
  { id: 'vehicle', label: 'Авто' },
  { id: 'plate', label: 'Номер авто' },
  { id: 'phone', label: 'Телефон' },
  { id: 'kind', label: 'Тип' },
  { id: 'inn', label: 'ИНН' },
] as const;

export const ContractorsTab: React.FC<ContractorsTabProps> = ({
  clients,
  workOrders,
  sales,
  discountCards,
  settings,
  categories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onSaveClient,
  onDeleteClient,
  onCreateWorkOrderForClient,
}) => {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [kindFilter, setKindFilter] = useState<CounterpartyKind | 'all'>('all');
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>({
    name: true,
    vehicle: true,
    plate: true,
    phone: true,
    kind: false,
    inn: false,
  });

  useEffect(() => {
    if (!settings) return;
    setVisibleCols((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) next[key] = isColumnVisible(settings, 'clients', key);
      return next;
    });
  }, [settings]);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  const [editing, setEditing] = useState<{ data: ClientRecord; isNew: boolean } | null>(null);
  const [cardTab, setCardTab] = useState<CardTab>('main');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Quick sub-form states inside modal
  const [newContractName, setNewContractName] = useState('');
  const [newContractNum, setNewContractNum] = useState('');
  const [newVehModel, setNewVehModel] = useState('');
  const [newVehPlate, setNewVehPlate] = useState('');
  const [newVehVin, setNewVehVin] = useState('');
  const [newAppealText, setNewAppealText] = useState('');
  const [newAppealType, setNewAppealType] = useState<ClientAppeal['type']>('Звонок');
  const [extraPhoneInput, setExtraPhoneInput] = useState('');

  const allCategories = useMemo(
    () =>
      collectCategoryPaths(
        ['Клиенты', 'Корпоративные клиенты', 'Поставщики', ...categories],
        clients.map((cl) => cl.category || 'Клиенты')
      ),
    [categories, clients]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clients.filter((c) => {
      if (!categoryMatchesSelection(c.category || 'Клиенты', selectedCategory, 'Клиенты')) return false;
      const k = inferCounterpartyKind(c);
      if (kindFilter !== 'all' && k !== kindFilter) return false;
      if (q) {
        const hay = [
          c.name,
          c.phone,
          c.inn ?? '',
          c.email ?? '',
          ...c.vehicles.map((v) => v.model + ' ' + v.plate + ' ' + v.vin),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [clients, selectedCategory, kindFilter, search]);

  const openNew = () => {
    setCardTab('main');
    setEditing({
      isNew: true,
      data: {
        id: makeId('cl'),
        name: '',
        category: selectedCategory !== 'all' ? selectedCategory : 'Клиенты',
        kind: 'person',
        phone: '',
        extraPhones: [],
        vehicles: [],
        contracts: [],
        appeals: [],
      },
    });
  };

  const openEdit = (c: ClientRecord) => {
    setCardTab('main');
    setEditing({
      isNew: false,
      data: {
        ...c,
        kind: inferCounterpartyKind(c),
        extraPhones: [...(c.extraPhones ?? [])],
        vehicles: c.vehicles.map((v) => ({ ...v })),
        contracts: (c.contracts ?? []).map((x) => ({ ...x })),
        appeals: (c.appeals ?? []).map((x) => ({ ...x })),
      },
    });
  };

  const exportCsv = () => {
    const header = ['Категория', 'Тип', 'Контрагент', 'Авто', 'Номер авто', 'Телефон', 'ИНН', 'E-mail'];
    const rows = filtered.map((c) =>
      [
        c.category || 'Клиенты',
        (settings?.counterpartyTypes ?? []).find((t) => t.id === inferCounterpartyKind(c))?.name ?? (inferCounterpartyKind(c) === 'company' ? 'Юр.лицо' : 'Физ.лицо'),
        c.name,
        c.vehicles.map((v) => v.model).join(', '),
        c.vehicles.map((v) => v.plate).join(', '),
        c.phone,
        c.inn ?? '',
        c.email ?? '',
      ]
        .map(escapeCsvCell)
        .join(';')
    );
    const csv = '\uFEFF' + [header.map(escapeCsvCell).join(';'), ...rows].join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'kontragenty.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const reconcileRows = useMemo(() => {
    if (!editing) return [];
    const cid = editing.data.id;
    const cname = editing.data.name;
    const rows: { date: string; doc: string; amount: number; kind: string }[] = [];
    for (const wo of workOrders) {
      if (wo.clientId === cid || (cname && wo.clientName === cname)) {
        const d = wo.startDateTime.slice(0, 10);
        if (dateFrom && d < dateFrom) continue;
        if (dateTo && d > dateTo) continue;
        rows.push({
          date: wo.startDateTime,
          doc: 'Заказ-наряд №' + wo.number + ' (' + wo.vehicleModel + ')',
          amount: calcWorkOrderTotals(wo).grandTotal,
          kind: 'Заказ-наряд',
        });
      }
    }
    for (const s of sales) {
      if (s.clientId === cid || (cname && s.clientName === cname)) {
        const d = s.date.slice(0, 10);
        if (dateFrom && d < dateFrom) continue;
        if (dateTo && d > dateTo) continue;
        rows.push({
          date: s.date,
          doc: 'Отгрузка ' + s.number,
          amount: calcSaleTotals(s).total,
          kind: 'Продажа',
        });
      }
    }
    return rows.sort((a, b) => b.date.localeCompare(a.date));
  }, [editing, workOrders, sales, dateFrom, dateTo]);

    const removeContractorItem = useDraftRemoval(editing, setEditing);

    const guard = useUnsavedChanges({
    id: 'contractor',
    open: Boolean(editing),
    session: editing?.data.id,
    name: editing ? (editing.isNew ? 'Новый контрагент' : clients.find((c) => c.id === editing.data.id)?.name || editing.data.name || 'Контрагент') : '',
    value: editing?.data ?? null,
    errors: editing ? {name: !editing.data.name.trim() && 'Укажите название или имя контрагента.', email: Boolean(editing.data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(editing.data.email)) && 'Укажите корректный адрес электронной почты.',} : {},
    save: () => {
      if (!editing) return false;
      onSaveClient(editing.data, editing.isNew);
      setEditing(null);
      return true;
    },
    close: () => setEditing(null),
  });

    const [categorySaveError, setCategorySaveError] = useState('');
  const categoryGuard = useUnsavedChanges({
    id: 'contractors-category',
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
          <h1>Контрагенты</h1>
          <p>Клиенты и поставщики: физлица и юрлица, договоры, автомобили, скидки и сверка документов</p>
        </div>
        <div className="header-actions-inline">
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
                {COLS.map((c) => (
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
            + Добавить контрагента
          </button>
        </div>
      </div>

      <div className="folder-split-layout">
        <CategoryTree
          title="Категории"
          allLabel="Все"
          categories={allCategories}
          selected={selectedCategory}
          totalCount={clients.length}
          countFor={(path) =>
            countItemsInCategory(
              clients.map((c) => c.category || 'Клиенты'),
              path,
              'Клиенты'
            )
          }
          itemNoun={['контрагент', 'контрагента', 'контрагентов']}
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
              clients.map((c) => c.category || 'Клиенты'),
              path
            )
          }
        />

        <div className="folder-main-panel">
          <div className="filter-bar">
            <input
              type="text"
              className="filter-search"
              placeholder="Поиск: введите наименование, телефон, госномер или ИНН..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              className="post-select"
              value={kindFilter}
              onChange={(e) => setKindFilter(e.target.value as CounterpartyKind | 'all')}
            >
              <option value="all">Все типы</option>
              <option value="person">{(settings?.counterpartyTypes ?? []).find((t) => t.id === 'person')?.name ?? 'Физ.лицо'}</option>
              <option value="company">{(settings?.counterpartyTypes ?? []).find((t) => t.id === 'company')?.name ?? 'Юр.лицо'}</option>
            </select>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  {visibleCols.name && <th>Контрагент</th>}
                  {visibleCols.vehicle && <th>Авто</th>}
                  {visibleCols.plate && <th>Номер авто</th>}
                  {visibleCols.phone && <th>Телефон</th>}
                  {visibleCols.kind && <th>Тип</th>}
                  {visibleCols.inn && <th>ИНН</th>}
                  <th className="num">Действия</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c) => {
                  const firstVeh = c.vehicles[0];
                  return (
                    <tr key={c.id}>
                      {visibleCols.name && (
                        <td className="font-medium">
                          <button
                            type="button"
                            className="link-cell-btn"
                            onClick={() => openEdit(c)}
                          >
                            {c.name}
                          </button>
                        </td>
                      )}
                      {visibleCols.vehicle && (
                        <td>
                          {c.vehicles.length > 0
                            ? c.vehicles.map((v) => v.model).join(', ')
                            : '—'}
                        </td>
                      )}
                      {visibleCols.plate && (
                        <td className="mono">
                          {c.vehicles.length > 0
                            ? c.vehicles.map((v) => v.plate).join(', ')
                            : '—'}
                        </td>
                      )}
                      {visibleCols.phone && <td className="mono">{c.phone || '—'}</td>}
                      {visibleCols.kind && (
                        <td>{(settings?.counterpartyTypes ?? []).find((t) => t.id === inferCounterpartyKind(c))?.name ?? (inferCounterpartyKind(c) === 'company' ? 'Юр.лицо' : 'Физ.лицо')}</td>
                      )}
                      {visibleCols.inn && <td className="mono">{c.inn || '—'}</td>}
                      <td className="num row-actions-cell">
                        {firstVeh && (
                          <button
                            type="button"
                            className="btn-xs-outline"
                            onClick={() => onCreateWorkOrderForClient(c, firstVeh)}
                          >
                            + ЗН
                          </button>
                        )}
                        <button
                          type="button"
                          className="icon-btn-sm"
                          title="Карточка контрагента (6 вкладок)"
                          onClick={() => openEdit(c)}
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          className="icon-btn-sm danger"
                          title="Удалить"
                          onClick={() => onDeleteClient(c.id)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="empty-table-cell">
                      Контрагенты не найдены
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

      {/* Full 6-tab Splus Counterparty Card Modal */}
      {editing && (
        <div className="modal-backdrop" {...guard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) guard.close(); }}>
          <div className="modal-card modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {editing.isNew ? 'Новый контрагент' : 'Контрагент: ' + editing.data.name}
              </h2>
              <button type="button" className="modal-close" onClick={guard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="subtabs-bar compact-subtabs scrollable-subtabs">
                {(
                  [
                    { id: 'main', label: 'Основная' },
                    { id: 'contracts', label: 'Договоры (' + (editing.data.contracts?.length ?? 0) + ')' },
                    { id: 'vehicles', label: 'Автомобили (' + editing.data.vehicles.length + ')' },
                    { id: 'discount', label: 'Дисконтная карта' },
                    { id: 'appeals', label: 'Обращения (' + (editing.data.appeals?.length ?? 0) + ')' },
                    { id: 'reconcile', label: 'Сверка' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className={'subtab-btn ' + (cardTab === t.id ? 'active' : '')}
                    onClick={() => setCardTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* TAB 1: ОСНОВНАЯ (Физ.лицо / Юр.лицо) */}
              {cardTab === 'main' && (
                <div>
                  <label className="field-label">
                    Тип контрагента
                    <select
                      value={editing.data.kind ?? 'person'}
                      onChange={(e) =>
                        setEditing({ ...editing, data: { ...editing.data, kind: e.target.value } })
                      }
                    >
                      {(settings?.counterpartyTypes ?? [{ id: 'person', name: 'Физ.лицо' }, { id: 'company', name: 'Юр.лицо' }]).map((t) => (
                        <option key={t.id} value={t.id}>{t.name}</option>
                      ))}
                    </select>
                  </label>

                  <div className="form-grid-3">
                    <label className="field-label">
                      Категория
                      <select
                        value={editing.data.category ?? 'Клиенты'}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, category: e.target.value },
                          })
                        }
                      >
                        {allCategories.map((cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field-label">
                      {editing.data.kind === 'company' ? 'Наименование' : 'ФИО'}
                      <input data-field="name"
                        type="text"
                        value={editing.data.name}
                        onChange={(e) =>
                          setEditing({ ...editing, data: { ...editing.data, name: e.target.value } })
                        }
                      />
                    </label>
                    <label className="field-label">
                      Телефон
                      <input
                        type="text"
                        value={editing.data.phone}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, phone: e.target.value },
                          })
                        }
                      />
                    </label>
                  </div>

                  <div className="form-grid-3">
                    <label className="field-label">
                      E-mail
                      <input data-field="email"
                        type="email"
                        value={editing.data.email ?? ''}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, email: e.target.value },
                          })
                        }
                      />
                    </label>
                    <label className="field-label">
                      Контактное лицо
                      <input
                        type="text"
                        value={editing.data.contactPerson ?? ''}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, contactPerson: e.target.value },
                          })
                        }
                      />
                    </label>
                    {editing.data.kind !== 'company' ? (
                      <label className="field-label">
                        Дата рождения
                        <RuDateInput

                          value={editing.data.birthDate ?? ''}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              data: { ...editing.data, birthDate: e.target.value },
                            })
                          }
                        />
                      </label>
                    ) : (
                      <label className="field-label">
                        ИНН
                        <input
                          type="text"
                          value={editing.data.inn ?? ''}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              data: { ...editing.data, inn: e.target.value },
                            })
                          }
                        />
                      </label>
                    )}
                  </div>

                  {editing.data.kind !== 'company' ? (
                    <div className="form-grid-2">
                      <label className="field-label">
                        Адрес проживания
                        <input
                          type="text"
                          value={editing.data.address ?? ''}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              data: { ...editing.data, address: e.target.value },
                            })
                          }
                        />
                      </label>
                      <div className="field-label">
                        Дополнительные телефоны
                        <div className="inline-add-row">
                          <input
                            type="text"
                            placeholder="+7 (900) ..."
                            value={extraPhoneInput}
                            onChange={(e) => setExtraPhoneInput(e.target.value)}
                          />
                          <button
                            type="button"
                            className="btn-outline"
                            onClick={() => {
                              if (!extraPhoneInput.trim()) return;
                              setEditing({
                                ...editing,
                                data: {
                                  ...editing.data,
                                  extraPhones: [
                                    ...(editing.data.extraPhones ?? []),
                                    extraPhoneInput.trim(),
                                  ],
                                },
                              });
                              setExtraPhoneInput('');
                            }}
                          >
                            + Доп. телефон
                          </button>
                        </div>
                        {(editing.data.extraPhones ?? []).length > 0 && (
                          <div className="chip-row">
                            {(editing.data.extraPhones ?? []).map((ph, i) => (
                              <span key={ph + i} className="badge-pill">
                                {ph}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="form-grid-3">
                        <label className="field-label">
                          КПП
                          <input
                            type="text"
                            value={editing.data.kpp ?? ''}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, kpp: e.target.value },
                              })
                            }
                          />
                        </label>
                        <label className="field-label">
                          ОГРН
                          <input
                            type="text"
                            value={editing.data.ogrn ?? ''}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, ogrn: e.target.value },
                              })
                            }
                          />
                        </label>
                        <label className="field-label">
                          БИК
                          <input
                            type="text"
                            value={editing.data.bik ?? ''}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, bik: e.target.value },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="form-grid-3">
                        <label className="field-label">
                          Банк
                          <input
                            type="text"
                            value={editing.data.bank ?? ''}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, bank: e.target.value },
                              })
                            }
                          />
                        </label>
                        <label className="field-label">
                          Расчетный счет
                          <input
                            type="text"
                            value={editing.data.checkingAccount ?? ''}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, checkingAccount: e.target.value },
                              })
                            }
                          />
                        </label>
                        <label className="field-label">
                          Корреспондентский счет
                          <input
                            type="text"
                            value={editing.data.corrAccount ?? ''}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, corrAccount: e.target.value },
                              })
                            }
                          />
                        </label>
                      </div>
                      <div className="form-grid-2">
                        <label className="field-label">
                          Юридический адрес
                          <input
                            type="text"
                            value={editing.data.legalAddress ?? ''}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, legalAddress: e.target.value },
                              })
                            }
                          />
                        </label>
                        <label className="field-label">
                          Фактический адрес
                          <input
                            type="text"
                            value={editing.data.actualAddress ?? ''}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, actualAddress: e.target.value },
                              })
                            }
                          />
                        </label>
                      </div>
                    </>
                  )}

                  <label className="field-label">
                    Комментарий
                    <textarea
                      rows={2}
                      value={editing.data.notes ?? ''}
                      onChange={(e) =>
                        setEditing({ ...editing, data: { ...editing.data, notes: e.target.value } })
                      }
                    />
                  </label>
                </div>
              )}

              {/* TAB 2: ДОГОВОРЫ */}
              {cardTab === 'contracts' && (() => {
                const priceTypes = (settings ?? buildDefaultSettings()).priceTypes ?? [];
                const defaultSalePt = priceTypes.find((p) => p.isDefault)?.id ?? 'pt-retail';
                const contractKinds: ContractKind[] = ['Продажа', 'Поставка', 'Комиссия', 'Кредит', 'Подотчет', 'Зарплата', 'Прочее'];
                const updateContract = (ctId: string, patch: Partial<ClientContract>) => {
                  setEditing({
                    ...editing,
                    data: {
                      ...editing.data,
                      contracts: (editing.data.contracts ?? []).map((c) =>
                        c.id === ctId ? { ...c, ...patch } : patch.isDefault ? { ...c, isDefault: false } : c
                      ),
                    },
                  });
                };
                return (
                  <div>
                    <div className="inline-add-row">
                      <input
                        type="text"
                        placeholder="Наименование договора"
                        value={newContractName}
                        onChange={(e) => setNewContractName(e.target.value)}
                      />
                      <input
                        type="text"
                        placeholder="№ договора"
                        value={newContractNum}
                        onChange={(e) => setNewContractNum(e.target.value)}
                      />
                      <button
                        type="button"
                        className="btn-outline"
                        onClick={() => {
                          if (!newContractName.trim()) return;
                          const isFirst = (editing.data.contracts ?? []).length === 0;
                          const next: ClientContract = {
                            id: makeId('cnt'),
                            name: newContractName.trim(),
                            number: newContractNum.trim(),
                            date: new Date().toISOString().slice(0, 10),
                            contractType: 'Продажа',
                            purchasePriceTypeId: 'pt-purchase',
                            salePriceTypeId: defaultSalePt,
                            isDefault: isFirst,
                          };
                          setEditing({
                            ...editing,
                            data: {
                              ...editing.data,
                              contracts: [...(editing.data.contracts ?? []), next],
                            },
                          });
                          setNewContractName('');
                          setNewContractNum('');
                        }}
                      >
                        + Добавить договор
                      </button>
                    </div>
                    <div style={{ overflowX: 'auto' }}>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>По умолч.</th>
                            <th>Наименование / №</th>
                            <th>Тип договора</th>
                            <th>Цена закупки</th>
                            <th>Цена продажи</th>
                            <th />
                          </tr>
                        </thead>
                        <tbody>
                          {(editing.data.contracts ?? []).map((ct) => (
                            <tr key={ct.id}>
                              <td style={{ textAlign: 'center' }}>
                                <input
                                  type="radio"
                                  name="default-contract"
                                  checked={Boolean(ct.isDefault)}
                                  onChange={() => updateContract(ct.id, { isDefault: true })}
                                />
                              </td>
                              <td>
                                <div className="font-medium">{ct.name}</div>
                                <div className="td-muted mono" style={{ fontSize: 11 }}>{ct.number || 'б/н'} · {ct.date || '—'}</div>
                              </td>
                              <td>
                                <select
                                  value={ct.contractType ?? 'Продажа'}
                                  onChange={(e) => updateContract(ct.id, { contractType: e.target.value as ContractKind })}
                                >
                                  {contractKinds.map((k) => (
                                    <option key={k} value={k}>{k}</option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  value={ct.purchasePriceTypeId ?? 'pt-purchase'}
                                  onChange={(e) => updateContract(ct.id, { purchasePriceTypeId: e.target.value })}
                                >
                                  {priceTypes.map((pt) => (
                                    <option key={pt.id} value={pt.id}>{pt.name}</option>
                                  ))}
                                </select>
                              </td>
                              <td>
                                <select
                                  value={ct.salePriceTypeId ?? defaultSalePt}
                                  onChange={(e) => updateContract(ct.id, { salePriceTypeId: e.target.value })}
                                >
                                  {priceTypes.map((pt) => (
                                    <option key={pt.id} value={pt.id}>{pt.name}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="num">
                                <button
                                  type="button"
                                  className="icon-btn-sm danger"
                                  data-delete-action="ContractorsTab" onClick={() => {
  const name = ct.name || ct.number || "без названия";
  void removeContractorItem({
    title: "Удалить договор «" + name + "»?",
    name,
    description: "Договор будет удалён из карточки контрагента «" + editing.data.name + "» после сохранения. В новых документах его цены больше не будут подставляться.",
    remove: (cur) => cur ? { ...cur, data: { ...cur.data, contracts: (cur.data.contracts ?? []).filter((x) => x.id !== ct.id) } } : cur,
  });
}}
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
                );
              })()}

              {/* TAB 3: АВТОМОБИЛИ */}
              {cardTab === 'vehicles' && (
                <div>
                  <div className="inline-add-row">
                    <input
                      type="text"
                      placeholder="Марка и модель (ГАЗель Next)"
                      value={newVehModel}
                      onChange={(e) => setNewVehModel(e.target.value)}
                    />
                    <input
                      type="text"
                      placeholder="Госномер (А123ВС52)"
                      value={newVehPlate}
                      onChange={(e) => setNewVehPlate(e.target.value)}
                    />
                    <input
                      type="text"
                      placeholder="VIN"
                      value={newVehVin}
                      onChange={(e) => setNewVehVin(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => {
                        if (!newVehModel.trim()) return;
                        const veh: VehicleRecord = {
                          id: makeId('veh'),
                          model: newVehModel.trim(),
                          plate: newVehPlate.trim().toUpperCase(),
                          vin: newVehVin.trim().toUpperCase(),
                          mileage: 0,
                        };
                        setEditing({
                          ...editing,
                          data: { ...editing.data, vehicles: [...editing.data.vehicles, veh] },
                        });
                        setNewVehModel('');
                        setNewVehPlate('');
                        setNewVehVin('');
                      }}
                    >
                      + Добавить авто
                    </button>
                  </div>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Наименование</th>
                        <th>Номер</th>
                        <th>VIN</th>
                        <th className="num">Пробег</th>
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {editing.data.vehicles.map((v) => (
                        <tr key={v.id}>
                          <td className="font-medium">{v.model}</td>
                          <td className="mono">{v.plate || '—'}</td>
                          <td className="mono">{v.vin || '—'}</td>
                          <td className="num mono">{v.mileage.toLocaleString('ru-RU')} км</td>
                          <td className="num">
                            <button
                              type="button"
                              className="icon-btn-sm danger"
                              data-delete-action="ContractorsTab" onClick={() => {
  const name = v.model + (v.plate ? " (" + v.plate + ")" : "");
  const linked = workOrders.filter((w) => w.vehicleId === v.id).length;
  void removeContractorItem({
    title: "Удалить автомобиль «" + name + "»?",
    name,
    blocked: linked ? "Автомобиль указан в заказ-нарядах: " + linked + ". Удаление нарушит историю обслуживания. Оставьте автомобиль в карточке контрагента." : undefined,
    description: "Автомобиль будет удалён из карточки контрагента «" + editing.data.name + "» после сохранения.",
    remove: (cur) => cur ? { ...cur, data: { ...cur.data, vehicles: cur.data.vehicles.filter((x) => x.id !== v.id) } } : cur,
  });
}}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* TAB 4: ДИСКОНТНАЯ КАРТА */}
              {cardTab === 'discount' && (
                <div className="form-grid-2">
                  <label className="field-label">
                    Дисконтная карта клиента
                    <select
                      value={editing.data.discountCardId ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          data: { ...editing.data, discountCardId: e.target.value },
                        })
                      }
                    >
                      <option value="">Без карты</option>
                      {discountCards.map((dc) => (
                        <option key={dc.id} value={dc.id}>
                          {dc.name} ({dc.discountPct}%)
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {/* TAB 5: ОБРАЩЕНИЯ */}
              {cardTab === 'appeals' && (
                <div>
                  <div className="inline-add-row">
                    <select
                      className="post-select"
                      value={newAppealType}
                      onChange={(e) => setNewAppealType(e.target.value as ClientAppeal['type'])}
                    >
                      <option value="Звонок">Звонок</option>
                      <option value="Заявка с сайта">Заявка с сайта</option>
                      <option value="Мессенджер">Мессенджер</option>
                      <option value="Визит">Визит</option>
                    </select>
                    <input
                      type="text"
                      className="flex-1"
                      placeholder="Суть обращения..."
                      value={newAppealText}
                      onChange={(e) => setNewAppealText(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => {
                        if (!newAppealText.trim()) return;
                        const ap: ClientAppeal = {
                          id: makeId('ap'),
                          date: new Date().toISOString().slice(0, 16),
                          type: newAppealType,
                          direction: 'Входящее',
                          comment: newAppealText.trim(),
                          responsible: 'Администратор',
                        };
                        setEditing({
                          ...editing,
                          data: {
                            ...editing.data,
                            appeals: [ap, ...(editing.data.appeals ?? [])],
                          },
                        });
                        setNewAppealText('');
                      }}
                    >
                      + Добавить обращение
                    </button>
                  </div>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Дата</th>
                        <th>Тип</th>
                        <th>Направление</th>
                        <th>Комментарий</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(editing.data.appeals ?? []).map((ap) => (
                        <tr key={ap.id}>
                          <td className="mono">{formatRuDateTime(ap.date)}</td>
                          <td>{ap.type}</td>
                          <td>{ap.direction}</td>
                          <td>{ap.comment}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* TAB 6: СВЕРКА (ТОЛЬКО СУММЫ ЗН И ОТГРУЗОК, БЕЗ КАССЫ) */}
              {cardTab === 'reconcile' && (
                <div>
                  <div className="filter-bar">
                    <RuDateInput

                      className="date-input-sm"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                    />
                    <RuDateInput

                      className="date-input-sm"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                    />
          <DateRangePresets from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
                    <ListPrintButton settings={settings} title="Акт сверки" label="Экспорт и печать" />
                  </div>
                  {(() => {
                    const recSummary = calcReconciliation(
                      reconcileRows.map((r) => ({
                        date: r.date.slice(0, 10),
                        doc: `${r.doc} (${r.kind})`,
                        debit: r.amount,
                        credit: 0,
                      })),
                      dateFrom || undefined,
                      dateTo || undefined
                    );
                    return (
                      <>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginBottom: 12 }}>
                          <div className="mini-stat"><span className="td-muted">Сальдо начальное</span><strong className="tabular-nums">{formatMoney(recSummary.openingBalance)}</strong></div>
                          <div className="mini-stat"><span className="td-muted">Оборот (Дебет)</span><strong className="tabular-nums">{formatMoney(recSummary.debitTurnover)}</strong></div>
                          <div className="mini-stat"><span className="td-muted">Оборот (Кредит)</span><strong className="tabular-nums">{formatMoney(recSummary.creditTurnover)}</strong></div>
                          <div className="mini-stat"><span className="td-muted">Сальдо конечное</span><strong className="tabular-nums">{formatMoney(recSummary.closingBalance)}</strong></div>
                        </div>
                        <table className="data-table">
                          <thead>
                            <tr>
                              <th>Дата</th>
                              <th>Документ</th>
                              <th className="num">Дебет</th>
                              <th className="num">Кредит</th>
                              <th className="num">Сальдо</th>
                            </tr>
                          </thead>
                          <tbody>
                            {recSummary.rows.map((r, idx) => (
                              <tr key={idx}>
                                <td className="mono">{r.date}</td>
                                <td className="font-medium">{r.doc}</td>
                                <td className="num mono">{r.debit > 0 ? formatMoney(r.debit) : '—'}</td>
                                <td className="num mono">{r.credit > 0 ? formatMoney(r.credit) : '—'}</td>
                                <td className="num mono font-medium">{formatMoney(r.runningBalance)}</td>
                              </tr>
                            ))}
                            {recSummary.rows.length === 0 && (
                              <tr>
                                <td colSpan={5} className="empty-table-cell">
                                  Документов за выбранный период нет
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={guard.close}>
                  Закрыть
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!guard.canSave}
                  onClick={() => void guard.save()}
                  data-save-action="true"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {catModalOpen && (
        <div className="modal-backdrop" {...categoryGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) categoryGuard.close(); }}>
          <div className="modal-card settings-controls" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Новая категория контрагентов</h2>
              <SettingsIconButton icon="close" label="Закрыть" onClick={categoryGuard.close} />
            </div>
            <div className="modal-body">
              <label className="field-label">
                Название категории
                <SettingsInput data-field="category"
                  type="text"
                  value={newCatName}
                  placeholder="Например: Страховые компании"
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
    </div>
  );
};
