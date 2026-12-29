import React, { useEffect, useMemo, useRef, useState } from 'react';
import { REQUIRED_FIELD_LABELS } from '../logic/settings';
import { getTargetDeductionMap, checkNegativeStock } from '../logic/inventory';
import { useConfirm } from './ConfirmDialog';
import { useUnsavedChanges, FieldErrors } from './useUnsavedChanges';
import { useDraftRemoval } from './useDraftRemoval';
import {
  ClientRecord,
  CrmSettings,
  DiscountType,
  ServiceItem,
  StaffMember,
  StatusId,
  WarehouseItem,
  WorkOrder,
  WorkOrderProductLine,
  RecommendationStatus,
  WorkOrderRecommendation,
  WorkOrderServiceLine,
  WorkOrderTask,
  formatMoneyExact,
  formatRuDateTime,
  makeId,
} from '../types';
import { calcLineTotal, calcWorkOrderTotals, roundMoney } from '../logic/math';
import { addServiceWithLinks } from '../logic/linking';
import {
  calcAutoRecommendations,
  getDiscountCardRates,
  resolveContractorPriceType,
  resolveItemPriceByType,
  resolveServicePrice,
  validateDocumentRequiredFields,
} from '../logic/settings';
import { PRINT_FORMS, PrintFormType, PrintPreviewModal } from './PrintPreviewModal';
import { RuDateTimeInput } from './RuDateFields';
import { clampEndToStart, splitDateTime, syncEndAfterStartChange } from '../logic/dateTimeInput';

type ModalTab = 'client' | 'services' | 'products' | 'recommendations' | 'tasks';

interface WorkOrderModalProps {
  open: boolean;
  initialOrder: WorkOrder | null;
  warehouse: WarehouseItem[];
  services: ServiceItem[];
  clients: ClientRecord[];
  staff: StaffMember[];
  allWorkOrders?: WorkOrder[];
  settings: CrmSettings;
  onClose: () => void;
  onSave: (order: WorkOrder) => void | boolean;
  onDelete?: (orderId: string) => void;
  onQuickCreateClient?: (client: ClientRecord) => void;
  onConfigureStatuses?: () => void;
}

export const WorkOrderModal: React.FC<WorkOrderModalProps> = ({
  open,
  initialOrder,
  warehouse,
  services,
  clients,
  staff,
  allWorkOrders = [],
  settings,
  onClose,
  onSave,
  onDelete,
  onQuickCreateClient,
  onConfigureStatuses,
}) => {
  const [draft, setDraft] = useState<WorkOrder | null>(null);
  const [activeTab, setActiveTab] = useState<ModalTab>('client');
  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Header popovers
  const [printMenuOpen, setPrintMenuOpen] = useState(false);
  const [printForm, setPrintForm] = useState<PrintFormType | null>(null);
  const [respMenuOpen, setRespMenuOpen] = useState(false);
  const [infoNotice, setInfoNotice] = useState<string | null>(null);

  // Discount & payment panels
  const [showSvcDiscount, setShowSvcDiscount] = useState(false);
  const [showProdDiscount, setShowProdDiscount] = useState(false);

  // Client tab expandables & picker
  const [showAppealReason, setShowAppealReason] = useState(false);
  const [showRecText, setShowRecText] = useState(false);
  const [clientDropdownOpen, setClientDropdownOpen] = useState(false);

  // Services / Products search
  const [svcSearch, setSvcSearch] = useState('');
  const [bulkExecutorId, setBulkExecutorId] = useState('');
  const [prodSearch, setProdSearch] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const printRef = useRef<HTMLDivElement>(null);
  const respRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open && initialOrder) {
      const cloned: WorkOrder = {
        ...initialOrder,
        responsibleIds: [...(initialOrder.responsibleIds ?? [])],
        payments: [...(initialOrder.payments ?? [])],
        services: initialOrder.services.map((s) => ({ ...s })),
        products: initialOrder.products.map((p) => ({ ...p })),
        recommendations: initialOrder.recommendations.map((r) => ({ ...r })),
        tasks: initialOrder.tasks.map((t) => ({ ...t })),
        deductedItems: { ...(initialOrder.deductedItems ?? {}) },
      };
      setDraft(cloned);
      setActiveTab('client');
      setValidationErrors([]);
      setPrintMenuOpen(false);
      setRespMenuOpen(false);
      setShowSvcDiscount((cloned.serviceDiscountValue ?? cloned.serviceDiscountPct) > 0);
      setShowProdDiscount((cloned.productDiscountValue ?? cloned.productDiscountPct) > 0);
      setShowAppealReason(Boolean(cloned.appealReason?.trim()));
      setShowRecText(Boolean(cloned.recommendationsText?.trim()));
      setSvcSearch('');
      setProdSearch('');
      setConfirmDelete(false);
      setInfoNotice(null);
    }
  }, [open, initialOrder]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      const target = e.target as Node;
      if (printRef.current && !printRef.current.contains(target)) setPrintMenuOpen(false);
      if (respRef.current && !respRef.current.contains(target)) setRespMenuOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const totals = useMemo(() => (draft ? calcWorkOrderTotals(draft) : null), [draft]);

  const matchingClients = useMemo(() => {
    if (!draft) return [];
    const q = draft.clientName.trim().toLowerCase();
    if (!q) return clients.slice(0, 6);
    return clients
      .filter((c) => {
        const vehs = c.vehicles.map((v) => `${v.model} ${v.plate}`).join(' ');
        return `${c.name} ${c.phone} ${vehs}`.toLowerCase().includes(q);
      })
      .slice(0, 8);
  }, [clients, draft?.clientName]);

  const filteredServicesCatalog = useMemo(() => {
    const q = svcSearch.trim().toLowerCase();
    if (!q) return [];
    return services
      .filter((s) => `${s.name} ${s.category}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [services, svcSearch]);

  const filteredWarehouseCatalog = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    if (!q) return [];
    return warehouse
      .filter((w) => `${w.name} ${w.oem} ${w.category}`.toLowerCase().includes(q))
      .slice(0, 8);
  }, [warehouse, prodSearch]);

    const removeWorkOrderItem = useDraftRemoval(draft, setDraft);

    const { confirm: confirmPosting } = useConfirm();
  const workOrderErrors: FieldErrors = {};
  if (draft) {
    const errs = validateDocumentRequiredFields('workOrder', draft as unknown as Record<string, unknown>, draft.status, settings);
    errs.forEach((err, i) => {
      const field = Object.keys(REQUIRED_FIELD_LABELS).find((k) => err.includes('«' + REQUIRED_FIELD_LABELS[k] + '»'));
      workOrderErrors[field ?? (err.includes('Пробег') ? 'mileage' : 'other' + i)] = err;
    });
    if (!draft.number.trim()) workOrderErrors.number = 'Укажите номер заказ-наряда.';
    const previous = allWorkOrders.find((w) => w.id === draft.id);
    const prevDed = previous?.deductedItems ?? {};
    const target = getTargetDeductionMap(draft, settings.statuses);
    const demand: Record<string, number> = {};
    for (const [id, qty] of Object.entries(target)) {
      const d = qty - (prevDed[id] ?? 0);
      if (d > 0) demand[id] = d;
    }
    const stock = checkNegativeStock(warehouse, demand, Boolean(settings.allowNegativeStock));
    if (!stock.ok) workOrderErrors.stock = stock.errors[0];
  }
  const guard = useUnsavedChanges({
    id: 'work-order',
    open: open && Boolean(initialOrder),
    session: initialOrder?.id,
    name: 'Заказ-наряд №' + (initialOrder?.number ?? ''),
    value: draft,
    errors: workOrderErrors,
    save: async () => {
      if (!draft) return false;
      const previous = allWorkOrders.find((w) => w.id === draft.id);
      const prevDed = previous?.deductedItems ?? {};
      const target = getTargetDeductionMap(draft, settings.statuses);
      const deductions = Object.entries(target).filter(([id, qty]) => qty > (prevDed[id] ?? 0));
      if (deductions.length > 0) {
        const status = settings.statuses.find((s) => s.id === draft.status);
        const list = deductions.map(([id, qty]) => {
          const item = warehouse.find((w) => w.id === id);
          return (item?.name ?? id) + ' — ' + (qty - (prevDed[id] ?? 0)) + ' ' + (item?.unit ?? 'шт');
        });
        const ok = await confirmPosting({
          kind: 'action',
          title: 'Списать товары по заказ-наряду №' + draft.number + '?',
          description: 'Заказ-наряд будет сохранён в статусе «' + (status?.label ?? draft.status) + '». Со склада по партиям FIFO спишутся: ' + list.join('; ') + '.',
          confirmLabel: 'Сохранить и списать',
        });
        if (!ok) return false;
      }
      return handleSave() !== false;
    },
    close: onClose,
    onInvalid: () => setActiveTab(workOrderErrors.stock && Object.keys(workOrderErrors).length === 1 ? 'products' : 'client'),
  });

  if (!open || !draft || !totals) return null;

  const updateDraft = (patch: Partial<WorkOrder>) => {
    setDraft((prev) => (prev ? { ...prev, ...patch } : prev));
    if (validationErrors.length > 0) setValidationErrors([]);
  };

  const toggleResponsible = (staffId: string) => {
    const cur = draft.responsibleIds ?? [];
    const next = cur.includes(staffId) ? cur.filter((id) => id !== staffId) : [...cur, staffId];
    updateDraft({ responsibleIds: next });
  };

  const selectClientAndVehicle = (c: ClientRecord, vehIdx = 0) => {
    const v = c.vehicles[vehIdx];
    updateDraft({
      clientId: c.id,
      clientName: c.name,
      clientPhone: c.phone,
      vehicleId: v?.id,
      vehicleModel: v?.model ?? draft.vehicleModel,
      vehiclePlate: v?.plate ?? draft.vehiclePlate,
      vehicleVin: v?.vin ?? draft.vehicleVin,
      vehicleYear: v?.year ?? draft.vehicleYear,
      vehicleBody: v?.body ?? draft.vehicleBody,
      mileage: v?.mileage ?? draft.mileage,
      priceTypeId: resolveContractorPriceType(c, 'sale', settings),
      ...(() => {
        if (!c.discountCardId) return {};
        const dc = getDiscountCardRates(c.discountCardId, settings);
        if (!dc.card) return {};
        setShowSvcDiscount(dc.servicePct > 0);
        setShowProdDiscount(dc.productPct > 0);
        return {
          discountCard: dc.card.name,
          serviceDiscountType: 'pct' as const,
          serviceDiscountValue: dc.servicePct,
          serviceDiscountPct: dc.servicePct,
          productDiscountType: 'pct' as const,
          productDiscountValue: dc.productPct,
          productDiscountPct: dc.productPct,
        };
      })(),
    });
    setClientDropdownOpen(false);
  };

  const handleDiscountCardChange = (cardName: string) => {
    const { card, servicePct, productPct } = getDiscountCardRates(cardName, settings);
    if (card) {
      updateDraft({
        discountCard: card.name,
        serviceDiscountType: 'pct',
        serviceDiscountValue: servicePct,
        serviceDiscountPct: servicePct,
        productDiscountType: 'pct',
        productDiscountValue: productPct,
        productDiscountPct: productPct,
      });
      setShowSvcDiscount(true);
      setShowProdDiscount(true);
    } else {
      updateDraft({ discountCard: cardName });
    }
  };

  /* --- Services handlers --- */
  const handleAddCatalogService = (svc: ServiceItem) => {
    const post = settings.posts.find((p) => p.id === draft.postId);
    const defaultExec =
      staff.find((st) => st.name === post?.master) ?? staff[0];
    const resolvedPrice = resolveServicePrice(svc, draft.complexity, settings);
    const svcWithPrice = { ...svc, price: resolvedPrice };
    const res = addServiceWithLinks(
      draft,
      svcWithPrice,
      services,
      warehouse,
      defaultExec ?? { id: '', name: '', role: '', phone: '', defaultSalaryPercent: 35 }
    );
    updateDraft({
      services: res.order.services.map((s) =>
        s.serviceId === svc.id ? { ...s, normHours: svc.normHours } : s
      ),
      products: res.order.products.map((p) => ({ ...p, stockGroup: p.stockGroup ?? 'warehouse' })),
    });
    setSvcSearch('');
  };

  const handleAddQuickService = () => {
    const defaultExec = staff[0];
    const line: WorkOrderServiceLine = {
      id: makeId('wos'),
      name: 'Новая услуга',
      executorId: defaultExec?.id ?? '',
      executorName: defaultExec?.name ?? '',
      qty: 1,
      price: 1500,
      discountPct: 0,
      salaryType: 'percent',
      salaryValue: defaultExec?.defaultSalaryPercent ?? 35,
    };
    updateDraft({ services: [...draft.services, line] });
  };

  const updateServiceLine = (id: string, patch: Partial<WorkOrderServiceLine>) => {
    updateDraft({
      services: draft.services.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const removeServiceLine = (id: string) => {
    updateDraft({ services: draft.services.filter((s) => s.id !== id) });
  };

  /* --- Products handlers --- */
  const handleAddWarehouseProduct = (w: WarehouseItem) => {
    const line: WorkOrderProductLine = {
      id: makeId('wop'),
      itemId: w.id,
      name: w.name,
      oem: w.oem,
      warehouse: w.warehouse,
      unit: w.unit,
      qty: 1,
      price: resolveItemPriceByType(w, draft.priceTypeId, settings),
      priceTypeId: draft.priceTypeId,
      purchasePrice: w.purchasePrice,
      discountPct: 0,
      source: 'manual',
      stockGroup: 'warehouse',
    };
    updateDraft({ products: [...draft.products, line] });
    setProdSearch('');
  };

  const handleAddQuickProduct = (group: 'warehouse' | 'order' | 'client') => {
    const line: WorkOrderProductLine = {
      id: makeId('wop'),
      itemId: makeId(group === 'warehouse' ? 'custom' : group),
      name:
        group === 'client'
          ? 'Запчасть клиента'
          : group === 'order'
            ? 'Запчасть под заказ'
            : 'Быстрый товар',
      oem: '',
      warehouse:
        group === 'client'
          ? 'Товар клиента'
          : group === 'order'
            ? 'Под заказ'
            : 'Основной склад',
      unit: 'шт',
      qty: 1,
      price: group === 'client' ? 0 : 1000,
      purchasePrice: group === 'client' ? 0 : 650,
      discountPct: 0,
      source: 'manual',
      stockGroup: group,
    };
    updateDraft({ products: [...draft.products, line] });
  };

  const updateProductLine = (id: string, patch: Partial<WorkOrderProductLine>) => {
    updateDraft({
      products: draft.products.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    });
  };

  const removeProductLine = (id: string) => {
    updateDraft({ products: draft.products.filter((p) => p.id !== id) });
  };

  /* --- Recommendations handlers --- */
  const handleAddRecommendation = (recType: 'product' | 'service') => {
    const rec: WorkOrderRecommendation = {
      id: makeId('rec'),
      text: recType === 'product' ? 'Рекомендованная запчасть' : 'Рекомендованная работа',
      remindClient: true,
      done: false,
      side: '',
      recType,
      urgency: 'Средняя',
      price: 0,
    };
    updateDraft({ recommendations: [...draft.recommendations, rec] });
  };

  const updateRecommendation = (id: string, patch: Partial<WorkOrderRecommendation>) => {
    updateDraft({
      recommendations: draft.recommendations.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    });
  };

  /* --- Tasks handlers --- */
  const handleAddTask = () => {
    const defaultExec = staff[0];
    const task: WorkOrderTask = {
      id: makeId('tsk'),
      createdAt: new Date().toISOString().slice(0, 16),
      title: 'Новая задача по заказ-наряду',
      assigneeId: defaultExec?.id ?? '',
      assigneeName: defaultExec?.name ?? '',
      status: 'Новая',
      qty: 1,
      price: 0,
      done: false,
    };
    updateDraft({ tasks: [...draft.tasks, task] });
  };

  const updateTask = (id: string, patch: Partial<WorkOrderTask>) => {
    updateDraft({
      tasks: draft.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    });
  };

  /* --- Save handler --- */
  const handleSave = () => {
    const errs = validateDocumentRequiredFields('workOrder', draft as unknown as Record<string, unknown>, draft.status, settings);
    if (errs.length > 0) {
      setValidationErrors(errs);
      setActiveTab('client');
      return;
    }
    if (onQuickCreateClient && draft.clientName.trim() && !draft.clientId) {
      const exists = clients.some(
        (c) => c.name.toLowerCase() === draft.clientName.trim().toLowerCase()
      );
      if (!exists) {
        const newClient: ClientRecord = {
          id: makeId('cl'),
          name: draft.clientName.trim(),
          phone: draft.clientPhone.trim() || '+7 (900) 000-00-00',
          vehicles: draft.vehicleModel.trim()
            ? [
                {
                  id: makeId('veh'),
                  model: draft.vehicleModel.trim(),
                  plate: draft.vehiclePlate.trim().toUpperCase(),
                  vin: draft.vehicleVin.trim(),
                  mileage: draft.mileage || 0,
                  year: draft.vehicleYear,
                  body: draft.vehicleBody,
                },
              ]
            : [],
        };
        onQuickCreateClient(newClient);
        return onSave({ ...draft, clientId: newClient.id }) !== false;
      }
    }
    return onSave(draft) !== false;
  };

  const warehouseProducts = draft.products.filter(
    (p) => p.stockGroup !== 'order' && p.stockGroup !== 'client'
  );
  const orderProducts = draft.products.filter(
    (p) => p.stockGroup === 'order' || p.stockGroup === 'client'
  );

  const svcDiscType: DiscountType = draft.serviceDiscountType ?? 'pct';
  const svcDiscVal = draft.serviceDiscountValue ?? draft.serviceDiscountPct ?? 0;
  const prodDiscType: DiscountType = draft.productDiscountType ?? 'pct';
  const prodDiscVal = draft.productDiscountValue ?? draft.productDiscountPct ?? 0;
  const respCount = (draft.responsibleIds ?? []).length;

  return (
    <>
      <div className="modal-backdrop" {...guard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) guard.close(); }}>
        <div className="wo-splus-modal" onClick={(e) => e.stopPropagation()}>
          {/* HEADER */}
          <div className="wo-splus-header">
            <div className="wo-splus-header-left">
              <h2 className="wo-splus-title">
                Заказ-наряд №{' '}
                <input data-field="number"
                  type="text"
                  className="wo-number-inline-input"
                  value={draft.number}
                  onChange={(e) => updateDraft({ number: e.target.value })}
                  aria-label="Номер заказ-наряда"
                />
              </h2>

              {/* Print 11 forms dropdown */}
              <div className="orders-dropdown-wrap" ref={printRef}>
                <button
                  type="button"
                  className="wo-header-chip-btn"
                  onClick={() => setPrintMenuOpen((v) => !v)}
                  title="Печатные формы (13)"
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <polyline points="6 9 6 2 18 2 18 9" />
                    <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                    <rect x="6" y="14" width="12" height="8" />
                  </svg>
                  <span>Печать</span>
                  <span className="caret">▾</span>
                </button>
                {printMenuOpen && (
                  <div className="orders-dropdown-menu print-dropdown-menu">
                    {PRINT_FORMS.map((form) => (
                      <button
                        key={form}
                        type="button"
                        className="orders-dropdown-item"
                        onClick={() => {
                          setPrintMenuOpen(false);
                          setPrintForm(form);
                        }}
                      >
                        {form}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="wo-splus-header-right">
              {/* Per-entry calendar color picker (Splus) */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} title="Цвет записи в календаре">
                <input
                  type="color"
                  aria-label="Цвет записи в календаре"
                  value={draft.color || '#2563eb'}
                  onChange={(e) => updateDraft({ color: e.target.value })}
                  style={{ width: 26, height: 26, padding: 0, border: '1px solid var(--border)', borderRadius: 6, cursor: 'pointer', background: 'transparent' }}
                />
                {draft.color && (
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    style={{ fontSize: 11, padding: '2px 5px' }}
                    onClick={() => updateDraft({ color: undefined })}
                  >
                    Сброс
                  </button>
                )}
              </div>
              {/* Responsible multi-select */}
              <div className="orders-dropdown-wrap" ref={respRef}>
                <button
                  type="button"
                  data-field="responsible"
                  className="wo-resp-btn"
                  onClick={() => setRespMenuOpen((v) => !v)}
                >
                  <span>Ответственных: {respCount}</span>
                  <span className="caret">▾</span>
                </button>
                {respMenuOpen && (
                  <div className="orders-dropdown-menu resp-dropdown-menu">
                    <div className="columns-dropdown-title">Ответственные сотрудники</div>
                    {staff.map((st) => (
                      <label key={st.id} className="columns-check-item">
                        <input
                          type="checkbox"
                          checked={(draft.responsibleIds ?? []).includes(st.id)}
                          onChange={() => toggleResponsible(st.id)}
                        />
                        <span>
                          {st.name} <small className="td-muted">({st.role})</small>
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="modal-close"
                onClick={guard.close}
                aria-label="Закрыть заказ-наряд"
              >
                ✕
              </button>
            </div>
          </div>

          {/* BODY */}
          <div className="wo-splus-body">
            {validationErrors.length > 0 && (
              <div className="wo-validation-banner">
                Заполните обязательные поля: <strong>{validationErrors.join(', ')}</strong>
              </div>
            )}

            {/* Top 5-field strip */}
            <div className="wo-top-fields-grid">
              <label className="wo-field-box">
                <span>Статус</span>
                <select
                  value={draft.status}
                  onChange={(e) => {
                    if (e.target.value === '__configure_statuses__') {
                      onConfigureStatuses?.();
                      return;
                    }
                    updateDraft({ status: e.target.value as StatusId });
                  }}
                >
                  {settings.statuses.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                  <option value="__configure_statuses__">Настроить статусы…</option>
                </select>
              </label>

              <label className="wo-field-box">
                <span>Начнется с</span>
                <RuDateTimeInput

                  value={draft.startDateTime}
                  aria-label="Начнётся с"
                  onChange={(e) => {
                    const startDateTime = e.target.value;
                    const autoFill = settings.calendarSettings?.autoFillEndDate !== false;
                    updateDraft({
                      startDateTime,
                      endDateTime: syncEndAfterStartChange(startDateTime, draft.endDateTime, 60, autoFill),
                    });
                  }}
                />
              </label>

              <label className="wo-field-box">
                <span>Завершится</span>
                <RuDateTimeInput

                  value={draft.endDateTime}
                  aria-label="Завершится"
                  fallbackDate={splitDateTime(draft.startDateTime).date || undefined}
                  onChange={(e) => updateDraft({ endDateTime: clampEndToStart(draft.startDateTime, e.target.value) })}
                />
              </label>

              <label className="wo-field-box">
                <span>Сложность</span>
                <select
                  value={draft.complexity}
                  onChange={(e) => updateDraft({ complexity: e.target.value })}
                >
                  <option value="">не выбрано</option>
                  {settings.complexities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="wo-field-box">
                <span>Пост</span>
                <select data-field="postId"
                  value={draft.postId}
                  onChange={(e) => updateDraft({ postId: Number(e.target.value) })}
                >
                  {settings.posts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {/* Financial strip */}
            <div className="wo-finance-strip">
              <div className="wo-finance-left">
                <div className="wo-discount-links">
                  {!showSvcDiscount ? (
                    <button
                      type="button"
                      className="wo-link-btn"
                      onClick={() => setShowSvcDiscount(true)}
                    >
                      + Скидку на услугу
                    </button>
                  ) : (
                    <div className="wo-discount-inline">
                      <span>Скидка усл.:</span>
                      <input
                        type="number"
                        min={0}
                        value={svcDiscVal}
                        onChange={(e) => {
                          const v = Math.max(0, Number(e.target.value) || 0);
                          updateDraft({
                            serviceDiscountValue: v,
                            serviceDiscountPct: svcDiscType === 'pct' ? Math.min(100, v) : 0,
                          });
                        }}
                      />
                      <select
                        value={svcDiscType}
                        onChange={(e) => {
                          const t = e.target.value as DiscountType;
                          updateDraft({
                            serviceDiscountType: t,
                            serviceDiscountPct: t === 'pct' ? Math.min(100, svcDiscVal) : 0,
                          });
                        }}
                      >
                        <option value="pct">%</option>
                        <option value="rub">₽</option>
                      </select>
                    </div>
                  )}

                  {!showProdDiscount ? (
                    <button
                      type="button"
                      className="wo-link-btn"
                      onClick={() => setShowProdDiscount(true)}
                    >
                      + Скидку на товар
                    </button>
                  ) : (
                    <div className="wo-discount-inline">
                      <span>Скидка тов.:</span>
                      <input
                        type="number"
                        min={0}
                        value={prodDiscVal}
                        onChange={(e) => {
                          const v = Math.max(0, Number(e.target.value) || 0);
                          updateDraft({
                            productDiscountValue: v,
                            productDiscountPct: prodDiscType === 'pct' ? Math.min(100, v) : 0,
                          });
                        }}
                      />
                      <select
                        value={prodDiscType}
                        onChange={(e) => {
                          const t = e.target.value as DiscountType;
                          updateDraft({
                            productDiscountType: t,
                            productDiscountPct: t === 'pct' ? Math.min(100, prodDiscVal) : 0,
                          });
                        }}
                      >
                        <option value="pct">%</option>
                        <option value="rub">₽</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              <div className="wo-finance-right">
                <div className="wo-totals-text">
                  <div className="wo-sum-main">
                    Сумма заказа: <strong>{formatMoneyExact(totals.grandTotal)}</strong>
                  </div>
                </div>
              </div>
            </div>

            {/* Tabs bar + right icons */}
            <div className="wo-tabs-bar">
              <div className="wo-tabs-list" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'client'}
                  className={`wo-tab-btn ${activeTab === 'client' ? 'active' : ''}`}
                  onClick={() => setActiveTab('client')}
                >
                  Клиент
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'services'}
                  className={`wo-tab-btn ${activeTab === 'services' ? 'active' : ''}`}
                  onClick={() => setActiveTab('services')}
                >
                  Услуги ({draft.services.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'products'}
                  className={`wo-tab-btn ${activeTab === 'products' ? 'active' : ''}`}
                  onClick={() => setActiveTab('products')}
                >
                  Товары ({draft.products.length})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'recommendations'}
                  className={`wo-tab-btn ${activeTab === 'recommendations' ? 'active' : ''}`}
                  onClick={() => setActiveTab('recommendations')}
                >
                  Рекомендации{draft.recommendations.length > 0 ? ` (${draft.recommendations.length})` : ''}
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'tasks'}
                  className={`wo-tab-btn ${activeTab === 'tasks' ? 'active' : ''}`}
                  onClick={() => setActiveTab('tasks')}
                >
                  Задачи{draft.tasks.length > 0 ? ` (${draft.tasks.length})` : ''}
                </button>
              </div>

              <div className="wo-tabs-icons">
                <button
                  type="button"
                  className="icon-action-btn"
                  title="Фотоотчёт осмотра"
                  onClick={() =>
                    setInfoNotice('Фотоотчёт: в боевой версии сюда прикрепляются фото дефектовки с телефона мастера.')
                  }
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                    <circle cx="12" cy="13" r="4" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="icon-action-btn"
                  title="Отправить заказ-наряд на Email"
                  onClick={() =>
                    setInfoNotice('Отправка на Email: в боевой версии отправляет PDF заказ-наряда клиенту в один клик.')
                  }
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                    <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
                    <polyline points="22,6 12,13 2,6" />
                  </svg>
                </button>
              </div>
            </div>

            {infoNotice && (
              <div className="wo-info-notice">
                <span>{infoNotice}</span>
                <button type="button" onClick={() => setInfoNotice(null)}>
                  ✕
                </button>
              </div>
            )}

            {/* TAB 1: КЛИЕНТ */}
            {activeTab === 'client' && (
              <div className="wo-tab-content">
                <div className="wo-client-grid-4">
                  <div className="wo-field-box wo-autocomplete-wrap">
                    <span>ФИО / Контрагент</span>
                    <input data-field="clientName"
                      type="text"
                      placeholder="Начните вводить имя или выберите..."
                      value={draft.clientName}
                      onFocus={() => setClientDropdownOpen(true)}
                      onChange={(e) => {
                        updateDraft({ clientName: e.target.value, clientId: undefined });
                        setClientDropdownOpen(true);
                      }}
                    />
                    {clientDropdownOpen && matchingClients.length > 0 && (
                      <div className="wo-autocomplete-list">
                        {matchingClients.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            className="wo-autocomplete-item"
                            onClick={() => selectClientAndVehicle(c, 0)}
                          >
                            <strong>{c.name}</strong>
                            <span>
                              {c.phone}
                              {c.vehicles[0] ? ` · ${c.vehicles[0].model} (${c.vehicles[0].plate})` : ''}
                            </span>
                          </button>
                        ))}
                        <button
                          type="button"
                          className="wo-autocomplete-close"
                          onClick={() => setClientDropdownOpen(false)}
                        >
                          Скрыть список
                        </button>
                      </div>
                    )}
                  </div>

                  <label className="wo-field-box">
                    <span>Телефон</span>
                    <input data-field="clientPhone"
                      type="tel"
                      placeholder="+7 (900) 000-00-00"
                      value={draft.clientPhone}
                      onChange={(e) => updateDraft({ clientPhone: e.target.value })}
                    />
                  </label>

                  <label className="wo-field-box">
                    <span>Дисконтная карта</span>
                    <select
                      value={draft.discountCard ?? ''}
                      onChange={(e) => handleDiscountCardChange(e.target.value)}
                    >
                      <option value="">Карта не выбрана</option>
                      {settings.discountCards.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} ({c.discountPct}%)
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="wo-field-box">
                    <span>Реклама</span>
                    <select
                      value={draft.adSource ?? ''}
                      onChange={(e) => updateDraft({ adSource: e.target.value })}
                    >
                      <option value="">не выбрано</option>
                      {settings.adSources.map((ad) => (
                        <option key={ad} value={ad}>
                          {ad}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="wo-vehicle-grid-6">
                  <label className="wo-field-box wo-span-2">
                    <span>Марка и модель</span>
                    <input data-field="vehicleModel"
                      type="text"
                      list="vehicle-models"
                      placeholder="ГАЗель Next / Валдай 33106"
                      value={draft.vehicleModel}
                      onChange={(e) => updateDraft({ vehicleModel: e.target.value })}
                    />
                    <datalist id="vehicle-models">
                      {(settings.vehicleModels ?? []).map((model) => (
                        <option key={model} value={model} />
                      ))}
                    </datalist>
                  </label>

                  <label className="wo-field-box">
                    <span>Год</span>
                    <input
                      type="text"
                      placeholder="2022"
                      value={draft.vehicleYear ?? ''}
                      onChange={(e) => updateDraft({ vehicleYear: e.target.value })}
                    />
                  </label>

                  <label className="wo-field-box">
                    <span>Гос. номер</span>
                    <input data-field="vehiclePlate"
                      type="text"
                      placeholder="А341КМ52"
                      value={draft.vehiclePlate}
                      onChange={(e) => updateDraft({ vehiclePlate: e.target.value.toUpperCase() })}
                    />
                  </label>

                  <label className="wo-field-box">
                    <span>Пробег</span>
                    <input data-field="mileage"
                      type="number"
                      min={0}
                      placeholder="120000"
                      value={draft.mileage || ''}
                      onChange={(e) => updateDraft({ mileage: Math.max(0, Number(e.target.value) || 0) })}
                    />
                  </label>

                  <label className="wo-field-box">
                    <span>VIN</span>
                    <input
                      type="text"
                      placeholder="X96DEMO..."
                      value={draft.vehicleVin}
                      onChange={(e) => updateDraft({ vehicleVin: e.target.value.toUpperCase() })}
                    />
                  </label>

                  <label className="wo-field-box">
                    <span>Кузов</span>
                    <input
                      type="text"
                      placeholder="Фургон / Борт"
                      value={draft.vehicleBody ?? ''}
                      onChange={(e) => updateDraft({ vehicleBody: e.target.value })}
                    />
                  </label>
                </div>

                <label className="wo-field-box" style={{ marginTop: 12 }}>
                  <span>Комментарий</span>
                  <textarea
                    rows={3}
                    placeholder="Комментарий к заказ-наряду..."
                    value={draft.comment}
                    onChange={(e) => updateDraft({ comment: e.target.value })}
                  />
                </label>

                {showAppealReason && (
                  <label className="wo-field-box" style={{ marginTop: 10 }}>
                    <span>Причина обращения</span>
                    <input data-field="appealReason"
                      type="text"
                      list="appeal-reasons"
                      placeholder="Со слов клиента..."
                      value={draft.appealReason ?? ''}
                      onChange={(e) => updateDraft({ appealReason: e.target.value })}
                    />
                    <datalist id="appeal-reasons">
                      {(settings.appealReasons ?? []).map((reason) => (
                        <option key={reason} value={reason} />
                      ))}
                    </datalist>
                  </label>
                )}

                {showRecText && (
                  <label className="wo-field-box" style={{ marginTop: 10 }}>
                    <span>Текстовые рекомендации</span>
                    <textarea
                      rows={2}
                      placeholder="Рекомендации по итогам осмотра..."
                      value={draft.recommendationsText ?? ''}
                      onChange={(e) => updateDraft({ recommendationsText: e.target.value })}
                    />
                  </label>
                )}

                <div className="wo-client-bottom-row">
                  <div className="wo-extra-links">
                    <button
                      type="button"
                      className="wo-link-btn"
                      onClick={() => setShowAppealReason((v) => !v)}
                    >
                      {showAppealReason ? '− Скрыть причину' : '+ Причина'}
                    </button>
                    <button
                      type="button"
                      className="wo-link-btn"
                      onClick={() => setShowRecText((v) => !v)}
                    >
                      {showRecText ? '− Скрыть рекомендации' : '+ Рекомендации'}
                    </button>
                  </div>

                  <div className="wo-toggles-row">
                    <label className="wo-switch-label">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.remindVisit)}
                        onChange={(e) => updateDraft({ remindVisit: e.target.checked })}
                      />
                      <span>Напомнить о визите</span>
                    </label>
                    <label className="wo-switch-label">
                      <input
                        type="checkbox"
                        checked={Boolean(draft.askReview)}
                        onChange={(e) => updateDraft({ askReview: e.target.checked })}
                      />
                      <span>Взять отзыв</span>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: УСЛУГИ */}
            {activeTab === 'services' && (
              <div className="wo-tab-content">
                <div className="wo-tab-toolbar">
                  <div className="wo-catalog-search-wrap">
                    <input
                      type="text"
                      className="orders-filter-input"
                      placeholder="Поиск услуги из справочника (автодобавит связанные запчасти)..."
                      value={svcSearch}
                      onChange={(e) => setSvcSearch(e.target.value)}
                    />
                    {filteredServicesCatalog.length > 0 && (
                      <div className="wo-autocomplete-list">
                        {filteredServicesCatalog.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="wo-autocomplete-item"
                            onClick={() => handleAddCatalogService(s)}
                          >
                            <strong>{s.name}</strong>
                            <span>
                              {s.category} · {formatMoneyExact(s.price)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-accent"
                    onClick={handleAddQuickService}
                  >
                    + Быстрая услуга
                  </button>
                  {draft.services.length > 0 && (
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <select
                        className="orders-filter-select"
                        style={{ minWidth: 165 }}
                        value={bulkExecutorId}
                        onChange={(e) => setBulkExecutorId(e.target.value)}
                      >
                        <option value="">Исполнитель для всех...</option>
                        {staff.filter((m) => !m.deleted).map((m) => (
                          <option key={m.id} value={m.id}>{m.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn-secondary btn-sm"
                        disabled={!bulkExecutorId}
                        onClick={() => {
                          const exec = staff.find((m) => m.id === bulkExecutorId);
                          if (!exec) return;
                          updateDraft({
                            services: draft.services.map((s) => ({
                              ...s,
                              executorId: exec.id,
                              executorName: exec.name,
                            })),
                          });
                        }}
                      >
                        Применить ко всем работам
                      </button>
                    </div>
                  )}
                </div>

                <div className="wo-lines-table-wrap">
                  <table className="wo-lines-table">
                    <thead>
                      <tr>
                        <th style={{ minWidth: 220 }}>Наименование</th>
                        <th style={{ minWidth: 165 }}>Исполнитель</th>
                        <th style={{ width: 92 }}>Кол-во</th>
                        <th style={{ width: 112 }}>Цена (₽)</th>
                        <th style={{ width: 120 }} className="th-num">Сумма</th>
                        <th style={{ width: 42 }} />
                      </tr>
                    </thead>
                    <tbody>
                      {draft.services.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <input
                              type="text"
                              className="wo-cell-input"
                              value={s.name}
                              onChange={(e) => updateServiceLine(s.id, { name: e.target.value })}
                            />
                            <div style={{ marginTop: 4 }}>
                              <button
                                type="button"
                                className="btn-ghost-sm"
                                style={{ fontSize: 11, padding: '1px 6px' }}
                                onClick={() => {
                                  const cons = warehouse.find((w) => !w.deleted && w.type === 'consumable') ?? warehouse.find((w) => !w.deleted);
                                  if (!cons) return;
                                  const line: WorkOrderProductLine = {
                                    id: makeId('wop'),
                                    itemId: cons.id,
                                    name: cons.name,
                                    oem: cons.oem,
                                    warehouse: cons.warehouse,
                                    unit: cons.unit,
                                    qty: 1,
                                    price: settings.includeConsumablesInOrderTotal === false ? 0 : cons.salePrice,
                                    purchasePrice: cons.purchasePrice,
                                    discountPct: 0,
                                    source: 'consumable',
                                    sourceLabel: s.name,
                                    stockGroup: 'warehouse',
                                  };
                                  updateDraft({ products: [...draft.products, line] });
                                }}
                              >
                                + Расходник
                              </button>
                            </div>
                          </td>
                          <td>
                            <select
                              className="wo-cell-input"
                              value={s.executorId}
                              onChange={(e) => {
                                const st = staff.find((x) => x.id === e.target.value);
                                updateServiceLine(s.id, {
                                  executorId: e.target.value,
                                  executorName: st?.name ?? '',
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
                              step="0.5"
                              min="0"
                              className="wo-cell-input td-num"
                              value={s.qty}
                              onChange={(e) =>
                                updateServiceLine(s.id, { qty: Math.max(0, Number(e.target.value) || 0) })
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              className="wo-cell-input td-num"
                              value={s.price}
                              onChange={(e) =>
                                updateServiceLine(s.id, { price: Math.max(0, Number(e.target.value) || 0) })
                              }
                            />
                          </td>
                          <td className="td-num td-bold">
                            {formatMoneyExact(calcLineTotal(s.qty, s.price, s.discountPct))}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="icon-action-btn danger"
                              title="Удалить услугу"
                              data-delete-action="WorkOrderModal" onClick={() => void removeWorkOrderItem({
  title: "Удалить услугу «" + s.name + "» из заказ-наряда?",
  name: s.name,
  description: "Услуга будет удалена из заказ-наряда №" + draft.number + ", сумма и зарплата исполнителей будут пересчитаны после сохранения.",
  remove: (cur) => cur ? { ...cur, services: cur.services.filter((x) => x.id !== s.id) } : cur,
})}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                      {draft.services.length === 0 && (
                        <tr>
                          <td colSpan={6} className="empty-row">
                            Услуги ещё не добавлены — воспользуйтесь поиском или кнопкой «+ Быстрая услуга»
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="wo-tab-subtotal">
                  Итого за услуги: <strong>{formatMoneyExact(totals.servicesTotal)}</strong>
                </div>
              </div>
            )}

            {/* TAB 3: ТОВАРЫ */}
            {activeTab === 'products' && (
              <div className="wo-tab-content">
                <div className="wo-tab-toolbar">
                  <div className="wo-catalog-search-wrap">
                    <input
                      type="text"
                      className="orders-filter-input"
                      placeholder="Поиск товара со склада по названию или артикулу..."
                      value={prodSearch}
                      onChange={(e) => setProdSearch(e.target.value)}
                    />
                    {filteredWarehouseCatalog.length > 0 && (
                      <div className="wo-autocomplete-list">
                        {filteredWarehouseCatalog.map((w) => (
                          <button
                            key={w.id}
                            type="button"
                            className="wo-autocomplete-item"
                            onClick={() => handleAddWarehouseProduct(w)}
                          >
                            <strong>{w.name}</strong>
                            <span>
                              {w.oem} · Ост.: {w.stockQty} {w.unit} · {formatMoneyExact(w.salePrice)}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="wo-prod-quick-btns">
                    <button
                      type="button"
                      className="btn-accent"
                      onClick={() => handleAddQuickProduct('warehouse')}
                    >
                      + Быстрый товар
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => handleAddQuickProduct('order')}
                    >
                      + Под заказ
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={() => handleAddQuickProduct('client')}
                    >
                      + Товар клиента
                    </button>
                  </div>
                </div>

                {/* Section A: Товары со склада */}
                <div className="wo-subtable-heading">
                  Товары со склада ({warehouseProducts.length})
                </div>
                <div className="wo-lines-table-wrap">
                  <table className="wo-lines-table">
                    <thead>
                      <tr>
                        <th style={{ minWidth: 210 }}>Наименование</th>
                        <th style={{ minWidth: 115 }}>Артикул</th>
                        <th style={{ minWidth: 120 }}>Склад</th>
                        <th style={{ width: 88 }}>Кол-во</th>
                        <th style={{ width: 108 }}>Цена (₽)</th>
                        <th style={{ width: 116 }} className="th-num">Всего</th>
                        <th style={{ width: 42 }} />
                      </tr>
                    </thead>
                    <tbody>
                      {warehouseProducts.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <input
                              type="text"
                              className="wo-cell-input"
                              value={p.name}
                              onChange={(e) => updateProductLine(p.id, { name: e.target.value })}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="wo-cell-input td-mono"
                              value={p.oem}
                              onChange={(e) => updateProductLine(p.id, { oem: e.target.value })}
                            />
                          </td>
                          <td>
                            <select
                              className="wo-cell-input"
                              value={p.warehouse || 'Основной склад'}
                              onChange={(e) => updateProductLine(p.id, { warehouse: e.target.value })}
                            >
                              {Array.from(
                                new Set([
                                  ...(settings.warehouses ?? ['Основной склад', 'Склад расходников', 'Моторный участок']),
                                  p.warehouse || 'Основной склад',
                                ])
                              ).map((wh) => (
                                <option key={wh} value={wh}>{wh}</option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              className="wo-cell-input td-num"
                              value={p.qty}
                              onChange={(e) =>
                                updateProductLine(p.id, { qty: Math.max(0, Number(e.target.value) || 0) })
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              className="wo-cell-input td-num"
                              value={p.price}
                              onChange={(e) =>
                                updateProductLine(p.id, { price: Math.max(0, Number(e.target.value) || 0) })
                              }
                            />
                          </td>
                          <td className="td-num td-bold">
                            {formatMoneyExact(calcLineTotal(p.qty, p.price, p.discountPct))}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="icon-action-btn danger"
                              title="Удалить позицию"
                              data-delete-action="WorkOrderModal" onClick={() => void removeWorkOrderItem({
  title: "Удалить «" + p.name + "» из заказ-наряда?",
  name: p.name,
  description: "Позиция будет удалена из заказ-наряда №" + draft.number + ". Если товар уже списан, после сохранения он вернётся на склад.",
  remove: (cur) => cur ? { ...cur, products: cur.products.filter((x) => x.id !== p.id) } : cur,
})}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                      {warehouseProducts.length === 0 && (
                        <tr>
                          <td colSpan={7} className="empty-row">
                            Товары со склада не добавлены
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Section B: Товары под заказ и товар клиента */}
                <div className="wo-subtable-heading" style={{ marginTop: 16 }}>
                  Товары под заказ ({orderProducts.length})
                </div>
                <div className="wo-lines-table-wrap">
                  <table className="wo-lines-table">
                    <thead>
                      <tr>
                        <th style={{ minWidth: 210 }}>Наименование</th>
                        <th style={{ minWidth: 115 }}>Артикул</th>
                        <th style={{ minWidth: 120 }}>Статус / Склад</th>
                        <th style={{ width: 88 }}>Кол-во</th>
                        <th style={{ width: 108 }}>Цена (₽)</th>
                        <th style={{ width: 116 }} className="th-num">Всего</th>
                        <th style={{ width: 42 }} />
                      </tr>
                    </thead>
                    <tbody>
                      {orderProducts.map((p) => (
                        <tr key={p.id}>
                          <td>
                            <input
                              type="text"
                              className="wo-cell-input"
                              value={p.name}
                              onChange={(e) => updateProductLine(p.id, { name: e.target.value })}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="wo-cell-input td-mono"
                              value={p.oem}
                              onChange={(e) => updateProductLine(p.id, { oem: e.target.value })}
                            />
                          </td>
                          <td className="td-muted">
                            {p.stockGroup === 'client' ? 'Товар клиента' : p.warehouse || 'Под заказ'}
                          </td>
                          <td>
                            <input
                              type="number"
                              step="0.5"
                              min="0"
                              className="wo-cell-input td-num"
                              value={p.qty}
                              onChange={(e) =>
                                updateProductLine(p.id, { qty: Math.max(0, Number(e.target.value) || 0) })
                              }
                            />
                          </td>
                          <td>
                            <input
                              type="number"
                              min="0"
                              className="wo-cell-input td-num"
                              value={p.price}
                              onChange={(e) =>
                                updateProductLine(p.id, { price: Math.max(0, Number(e.target.value) || 0) })
                              }
                            />
                          </td>
                          <td className="td-num td-bold">
                            {formatMoneyExact(calcLineTotal(p.qty, p.price, p.discountPct))}
                          </td>
                          <td>
                            <button
                              type="button"
                              className="icon-action-btn danger"
                              title="Удалить позицию"
                              data-delete-action="WorkOrderModal" onClick={() => void removeWorkOrderItem({
  title: "Удалить «" + p.name + "» из заказ-наряда?",
  name: p.name,
  description: "Позиция будет удалена из заказ-наряда №" + draft.number + ". Если товар уже списан, после сохранения он вернётся на склад.",
  remove: (cur) => cur ? { ...cur, products: cur.products.filter((x) => x.id !== p.id) } : cur,
})}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                      {orderProducts.length === 0 && (
                        <tr>
                          <td colSpan={7} className="empty-row">
                            Товаров под заказ или товаров клиента нет
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="wo-tab-subtotal">
                  Итого за товары: <strong>{formatMoneyExact(totals.productsTotal)}</strong>
                </div>
              </div>
            )}

            {/* TAB 4: РЕКОМЕНДАЦИИ */}
            {activeTab === 'recommendations' && (() => {
              const autoRecs = calcAutoRecommendations(
                draft.mileage || 0,
                draft.vehiclePlate || '',
                allWorkOrders.filter((w) => w.id !== draft.id),
                settings,
                new Date().toISOString().slice(0, 10)
              );
              const convertRecToOrder = (r: WorkOrderRecommendation) => {
                if ((r.recType ?? 'service') === 'product') {
                  const foundItem = warehouse.find(
                    (w) => !w.deleted && w.name.toLowerCase().includes(r.text.toLowerCase().slice(0, 10))
                  );
                  const line: WorkOrderProductLine = {
                    id: makeId('wop'),
                    itemId: foundItem?.id ?? '',
                    name: r.text || 'Рекомендованная запчасть',
                    oem: foundItem?.oem ?? '',
                    warehouse: foundItem?.warehouse ?? 'Основной склад',
                    unit: foundItem?.unit ?? 'шт',
                    qty: r.qty ?? 1,
                    price: r.price && r.price > 0 ? r.price : (foundItem ? resolveItemPriceByType(foundItem, draft.priceTypeId, settings) : 0),
                    purchasePrice: foundItem?.purchasePrice ?? 0,
                    discountPct: 0,
                    source: 'manual',
                    stockGroup: 'warehouse',
                  };
                  updateDraft({
                    products: [...draft.products, line],
                    recommendations: draft.recommendations.map((x) =>
                      x.id === r.id ? { ...x, status: 'converted', done: true } : x
                    ),
                  });
                } else {
                  const post = settings.posts.find((p) => p.id === draft.postId);
                  const defaultExec = staff.find((st) => st.name === post?.master) ?? staff[0];
                  const line: WorkOrderServiceLine = {
                    id: makeId('wos'),
                    name: r.text || 'Рекомендованная работа',
                    executorId: defaultExec?.id ?? '',
                    executorName: defaultExec?.name ?? '',
                    qty: r.qty ?? 1,
                    price: r.price ?? 0,
                    discountPct: 0,
                    salaryType: 'percent',
                    salaryValue: defaultExec?.defaultSalaryPercent ?? 35,
                  };
                  updateDraft({
                    services: [...draft.services, line],
                    recommendations: draft.recommendations.map((x) =>
                      x.id === r.id ? { ...x, status: 'converted', done: true } : x
                    ),
                  });
                }
              };
              return (
                <div className="wo-tab-content">
                  {autoRecs.length > 0 && (
                    <div style={{ padding: '10px 12px', borderRadius: 8, background: '#fefce8', border: '1px solid #fde047', marginBottom: 12 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, color: '#854d0e', marginBottom: 6 }}>
                        Авторекомендации Splus по пробегу / времени ({autoRecs.length})
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {autoRecs.map((ar) => (
                          <div key={ar.ruleId} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12 }}>
                            <span>
                              <strong>{ar.name}</strong> — <span style={{ color: '#713f12' }}>{ar.reason}</span>
                            </span>
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() =>
                                updateDraft({
                                  recommendations: [
                                    ...draft.recommendations,
                                    {
                                      id: makeId('rec'),
                                      text: ar.name,
                                      remindClient: true,
                                      done: false,
                                      status: 'planned',
                                      recType: ar.recType,
                                      urgency: ar.urgency,
                                      price: ar.estimatedPrice,
                                    },
                                  ],
                                })
                              }
                            >
                              + В рекомендации
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="wo-tab-toolbar">
                    <div className="wo-prod-quick-btns">
                      <button
                        type="button"
                        className="btn-accent"
                        onClick={() => handleAddRecommendation('product')}
                      >
                        + Товар
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => handleAddRecommendation('service')}
                      >
                        + Услуга
                      </button>
                    </div>
                  </div>

                  <div className="wo-lines-table-wrap">
                    <table className="wo-lines-table">
                      <thead>
                        <tr>
                          <th style={{ minWidth: 200 }}>Наименование</th>
                          <th style={{ width: 95 }}>Сторона</th>
                          <th style={{ width: 95 }}>Тип</th>
                          <th style={{ width: 105 }}>Срочность</th>
                          <th style={{ width: 125 }}>Статус</th>
                          <th style={{ width: 95 }}>Цена (₽)</th>
                          <th style={{ width: 135 }}>Действие</th>
                          <th style={{ width: 38 }} />
                        </tr>
                      </thead>
                      <tbody>
                        {draft.recommendations.map((r) => (
                          <tr key={r.id}>
                            <td>
                              <input
                                type="text"
                                className="wo-cell-input"
                                value={r.text}
                                onChange={(e) => updateRecommendation(r.id, { text: e.target.value })}
                              />
                            </td>
                            <td>
                              <select
                                className="wo-cell-input"
                                value={r.side ?? ''}
                                onChange={(e) =>
                                  updateRecommendation(r.id, {
                                    side: e.target.value as '' | 'left' | 'right',
                                  })
                                }
                              >
                                <option value="">—</option>
                                <option value="left">Слева</option>
                                <option value="right">Справа</option>
                              </select>
                            </td>
                            <td>
                              <select
                                className="wo-cell-input"
                                value={r.recType ?? 'service'}
                                onChange={(e) =>
                                  updateRecommendation(r.id, {
                                    recType: e.target.value as 'product' | 'service',
                                  })
                                }
                              >
                                <option value="service">Услуга</option>
                                <option value="product">Товар</option>
                              </select>
                            </td>
                            <td>
                              <select
                                className="wo-cell-input"
                                value={r.urgency ?? 'Средняя'}
                                onChange={(e) =>
                                  updateRecommendation(r.id, {
                                    urgency: e.target.value as 'Низкая' | 'Средняя' | 'Срочно',
                                  })
                                }
                              >
                                <option value="Низкая">Низкая</option>
                                <option value="Средняя">Средняя</option>
                                <option value="Срочно">Срочно</option>
                              </select>
                            </td>
                            <td>
                              <select
                                className="wo-cell-input"
                                value={r.status ?? (r.done ? 'converted' : 'new')}
                                onChange={(e) =>
                                  updateRecommendation(r.id, {
                                    status: e.target.value as RecommendationStatus,
                                    done: e.target.value === 'converted',
                                  })
                                }
                              >
                                <option value="new">Новая</option>
                                <option value="planned">Запланирована</option>
                                <option value="converted">В заказ-наряде</option>
                                <option value="declined">Отклонена</option>
                              </select>
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                className="wo-cell-input td-num"
                                value={r.price ?? 0}
                                onChange={(e) =>
                                  updateRecommendation(r.id, {
                                    price: Math.max(0, Number(e.target.value) || 0),
                                  })
                                }
                              />
                            </td>
                            <td>
                              <button
                                type="button"
                                className="btn-secondary btn-sm"
                                disabled={r.status === 'converted'}
                                onClick={() => convertRecToOrder(r)}
                              >
                                {r.status === 'converted' ? 'Перенесено' : 'В заказ-наряд'}
                              </button>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="icon-action-btn danger"
                                data-delete-action="WorkOrderModal" onClick={() => void removeWorkOrderItem({
  title: "Удалить рекомендацию «" + (r.text || "без текста") + "»?",
  name: r.text || "Рекомендация",
  remove: (cur) => cur ? { ...cur, recommendations: cur.recommendations.filter((x) => x.id !== r.id) } : cur,
})}
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        ))}
                        {draft.recommendations.length === 0 && (
                          <tr>
                            <td colSpan={8} className="empty-row">
                              Нет данных — добавьте рекомендованный товар или услугу
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}

            {/* TAB 5: ЗАДАЧИ */}
            {activeTab === 'tasks' && (
              <div className="wo-tab-content">
                <div className="wo-tab-toolbar">
                  <button type="button" className="btn-accent" onClick={handleAddTask}>
                    + Добавить задачу
                  </button>
                </div>

                <div className="wo-lines-table-wrap">
                  <table className="wo-lines-table">
                    <thead>
                      <tr>
                        <th style={{ width: 140 }}>Дата создания</th>
                        <th style={{ minWidth: 210 }}>Наименование</th>
                        <th style={{ width: 130 }}>Статус</th>
                        <th style={{ width: 82 }}>Кол-во</th>
                        <th style={{ width: 100 }}>Цена (₽)</th>
                        <th style={{ width: 110 }} className="th-num">Сумма</th>
                        <th style={{ width: 42 }} />
                      </tr>
                    </thead>
                    <tbody>
                      {draft.tasks.map((t) => {
                        const tSum = calcLineTotal(t.qty ?? 1, t.price ?? 0, 0);
                        return (
                          <tr key={t.id}>
                            <td className="td-muted">{formatRuDateTime(t.createdAt)}</td>
                            <td>
                              <input
                                type="text"
                                className="wo-cell-input"
                                value={t.title}
                                onChange={(e) => updateTask(t.id, { title: e.target.value })}
                              />
                            </td>
                            <td>
                              <select
                                className="wo-cell-input"
                                value={t.status ?? (t.done ? 'Выполнена' : 'Новая')}
                                onChange={(e) => {
                                  const st = e.target.value as 'Новая' | 'В работе' | 'Выполнена';
                                  updateTask(t.id, { status: st, done: st === 'Выполнена' });
                                }}
                              >
                                <option value="Новая">Новая</option>
                                <option value="В работе">В работе</option>
                                <option value="Выполнена">Выполнена</option>
                              </select>
                            </td>
                            <td>
                              <input
                                type="number"
                                min="1"
                                className="wo-cell-input td-num"
                                value={t.qty ?? 1}
                                onChange={(e) =>
                                  updateTask(t.id, { qty: Math.max(0, Number(e.target.value) || 0) })
                                }
                              />
                            </td>
                            <td>
                              <input
                                type="number"
                                min="0"
                                className="wo-cell-input td-num"
                                value={t.price ?? 0}
                                onChange={(e) =>
                                  updateTask(t.id, { price: Math.max(0, Number(e.target.value) || 0) })
                                }
                              />
                            </td>
                            <td className="td-num td-bold">{formatMoneyExact(tSum)}</td>
                            <td>
                              <button
                                type="button"
                                className="icon-action-btn danger"
                                data-delete-action="WorkOrderModal" onClick={() => void removeWorkOrderItem({
  title: "Удалить задачу «" + (t.title || "без названия") + "»?",
  name: t.title || "Задача",
  remove: (cur) => cur ? { ...cur, tasks: cur.tasks.filter((x) => x.id !== t.id) } : cur,
})}
                              >
                                ✕
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                      {draft.tasks.length === 0 && (
                        <tr>
                          <td colSpan={7} className="empty-row">
                            Нет данных — добавьте задачу по этому заказ-наряду
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* STICKY FOOTER */}
          <div className="wo-splus-footer">
            {onDelete && initialOrder && (
              <div className="wo-footer-delete-wrap">
                <button
                  type="button"
                  className="wo-footer-del-btn"
                  onClick={() => onDelete(draft.id)}
                >
                  Удалить
                </button>
              </div>
            )}
            <button type="button" className="wo-footer-close-btn" onClick={guard.close}>
              ЗАКРЫТЬ
            </button>
            <button type="button" className="wo-footer-save-btn" disabled={!guard.canSave} onClick={() => void guard.save()}>
              СОХРАНИТЬ
            </button>
          </div>
        </div>
      </div>

      <PrintPreviewModal
        open={Boolean(printForm)}
        formType={printForm}
        order={draft}
        settings={settings}
        onClose={() => setPrintForm(null)}
      />
    </>
  );
};
