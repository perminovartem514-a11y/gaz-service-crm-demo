import React, { useMemo, useState } from 'react';
import {
  ClientRecord,
  ComplexityLevel,
  POSTS,
  STATUSES,
  STATUS_MAP,
  ServiceItem,
  StaffMember,
  StatusId,
  WarehouseItem,
  WorkOrder,
  WorkOrderProductLine,
  formatMoney,
  formatQty,
  makeId,
} from '../types';
import { calcLineTotal, calcWorkOrderTotals, clampNonNegative, clampPct, roundQty } from '../logic/math';
import { shouldDeductStock } from '../logic/inventory';
import { addServiceWithLinks } from '../logic/linking';

type WoTab = 'client' | 'services' | 'products' | 'quick' | 'recommendations' | 'tasks';

interface WorkOrderModalProps {
  open: boolean;
  initialOrder: WorkOrder | null;
  warehouse: WarehouseItem[];
  services: ServiceItem[];
  clients: ClientRecord[];
  staff: StaffMember[];
  onClose: () => void;
  onSave: (order: WorkOrder) => void;
  onDelete?: (orderId: string) => void;
  onQuickCreateClient: (client: ClientRecord) => void;
}

export const WorkOrderModal: React.FC<WorkOrderModalProps> = ({
  open,
  initialOrder,
  warehouse,
  services,
  clients,
  staff,
  onClose,
  onSave,
  onDelete,
  onQuickCreateClient,
}) => {
  const [draft, setDraft] = useState<WorkOrder | null>(initialOrder);
  const [activeTab, setActiveTab] = useState<WoTab>('client');
  const [localNotice, setLocalNotice] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Search states
  const [clientQuery, setClientQuery] = useState('');
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false);
  const [showNewClientForm, setShowNewClientForm] = useState(false);
  const [newClientName, setNewClientName] = useState('');
  const [newClientPhone, setNewClientPhone] = useState('');
  const [newVehicleModel, setNewVehicleModel] = useState('ГАЗель Next');
  const [newVehiclePlate, setNewVehiclePlate] = useState('');
  const [newVehicleVin, setNewVehicleVin] = useState('');

  const [serviceQuery, setServiceQuery] = useState('');
  const [serviceDropdownOpen, setServiceDropdownOpen] = useState(false);

  const [productQuery, setProductQuery] = useState('');
  const [productDropdownOpen, setProductDropdownOpen] = useState(false);

  const [newRecText, setNewRecText] = useState('');
  const [newRecRemind, setNewRecRemind] = useState(true);

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskAssigneeId, setNewTaskAssigneeId] = useState(staff[0]?.id ?? '');

  const [confirmDelete, setConfirmDelete] = useState(false);

  // Sync draft whenever modal opens with a new order
  React.useEffect(() => {
    if (open && initialOrder) {
      setDraft(structuredClone(initialOrder));
      setActiveTab(initialOrder.clientName ? 'services' : 'client');
      setClientQuery('');
      setServiceQuery('');
      setProductQuery('');
      setLocalNotice(null);
      setSaveError(null);
      setShowNewClientForm(false);
      setConfirmDelete(false);
    }
  }, [open, initialOrder]);

  const totals = useMemo(() => (draft ? calcWorkOrderTotals(draft) : null), [draft]);

  const clientMatches = useMemo(() => {
    const q = clientQuery.trim().toLowerCase();
    const list: { client: ClientRecord; vehicle: ClientRecord['vehicles'][number] }[] = [];
    for (const c of clients) {
      for (const v of c.vehicles) {
        const hay = `${v.plate} ${v.model} ${v.vin} ${c.name} ${c.phone}`.toLowerCase();
        if (!q || hay.includes(q)) {
          list.push({ client: c, vehicle: v });
        }
      }
    }
    return list.slice(0, 10);
  }, [clients, clientQuery]);

  const serviceMatches = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    return services
      .filter((s) => !q || `${s.name} ${s.category}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [services, serviceQuery]);

  const productMatches = useMemo(() => {
    const q = productQuery.trim().toLowerCase();
    return warehouse
      .filter((w) => !q || `${w.name} ${w.oem} ${w.category} ${w.manufacturer}`.toLowerCase().includes(q))
      .slice(0, 12);
  }, [warehouse, productQuery]);

  const quickServices = useMemo(() => services.filter((s) => s.quickAccess), [services]);
  const quickProducts = useMemo(() => warehouse.filter((w) => w.quickAccess), [warehouse]);

  if (!open || !draft || !totals) return null;

  const notify = (msg: string) => {
    setLocalNotice(msg);
    setTimeout(() => {
      setLocalNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const defaultExecutor = staff.find((s) => s.postId === draft.postId) ?? staff[0];

  const handleSelectClientVehicle = (
    c: ClientRecord,
    v: ClientRecord['vehicles'][number]
  ) => {
    setDraft({
      ...draft,
      clientId: c.id,
      clientName: c.name,
      clientPhone: c.phone,
      vehicleId: v.id,
      vehicleModel: v.model,
      vehiclePlate: v.plate,
      vehicleVin: v.vin,
      mileage: v.mileage,
    });
    setClientQuery('');
    setClientDropdownOpen(false);
    notify(`Подставлен клиент ${c.name} (${v.plate})`);
  };

  const handleCreateQuickClient = () => {
    if (!newClientName.trim() || !newVehiclePlate.trim()) {
      notify('Укажите имя клиента и госномер авто');
      return;
    }
    const veh = {
      id: makeId('veh'),
      model: newVehicleModel.trim() || 'ГАЗель Next',
      plate: newVehiclePlate.trim().toUpperCase(),
      vin: newVehicleVin.trim().toUpperCase() || 'X96DEMO' + Math.floor(100000 + Math.random() * 899999),
      mileage: 0,
    };
    const rec: ClientRecord = {
      id: makeId('cl'),
      name: newClientName.trim(),
      phone: newClientPhone.trim() || '+7 (900) 000-00-00',
      vehicles: [veh],
    };
    onQuickCreateClient(rec);
    handleSelectClientVehicle(rec, veh);
    setShowNewClientForm(false);
    setNewClientName('');
    setNewClientPhone('');
    setNewVehiclePlate('');
    setNewVehicleVin('');
  };

  const handleAddService = (svc: ServiceItem) => {
    const res = addServiceWithLinks(draft, svc, services, warehouse, defaultExecutor);
    setDraft(res.order);
    setServiceQuery('');
    setServiceDropdownOpen(false);
    notify(res.message);
  };

  const handleAddProductManual = (item: WarehouseItem) => {
    const existing = draft.products.find((p) => p.itemId === item.id);
    let nextProducts: WorkOrderProductLine[];
    if (existing) {
      nextProducts = draft.products.map((p) =>
        p.id === existing.id ? { ...p, qty: roundQty(p.qty + 1) } : p
      );
    } else {
      nextProducts = [
        ...draft.products,
        {
          id: makeId('wop'),
          itemId: item.id,
          name: item.name,
          oem: item.oem,
          warehouse: item.warehouse,
          unit: item.unit,
          qty: 1,
          price: item.salePrice,
          purchasePrice: item.purchasePrice,
          discountPct: 0,
          source: 'manual',
          sourceLabel: 'вручную',
        },
      ];
    }
    setDraft({ ...draft, products: nextProducts });
    setProductQuery('');
    setProductDropdownOpen(false);
    notify(`Добавлен товар «${item.name}»`);
  };

  const handleAddRecommendation = () => {
    if (!newRecText.trim()) return;
    setDraft({
      ...draft,
      recommendations: [
        ...draft.recommendations,
        {
          id: makeId('rec'),
          text: newRecText.trim(),
          remindClient: newRecRemind,
          done: false,
        },
      ],
    });
    setNewRecText('');
  };

  const handleAddTask = () => {
    if (!newTaskTitle.trim()) return;
    const assignee = staff.find((s) => s.id === newTaskAssigneeId) ?? staff[0];
    setDraft({
      ...draft,
      tasks: [
        ...draft.tasks,
        {
          id: makeId('tsk'),
          title: newTaskTitle.trim(),
          assigneeId: assignee?.id ?? '',
          assigneeName: assignee?.name ?? 'Не назначен',
          done: false,
        },
      ],
    });
    setNewTaskTitle('');
  };

  // Явная валидация в JS: никаких «тихих» отказов — ошибка видна в шапке,
  // а модалка переключается на вкладку с проблемным полем.
  const failSave = (msg: string, tab?: WoTab) => {
    if (tab) setActiveTab(tab);
    setLocalNotice(null);
    setSaveError(msg);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const badNum = (v: number) => !Number.isFinite(v) || v < 0;
    if (!draft.startDateTime) {
      failSave('Не сохранено: укажите дату и время начала заказ-наряда.');
      return;
    }
    if (badNum(draft.serviceDiscountPct) || draft.serviceDiscountPct > 100) {
      failSave('Не сохранено: скидка на услуги должна быть от 0 до 100 %.');
      return;
    }
    if (badNum(draft.productDiscountPct) || draft.productDiscountPct > 100) {
      failSave('Не сохранено: скидка на товары должна быть от 0 до 100 %.');
      return;
    }
    if (badNum(draft.paidAmount)) {
      failSave('Не сохранено: сумма «Оплачено» должна быть числом не меньше 0.');
      return;
    }
    for (const s of draft.services) {
      if (!Number.isFinite(s.qty) || s.qty <= 0) {
        failSave('Не сохранено: у услуги «' + s.name + '» количество должно быть больше 0.', 'services');
        return;
      }
      if (badNum(s.price)) {
        failSave('Не сохранено: у услуги «' + s.name + '» цена должна быть числом не меньше 0.', 'services');
        return;
      }
      if (badNum(s.discountPct) || s.discountPct > 100) {
        failSave('Не сохранено: у услуги «' + s.name + '» скидка должна быть от 0 до 100 %.', 'services');
        return;
      }
    }
    for (const p of draft.products) {
      if (!Number.isFinite(p.qty) || p.qty <= 0) {
        failSave('Не сохранено: у товара «' + p.name + '» количество должно быть больше 0.', 'products');
        return;
      }
      if (badNum(p.price)) {
        failSave('Не сохранено: у товара «' + p.name + '» цена должна быть числом не меньше 0.', 'products');
        return;
      }
      if (badNum(p.discountPct) || p.discountPct > 100) {
        failSave('Не сохранено: у товара «' + p.name + '» скидка должна быть от 0 до 100 %.', 'products');
        return;
      }
    }
    setSaveError(null);
    onSave(draft);
  };

  const isDeducting = shouldDeductStock(draft.status);
  const statusMeta = STATUS_MAP[draft.status];

  return (
    <div className="modal-backdrop wo-backdrop" onClick={onClose}>
      <div
        className="modal-card wo-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Заказ-наряд №${draft.number}`}
      >
        <button
          type="button"
          className="modal-close modal-close-round"
          onClick={onClose}
          aria-label="Закрыть"
          title="Закрыть"
        >
          ×
        </button>
        <form onSubmit={handleSubmit} className="wo-form" noValidate>
          {/* Header */}
          <div className="wo-header">
            <div className="wo-title-row">
              <div className="wo-title-left">
                <h2>
                  {draft.number ? `Заказ-наряд №${draft.number}` : 'Новый заказ-наряд'}
                </h2>
                <span
                  className="status-pill"
                  style={{ backgroundColor: statusMeta.color }}
                >
                  {statusMeta.label}
                </span>
                <span
                  className={`stock-mode-badge ${isDeducting ? 'deducted' : 'reserved'}`}
                  title="При статусах «В работе», «Готов к выдаче», «Закрыт» товары списываются со склада по разнице без дублей. При статусе «Записан» — числятся в заявках."
                >
                  {isDeducting
                    ? 'Списание со склада: да (по разнице)'
                    : 'В заявке (резерв)'}
                </span>
              </div>
              <div className="wo-title-actions">
                <button
                  type="button"
                  className="btn-outline btn-sm"
                  onClick={() => window.print()}
                  title="Распечатать заказ-наряд"
                >
                  Печать
                </button>
                <button type="submit" className="btn-coral btn-sm wo-header-save">
                  Сохранить
                </button>
              </div>
            </div>

            {/* Meta controls row */}
            <div className="wo-meta-grid">
              <label className="wo-field">
                <span>Статус</span>
                <select
                  value={draft.status}
                  onChange={(e) =>
                    setDraft({ ...draft, status: e.target.value as StatusId })
                  }
                >
                  {STATUSES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="wo-field">
                <span>Начинается с</span>
                <input
                  type="datetime-local"
                  value={draft.startDateTime}
                  onChange={(e) =>
                    setDraft({ ...draft, startDateTime: e.target.value })
                  }
                />
              </label>

              <label className="wo-field">
                <span>Завершается</span>
                <input
                  type="datetime-local"
                  value={draft.endDateTime}
                  onChange={(e) =>
                    setDraft({ ...draft, endDateTime: e.target.value })
                  }
                />
              </label>

              <label className="wo-field">
                <span>Пост</span>
                <select
                  value={draft.postId}
                  onChange={(e) =>
                    setDraft({ ...draft, postId: Number(e.target.value) as 1 | 2 | 3 })
                  }
                >
                  {POSTS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.master.split(' ')[0]})
                    </option>
                  ))}
                </select>
              </label>

              <label className="wo-field">
                <span>Сложность</span>
                <select
                  value={draft.complexity}
                  onChange={(e) =>
                    setDraft({ ...draft, complexity: e.target.value as ComplexityLevel })
                  }
                >
                  <option value="">Не выбрано</option>
                  <option value="Низкая">Низкая</option>
                  <option value="Средняя">Средняя</option>
                  <option value="Высокая">Высокая</option>
                </select>
              </label>
            </div>

            {/* Financial bar */}
            <div className="wo-finance-bar">
              <div className="wo-discounts">
                <label className="wo-inline-field">
                  <span>Скидка услуги, %</span>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    max={100}
                    value={draft.serviceDiscountPct}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        serviceDiscountPct: clampPct(Number(e.target.value)),
                      })
                    }
                  />
                </label>
                <label className="wo-inline-field">
                  <span>Скидка товары, %</span>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    max={100}
                    value={draft.productDiscountPct}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        productDiscountPct: clampPct(Number(e.target.value)),
                      })
                    }
                  />
                </label>
                <label className="wo-inline-field">
                  <span>Оплачено, ₽</span>
                  <input
                    type="number"
                    step="any"
                    min={0}
                    value={draft.paidAmount}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        paidAmount: clampNonNegative(Number(e.target.value)),
                      })
                    }
                  />
                </label>
              </div>

              <div className="wo-totals">
                <div className="wo-total-item">
                  <span>Услуги</span>
                  <strong>{formatMoney(totals.servicesTotal)}</strong>
                </div>
                <div className="wo-total-item">
                  <span>Товары</span>
                  <strong>{formatMoney(totals.productsTotal)}</strong>
                </div>
                <div className="wo-total-item">
                  <span>Сумма заказа</span>
                  <strong>{formatMoney(totals.grandTotal)}</strong>
                </div>
                <div className="wo-total-item wo-total-due">
                  <span>К оплате</span>
                  <strong className={totals.balanceDue > 0 ? 'text-danger' : 'text-success'}>
                    {formatMoney(totals.balanceDue)}
                  </strong>
                </div>
              </div>
            </div>

            {/* Tabs */}
            <div className="wo-tabs" role="tablist">
              {(
                [
                  { id: 'client', label: 'Клиент' },
                  { id: 'services', label: `Услуги (${draft.services.length})` },
                  { id: 'products', label: `Товары (${draft.products.length})` },
                  { id: 'quick', label: 'Быстрое' },
                  {
                    id: 'recommendations',
                    label: `Рекомендации (${draft.recommendations.length})`,
                  },
                  { id: 'tasks', label: `Задачи (${draft.tasks.length})` },
                ] as { id: WoTab; label: string }[]
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  className={`wo-tab-btn ${activeTab === t.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          {saveError && (
            <div className="wo-error" role="alert">
              {saveError}
            </div>
          )}
          {localNotice && <div className="wo-notice">{localNotice}</div>}

          {/* Tab content */}
          <div className="wo-body">
            {/* TAB: CLIENT */}
            {activeTab === 'client' && (
              <div className="wo-section">
                <div className="autocomplete-wrap">
                  <label className="wo-field-label">
                    Поиск клиента и авто (по госномеру, телефону, имени или VIN — например, <b>С627</b> или <b>А341</b>)
                  </label>
                  <div className="autocomplete-row">
                    <input
                      type="text"
                      className="wo-search-input"
                      placeholder="Введите часть госномера (С627), телефон или имя..."
                      value={clientQuery}
                      onFocus={() => setClientDropdownOpen(true)}
                      onChange={(e) => {
                        setClientQuery(e.target.value);
                        setClientDropdownOpen(true);
                      }}
                    />
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => setShowNewClientForm((v) => !v)}
                    >
                      {showNewClientForm ? 'Скрыть форму' : '+ Новый клиент'}
                    </button>
                  </div>
                  {clientDropdownOpen && clientMatches.length > 0 && (
                    <div className="autocomplete-list">
                      {clientMatches.map(({ client, vehicle }) => (
                        <button
                          key={`${client.id}-${vehicle.id}`}
                          type="button"
                          className="autocomplete-item"
                          onClick={() => handleSelectClientVehicle(client, vehicle)}
                        >
                          <span className="ac-plate">{vehicle.plate}</span>
                          <span className="ac-main">
                            <strong>{client.name}</strong> · {vehicle.model}
                          </span>
                          <span className="ac-sub">{client.phone}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {showNewClientForm && (
                  <div className="inline-create-box">
                    <h4>Быстрое создание клиента и автомобиля</h4>
                    <div className="form-grid-2">
                      <label className="wo-field">
                        <span>ФИО или компания *</span>
                        <input
                          type="text"
                          value={newClientName}
                          onChange={(e) => setNewClientName(e.target.value)}
                          placeholder="Например, ИП Иванов Иван"
                        />
                      </label>
                      <label className="wo-field">
                        <span>Телефон</span>
                        <input
                          type="tel"
                          value={newClientPhone}
                          onChange={(e) => setNewClientPhone(e.target.value)}
                          placeholder="+7 (900) 000-00-00"
                        />
                      </label>
                      <label className="wo-field">
                        <span>Марка и модель авто</span>
                        <input
                          type="text"
                          value={newVehicleModel}
                          onChange={(e) => setNewVehicleModel(e.target.value)}
                          placeholder="ГАЗель Next"
                        />
                      </label>
                      <label className="wo-field">
                        <span>Госномер *</span>
                        <input
                          type="text"
                          value={newVehiclePlate}
                          onChange={(e) => setNewVehiclePlate(e.target.value)}
                          placeholder="А123ВС52"
                        />
                      </label>
                      <label className="wo-field">
                        <span>VIN (необязательно)</span>
                        <input
                          type="text"
                          value={newVehicleVin}
                          onChange={(e) => setNewVehicleVin(e.target.value)}
                          placeholder="X96..."
                        />
                      </label>
                    </div>
                    <div style={{ marginTop: 10 }}>
                      <button
                        type="button"
                        className="btn-primary btn-sm"
                        onClick={handleCreateQuickClient}
                      >
                        Создать и выбрать
                      </button>
                    </div>
                  </div>
                )}

                <div className="form-grid-2" style={{ marginTop: 14 }}>
                  <label className="wo-field">
                    <span>Клиент</span>
                    <input
                      type="text"
                      value={draft.clientName}
                      onChange={(e) => setDraft({ ...draft, clientName: e.target.value })}
                      placeholder="ФИО или организация"
                    />
                  </label>
                  <label className="wo-field">
                    <span>Телефон</span>
                    <input
                      type="tel"
                      value={draft.clientPhone}
                      onChange={(e) => setDraft({ ...draft, clientPhone: e.target.value })}
                      placeholder="+7 (900) 000-00-00"
                    />
                  </label>
                  <label className="wo-field">
                    <span>Автомобиль</span>
                    <input
                      type="text"
                      value={draft.vehicleModel}
                      onChange={(e) => setDraft({ ...draft, vehicleModel: e.target.value })}
                      placeholder="ГАЗ Бизнес / ГАЗель Next"
                    />
                  </label>
                  <label className="wo-field">
                    <span>Госномер</span>
                    <input
                      type="text"
                      value={draft.vehiclePlate}
                      onChange={(e) => setDraft({ ...draft, vehiclePlate: e.target.value })}
                      placeholder="С627АА78"
                    />
                  </label>
                  <label className="wo-field">
                    <span>VIN</span>
                    <input
                      type="text"
                      value={draft.vehicleVin}
                      onChange={(e) => setDraft({ ...draft, vehicleVin: e.target.value })}
                      placeholder="X96..."
                    />
                  </label>
                  <label className="wo-field">
                    <span>Пробег, км</span>
                    <input
                      type="number"
                      step="any"
                      min={0}
                      value={draft.mileage}
                      onChange={(e) =>
                        setDraft({ ...draft, mileage: clampNonNegative(Number(e.target.value)) })
                      }
                    />
                  </label>
                </div>

                <label className="wo-field" style={{ marginTop: 12 }}>
                  <span>Причина обращения / комментарий мастера</span>
                  <textarea
                    rows={3}
                    value={draft.comment}
                    onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
                    placeholder="Жалобы клиента, согласованные работы..."
                  />
                </label>
              </div>
            )}

            {/* TAB: SERVICES */}
            {activeTab === 'services' && (
              <div className="wo-section">
                <div className="autocomplete-wrap">
                  <label className="wo-field-label">
                    + Добавить услугу (попробуйте: <b>т.о</b>, <b>колод</b>, <b>стартер</b> — связанные товары подтянутся автоматически)
                  </label>
                  <input
                    type="text"
                    className="wo-search-input"
                    placeholder="Начните вводить название услуги..."
                    value={serviceQuery}
                    onFocus={() => setServiceDropdownOpen(true)}
                    onChange={(e) => {
                      setServiceQuery(e.target.value);
                      setServiceDropdownOpen(true);
                    }}
                  />
                  {serviceDropdownOpen && serviceMatches.length > 0 && (
                    <div className="autocomplete-list">
                      {serviceMatches.map((svc) => {
                        const linkedCount =
                          svc.linkedProducts.length + svc.consumables.length;
                        return (
                          <button
                            key={svc.id}
                            type="button"
                            className="autocomplete-item"
                            onClick={() => handleAddService(svc)}
                          >
                            <span className="ac-main">
                              <strong>{svc.name}</strong>
                              <span className="ac-cat">{svc.category}</span>
                            </span>
                            <span className="ac-right">
                              {linkedCount > 0 && (
                                <span className="badge-link">+{linkedCount} поз.</span>
                              )}
                              <strong>{formatMoney(svc.price)}</strong>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {draft.services.length === 0 ? (
                  <div className="empty-box">
                    Услуги ещё не добавлены. Выберите услугу из поиска выше или на вкладке «Быстрое».
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="crm-table compact-table">
                      <thead>
                        <tr>
                          <th>Наименование услуги</th>
                          <th>Исполнитель</th>
                          <th style={{ width: 72 }}>Кол-во</th>
                          <th style={{ width: 100 }}>Цена, ₽</th>
                          <th style={{ width: 76 }}>Скидка %</th>
                          <th style={{ width: 105 }}>Сумма</th>
                          <th style={{ width: 42 }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {draft.services.map((line) => (
                          <tr key={line.id}>
                            <td className="td-bold">{line.name}</td>
                            <td>
                              <select
                                className="cell-input"
                                value={line.executorId}
                                onChange={(e) => {
                                  const st = staff.find((s) => s.id === e.target.value);
                                  setDraft({
                                    ...draft,
                                    services: draft.services.map((s) =>
                                      s.id === line.id
                                        ? {
                                            ...s,
                                            executorId: e.target.value,
                                            executorName: st?.name ?? 'Не назначен',
                                          }
                                        : s
                                    ),
                                  });
                                }}
                              >
                                <option value="">Не назначен</option>
                                {staff.map((st) => (
                                  <option key={st.id} value={st.id}>
                                    {st.name}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td>
                              <input
                                type="number"
                                step="any"
                                className="cell-input"
                                min={0.1}
                                value={line.qty}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    services: draft.services.map((s) =>
                                      s.id === line.id
                                        ? { ...s, qty: clampNonNegative(Number(e.target.value)) }
                                        : s
                                    ),
                                  })
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="any"
                                className="cell-input"
                                min={0}
                                value={line.price}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    services: draft.services.map((s) =>
                                      s.id === line.id
                                        ? { ...s, price: clampNonNegative(Number(e.target.value)) }
                                        : s
                                    ),
                                  })
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                step="any"
                                className="cell-input"
                                min={0}
                                max={100}
                                value={line.discountPct}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    services: draft.services.map((s) =>
                                      s.id === line.id
                                        ? { ...s, discountPct: clampPct(Number(e.target.value)) }
                                        : s
                                    ),
                                  })
                                }
                              />
                            </td>
                            <td className="td-num">
                              {formatMoney(calcLineTotal(line.qty, line.price, line.discountPct))}
                            </td>
                            <td>
                              <button
                                type="button"
                                className="icon-danger-btn"
                                title="Удалить услугу"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    services: draft.services.filter((s) => s.id !== line.id),
                                  })
                                }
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
              </div>
            )}

            {/* TAB: PRODUCTS */}
            {activeTab === 'products' && (
              <div className="wo-section">
                <div className="autocomplete-wrap">
                  <label className="wo-field-label">
                    + Добавить товар со склада вручную (название или OEM)
                  </label>
                  <input
                    type="text"
                    className="wo-search-input"
                    placeholder="Например: масло, фильтр, колодки..."
                    value={productQuery}
                    onFocus={() => setProductDropdownOpen(true)}
                    onChange={(e) => {
                      setProductQuery(e.target.value);
                      setProductDropdownOpen(true);
                    }}
                  />
                  {productDropdownOpen && productMatches.length > 0 && (
                    <div className="autocomplete-list">
                      {productMatches.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          className="autocomplete-item"
                          onClick={() => handleAddProductManual(item)}
                        >
                          <span className="ac-main">
                            <strong>{item.name}</strong>
                            <span className="ac-cat">{item.oem}</span>
                          </span>
                          <span className="ac-right">
                            <span className="ac-stock">
                              Ост: {formatQty(item.stockQty)} {item.unit}
                            </span>
                            <strong>{formatMoney(item.salePrice)}</strong>
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {draft.products.length === 0 ? (
                  <div className="empty-box">
                    Товаров пока нет. Добавьте услугу с привязанными запчастями (например, «Т.О.») или выберите товар со склада выше.
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table className="crm-table compact-table">
                      <thead>
                        <tr>
                          <th>Наименование</th>
                          <th>OEM</th>
                          <th>Склад</th>
                          <th style={{ width: 80 }}>Кол-во</th>
                          <th>Ед.</th>
                          <th style={{ width: 95 }}>Цена, ₽</th>
                          <th style={{ width: 70 }}>Ск. %</th>
                          <th style={{ width: 100 }}>Сумма</th>
                          <th style={{ width: 40 }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {draft.products.map((line) => {
                          const wh = warehouse.find((w) => w.id === line.itemId);
                          return (
                            <tr key={line.id}>
                              <td>
                                <div className="td-bold">{line.name}</div>
                                <div className="line-meta-row">
                                  <span
                                    className={`source-badge source-${line.source}`}
                                  >
                                    {line.sourceLabel ||
                                      (line.source === 'manual' ? 'вручную' : 'из услуги')}
                                  </span>
                                  {wh && (
                                    <span className="stock-hint">
                                      На складе: {formatQty(wh.stockQty)} {wh.unit}
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="td-mono td-oem">{line.oem || '—'}</td>
                              <td className="td-muted">{line.warehouse}</td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  className="cell-input"
                                  min={0}
                                  value={line.qty}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      products: draft.products.map((p) =>
                                        p.id === line.id
                                          ? {
                                              ...p,
                                              qty: roundQty(
                                                clampNonNegative(Number(e.target.value))
                                              ),
                                            }
                                          : p
                                      ),
                                    })
                                  }
                                />
                              </td>
                              <td>{line.unit}</td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  className="cell-input"
                                  min={0}
                                  value={line.price}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      products: draft.products.map((p) =>
                                        p.id === line.id
                                          ? {
                                              ...p,
                                              price: clampNonNegative(Number(e.target.value)),
                                            }
                                          : p
                                      ),
                                    })
                                  }
                                />
                              </td>
                              <td>
                                <input
                                  type="number"
                                  step="any"
                                  className="cell-input"
                                  min={0}
                                  max={100}
                                  value={line.discountPct}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      products: draft.products.map((p) =>
                                        p.id === line.id
                                          ? {
                                              ...p,
                                              discountPct: clampPct(Number(e.target.value)),
                                            }
                                          : p
                                      ),
                                    })
                                  }
                                />
                              </td>
                              <td className="td-num">
                                {formatMoney(calcLineTotal(line.qty, line.price, line.discountPct))}
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="icon-danger-btn"
                                  title="Удалить товар"
                                  onClick={() =>
                                    setDraft({
                                      ...draft,
                                      products: draft.products.filter((p) => p.id !== line.id),
                                    })
                                  }
                                >
                                  ✕
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: QUICK ACCESS */}
            {activeTab === 'quick' && (
              <div className="wo-section">
                <h4 className="quick-heading">Быстрые услуги</h4>
                <div className="quick-grid">
                  {quickServices.map((svc) => (
                    <button
                      key={svc.id}
                      type="button"
                      className="quick-tile"
                      onClick={() => handleAddService(svc)}
                    >
                      <span className="qt-title">{svc.name}</span>
                      <span className="qt-meta">
                        {formatMoney(svc.price)}
                        {svc.linkedProducts.length + svc.consumables.length > 0 &&
                          ` · +${svc.linkedProducts.length + svc.consumables.length} поз.`}
                      </span>
                    </button>
                  ))}
                </div>

                <h4 className="quick-heading" style={{ marginTop: 18 }}>
                  Быстрые товары и расходники
                </h4>
                <div className="quick-grid">
                  {quickProducts.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="quick-tile quick-tile-item"
                      onClick={() => handleAddProductManual(item)}
                    >
                      <span className="qt-title">{item.name}</span>
                      <span className="qt-meta">
                        {formatMoney(item.salePrice)} · Ост: {formatQty(item.stockQty)} {item.unit}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* TAB: RECOMMENDATIONS */}
            {activeTab === 'recommendations' && (
              <div className="wo-section">
                <div className="inline-add-row">
                  <input
                    type="text"
                    className="wo-search-input"
                    placeholder="Например: заменить передние колодки через 10 000 км..."
                    value={newRecText}
                    onChange={(e) => setNewRecText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddRecommendation();
                      }
                    }}
                  />
                  <label className="checkbox-inline">
                    <input
                      type="checkbox"
                      checked={newRecRemind}
                      onChange={(e) => setNewRecRemind(e.target.checked)}
                    />
                    <span>Напомнить клиенту</span>
                  </label>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={handleAddRecommendation}
                  >
                    + Добавить
                  </button>
                </div>

                {draft.recommendations.length === 0 ? (
                  <div className="empty-box">Рекомендаций по следующим работам пока нет.</div>
                ) : (
                  <div className="checklist">
                    {draft.recommendations.map((rec) => (
                      <div key={rec.id} className="checklist-item">
                        <label className="checklist-main">
                          <input
                            type="checkbox"
                            checked={rec.done}
                            onChange={() =>
                              setDraft({
                                ...draft,
                                recommendations: draft.recommendations.map((r) =>
                                  r.id === rec.id ? { ...r, done: !r.done } : r
                                ),
                              })
                            }
                          />
                          <span className={rec.done ? 'line-through' : ''}>{rec.text}</span>
                        </label>
                        <div className="checklist-actions">
                          {rec.remindClient && (
                            <span className="pill-remind">Напомнить клиенту</span>
                          )}
                          <button
                            type="button"
                            className="icon-danger-btn"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                recommendations: draft.recommendations.filter(
                                  (r) => r.id !== rec.id
                                ),
                              })
                            }
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* TAB: TASKS */}
            {activeTab === 'tasks' && (
              <div className="wo-section">
                <div className="inline-add-row">
                  <input
                    type="text"
                    className="wo-search-input"
                    placeholder="Например: согласовать стоимость ремонта с клиентом..."
                    value={newTaskTitle}
                    onChange={(e) => setNewTaskTitle(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTask();
                      }
                    }}
                  />
                  <select
                    className="post-select"
                    value={newTaskAssigneeId}
                    onChange={(e) => setNewTaskAssigneeId(e.target.value)}
                  >
                    {staff.map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn-primary btn-sm"
                    onClick={handleAddTask}
                  >
                    + Задача
                  </button>
                </div>

                {draft.tasks.length === 0 ? (
                  <div className="empty-box">Задач по заказ-наряду пока нет.</div>
                ) : (
                  <div className="checklist">
                    {draft.tasks.map((tsk) => (
                      <div key={tsk.id} className="checklist-item">
                        <label className="checklist-main">
                          <input
                            type="checkbox"
                            checked={tsk.done}
                            onChange={() =>
                              setDraft({
                                ...draft,
                                tasks: draft.tasks.map((t) =>
                                  t.id === tsk.id ? { ...t, done: !t.done } : t
                                ),
                              })
                            }
                          />
                          <span className={tsk.done ? 'line-through' : ''}>{tsk.title}</span>
                        </label>
                        <div className="checklist-actions">
                          <span className="pill-assignee">{tsk.assigneeName}</span>
                          <button
                            type="button"
                            className="icon-danger-btn"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                tasks: draft.tasks.filter((t) => t.id !== tsk.id),
                              })
                            }
                          >
                            ✕
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="wo-footer">
            <div>
              {onDelete && draft.id && (
                !confirmDelete ? (
                  <button
                    type="button"
                    className="btn-danger-outline"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Удалить наряд
                  </button>
                ) : (
                  <div className="confirm-inline">
                    <span>Удалить и вернуть товары на склад?</span>
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => onDelete(draft.id)}
                    >
                      Да, удалить
                    </button>
                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Отмена
                    </button>
                  </div>
                )
              )}
            </div>
            <div className="wo-footer-right">
              <button type="button" className="btn-outline" onClick={onClose}>
                Закрыть
              </button>
              <button type="submit" className="btn-coral">
                Сохранить заказ-наряд
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
