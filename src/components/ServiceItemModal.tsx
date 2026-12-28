import React, { useEffect, useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useDraftRemoval } from './useDraftRemoval';
import {
  CrmSettings,
  ServiceItem,
  StaffMember,
  TAX_SYSTEMS,
  TaxSystem,
  WarehouseItem,
  buildDefaultSettings,
  formatMoney,
  formatQty,
} from '../types';
import { resolveServicePrice } from '../logic/settings';
import { clampNonNegative, clampPct, roundMoney, roundQty } from '../logic/math';

type SvcTab =
  | 'main'
  | 'price'
  | 'salary'
  | 'description'
  | 'consumables'
  | 'linked_products'
  | 'linked_services'
  | 'merge';

const SVC_TABS: { id: SvcTab; label: string }[] = [
  { id: 'main', label: 'Основная' },
  { id: 'price', label: 'Цена' },
  { id: 'salary', label: 'Зарплата' },
  { id: 'description', label: 'Описание' },
  { id: 'consumables', label: 'Расходные материалы' },
  { id: 'linked_products', label: 'Связанные товары' },
  { id: 'linked_services', label: 'Связанные услуги' },
  { id: 'merge', label: 'Объединить с услугой' },
];

interface ServiceItemModalProps {
  open: boolean;
  service: ServiceItem | null;
  isNew: boolean;
  allServices: ServiceItem[];
  warehouse: WarehouseItem[];
  staff?: StaffMember[];
  settings?: CrmSettings;
  onClose: () => void;
  onSave: (service: ServiceItem) => void;
  onDelete?: (serviceId: string) => void;
  onMerge?: (sourceId: string, targetId: string) => void;
}

export const ServiceItemModal: React.FC<ServiceItemModalProps> = ({
  open,
  service,
  isNew,
  allServices,
  warehouse,
  staff = [],
  settings,
  onClose,
  onSave,
  onDelete,
  onMerge,
}) => {
  const [draft, setDraft] = useState<ServiceItem | null>(service);
  const [activeTab, setActiveTab] = useState<SvcTab>('main');
  const [addConsId, setAddConsId] = useState('');
  const [addConsQty, setAddConsQty] = useState('1');
  const [addProdId, setAddProdId] = useState('');
  const [addProdQty, setAddProdQty] = useState('1');
  const [addLinkedSvcId, setAddLinkedSvcId] = useState('');
  const [mergeTargetId, setMergeTargetId] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open && service) {
      setDraft(structuredClone(service));
      setActiveTab('main');
      setAddConsId(warehouse.find((w) => w.type === 'consumable')?.id ?? warehouse[0]?.id ?? '');
      setAddProdId(warehouse.find((w) => w.type === 'product')?.id ?? warehouse[0]?.id ?? '');
      setAddLinkedSvcId(allServices.find((s) => s.id !== service.id)?.id ?? '');
      setMergeTargetId(allServices.find((s) => s.id !== service.id)?.id ?? '');
      setConfirmDelete(false);
      setFormError(null);
    }
  }, [open, service, warehouse, allServices]);

    const removeServiceItem = useDraftRemoval(draft, setDraft);

    const serviceErrors = {
    name: Boolean(draft && !draft.name.trim()) && 'Укажите название услуги.',
    price: Boolean(draft && (!Number.isFinite(draft.price) || draft.price < 0)) && 'Цена должна быть числом не меньше 0.',
  };
  const guard = useUnsavedChanges({
    id: 'service-item',
    open: open && Boolean(service),
    session: service?.id,
    name: isNew ? 'Новая услуга' : (service?.name ?? 'Услуга'),
    value: draft,
    errors: serviceErrors,
    save: () => handleSubmit(),
    close: onClose,
    onInvalid: () => setActiveTab(serviceErrors.name ? 'main' : 'price'),
  });

    const { confirm: confirmMerge, trackUndo: trackMergeUndo } = useConfirm();

  if (!open || !draft) return null;

  const handleSubmit = (): boolean => {
    if (!draft.name.trim()) {
      setActiveTab('main');
      setFormError('Не сохранено: укажите название услуги (вкладка «Основная»).');
      return false;
    }
    if (!Number.isFinite(draft.price) || draft.price < 0) {
      setActiveTab('price');
      setFormError('Не сохранено: цена услуги должна быть числом не меньше 0 (вкладка «Цена»).');
      return false;
    }
    setFormError(null);
    onSave({
      ...draft,
      name: draft.name.trim(),
      category: draft.category.trim() || 'Общие работы',
      price: roundMoney(clampNonNegative(draft.price)),
      normHours: roundQty(clampNonNegative(draft.normHours)),
      salaryValue:
        draft.salaryType === 'percent'
          ? clampPct(draft.salaryValue)
          : roundMoney(clampNonNegative(draft.salaryValue)),
    });
    return true;
  };

  const salaryPreview =
    draft.salaryType === 'fixed'
      ? roundMoney(clampNonNegative(draft.salaryValue))
      : roundMoney((draft.price * clampPct(draft.salaryValue)) / 100);

  const otherServices = allServices.filter((s) => s.id !== draft.id);

  return (
    <div className="modal-backdrop" {...guard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) guard.close(); }}>
      <div
        className="modal-card svc-modal"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'Новая услуга' : draft.name}
      >
        <div className="modal-header">
          <h2>{isNew ? 'Новая услуга' : draft.name}</h2>
          <button type="button" className="modal-close" onClick={guard.close} aria-label="Закрыть">
            ✕
          </button>
        </div>

        {formError && (
          <div className="error-banner modal-error" role="alert">
            {formError}
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); void guard.save(); }} className="svc-form" noValidate>
          <div className="svc-layout">
            {/* Left vertical 8-tab sidebar */}
            <aside className="svc-sidebar" role="tablist">
              {SVC_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.id}
                  className={`svc-side-btn ${activeTab === t.id ? 'active' : ''}`}
                  onClick={() => setActiveTab(t.id)}
                >
                  <span>{t.label}</span>
                  {t.id === 'consumables' && draft.consumables.length > 0 && (
                    <span className="side-count">{draft.consumables.length}</span>
                  )}
                  {t.id === 'linked_products' && draft.linkedProducts.length > 0 && (
                    <span className="side-count">{draft.linkedProducts.length}</span>
                  )}
                  {t.id === 'linked_services' && draft.linkedServiceIds.length > 0 && (
                    <span className="side-count">{draft.linkedServiceIds.length}</span>
                  )}
                </button>
              ))}
            </aside>

            {/* Right tab pane */}
            <div className="svc-content">
              {activeTab === 'main' && (
                <div className="svc-pane">
                  <div className="form-grid-2">
                    <label className="form-field">
                      <span>Категория</span>
                      <input
                        type="text"
                        value={draft.category}
                        onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                        placeholder="Плановое ТО / Тормозная система"
                      />
                    </label>
                    <label className="form-field">
                      <span>Название услуги *</span>
                      <input data-field="name"
                        type="text"
                        required
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        placeholder="Например: Актуатор ТНВД — снять/поставить"
                      />
                    </label>
                  </div>
                  <div className="form-grid-2" style={{ marginTop: 12 }}>
                    <label className="form-field">
                      <span>Система налогообложения</span>
                      <select
                        value={draft.taxSystem}
                        onChange={(e) =>
                          setDraft({ ...draft, taxSystem: e.target.value as TaxSystem })
                        }
                      >
                        {TAX_SYSTEMS.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="form-field" style={{ justifyContent: 'flex-end' }}>
                      <label className="toggle-switch">
                        <input
                          type="checkbox"
                          checked={draft.quickAccess}
                          onChange={(e) =>
                            setDraft({ ...draft, quickAccess: e.target.checked })
                          }
                        />
                        <span>Быстрый доступ в заказ-наряде</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'price' && (() => {
                const effSettings = settings ?? buildDefaultSettings();
                const complexities = effSettings.complexities ?? ['Основной класс', 'Средняя', 'Высокая'];
                const calcPrice = resolveServicePrice(draft, undefined, effSettings);
                return (
                  <div className="svc-pane" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div className="form-grid-2">
                      <label className="form-field">
                        <span>Базовая цена, ₽</span>
                        <input data-field="price"
                          type="number"
                          step="any"
                          min={0}
                          value={draft.price}
                          onChange={(e) =>
                            setDraft({ ...draft, price: clampNonNegative(Number(e.target.value)) })
                          }
                        />
                      </label>
                      <label className="form-field">
                        <span>Норма-часы</span>
                        <input
                          type="number"
                          step="any"
                          min={0}
                          value={draft.normHours}
                          onChange={(e) =>
                            setDraft({
                              ...draft,
                              normHours: clampNonNegative(Number(e.target.value)),
                            })
                          }
                        />
                      </label>
                    </div>
                    <div className="info-callout">
                      Режим цены из настроек:{' '}
                      <strong>
                        {effSettings.fixedServicePrice === false
                          ? `Нормо-часы × ставка (${draft.normHours} н/ч × ${formatMoney(effSettings.normHourRate ?? 2200)} = ${formatMoney(calcPrice)})`
                          : `Фиксированная (${formatMoney(draft.price)})`}
                      </strong>
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                        Цена по классам авто (Сложность работ)
                      </div>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Класс авто / Сложность</th>
                            <th style={{ textAlign: 'right' }}>Переопределение цены (₽)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {complexities.map((cx) => (
                            <tr key={cx}>
                              <td>{cx}</td>
                              <td style={{ textAlign: 'right' }}>
                                <input
                                  type="number"
                                  min={0}
                                  placeholder={String(calcPrice)}
                                  style={{ width: 130, textAlign: 'right' }}
                                  value={draft.priceByComplexity?.[cx] ?? ''}
                                  onChange={(e) => {
                                    const raw = e.target.value;
                                    const next = { ...(draft.priceByComplexity ?? {}) };
                                    if (raw === '' || Number(raw) <= 0) delete next[cx];
                                    else next[cx] = clampNonNegative(Number(raw));
                                    setDraft({ ...draft, priceByComplexity: next });
                                  }}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}

              {activeTab === 'salary' && (
                <div className="svc-pane">
                  <div className="form-grid-2">
                    <label className="form-field">
                      <span>Тип начисления мастеру</span>
                      <select
                        value={draft.salaryType}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            salaryType: e.target.value as 'percent' | 'fixed',
                          })
                        }
                      >
                        <option value="percent">% от стоимости услуги</option>
                        <option value="fixed">Фиксированная сумма (₽)</option>
                      </select>
                    </label>
                    <label className="form-field">
                      <span>
                        Значение ({draft.salaryType === 'percent' ? '%' : '₽'})
                      </span>
                      <input
                        type="number"
                        step="any"
                        min={0}
                        max={draft.salaryType === 'percent' ? 100 : undefined}
                        value={draft.salaryValue}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            salaryValue: clampNonNegative(Number(e.target.value)),
                          })
                        }
                      />
                    </label>
                  </div>
                  <div className="info-callout">
                    Расчёт ФОТ при цене {formatMoney(draft.price)}:{' '}
                    <strong>{formatMoney(salaryPreview)}</strong> мастеру за 1 ед. услуги.
                    <br />
                    <span className="td-muted" style={{ fontSize: 12 }}>
                      Приоритет Splus: Персональная ставка в услуге → Ставка в сотруднике → Услуга по умолчанию → Сотрудник по умолчанию.
                    </span>
                  </div>
                  {staff.filter((m) => !m.deleted).length > 0 && (
                    <div style={{ marginTop: 12 }}>
                      <div style={{ fontWeight: 600, fontSize: 13, marginBottom: 6 }}>
                        Индивидуальные ставки исполнителей для этой услуги
                      </div>
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>Сотрудник</th>
                            <th>Тип</th>
                            <th style={{ textAlign: 'right' }}>Значение</th>
                          </tr>
                        </thead>
                        <tbody>
                          {staff
                            .filter((m) => !m.deleted)
                            .map((m) => {
                              const ov = draft.salaryOverridesByStaff?.[m.id];
                              return (
                                <tr key={m.id}>
                                  <td>
                                    <strong>{m.name}</strong>
                                    <div className="td-muted" style={{ fontSize: 11 }}>{m.role}</div>
                                  </td>
                                  <td>
                                    <select
                                      value={ov?.type ?? 'default'}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const next = { ...(draft.salaryOverridesByStaff ?? {}) };
                                        if (val === 'default') delete next[m.id];
                                        else next[m.id] = { type: val as 'percent' | 'fixed', value: ov?.value ?? draft.salaryValue };
                                        setDraft({ ...draft, salaryOverridesByStaff: next });
                                      }}
                                    >
                                      <option value="default">По умолчанию</option>
                                      <option value="percent">% от услуги</option>
                                      <option value="fixed">Фикс (₽)</option>
                                    </select>
                                  </td>
                                  <td style={{ textAlign: 'right' }}>
                                    {ov ? (
                                      <input
                                        type="number"
                                        min={0}
                                        max={ov.type === 'percent' ? 100 : undefined}
                                        style={{ width: 100, textAlign: 'right' }}
                                        value={ov.value}
                                        onChange={(e) => {
                                          const next = {
                                            ...(draft.salaryOverridesByStaff ?? {}),
                                            [m.id]: { ...ov, value: clampNonNegative(Number(e.target.value)) },
                                          };
                                          setDraft({ ...draft, salaryOverridesByStaff: next });
                                        }}
                                      />
                                    ) : (
                                      <span className="td-muted">—</span>
                                    )}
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

              {activeTab === 'description' && (
                <div className="svc-pane">
                  <label className="form-field">
                    <span>Регламент и заметки для мастера</span>
                    <textarea
                      rows={6}
                      value={draft.description}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                      placeholder="Опишите порядок выполнения работ, моменты затяжки, обязательные проверки..."
                    />
                  </label>
                </div>
              )}

              {activeTab === 'consumables' && (
                <div className="svc-pane">
                  <p className="pane-hint">
                    Расходники, которые автоматически подтянутся в заказ-наряд при выборе этой услуги.
                  </p>
                  <div className="inline-add-row">
                    <select
                      className="wo-search-input"
                      value={addConsId}
                      onChange={(e) => setAddConsId(e.target.value)}
                    >
                      {warehouse.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="any"
                      className="qty-sm-input"
                      min={0.1}
                      value={addConsQty}
                      onChange={(e) => setAddConsQty(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => {
                        const qty = roundQty(clampNonNegative(Number(addConsQty)));
                        if (!addConsId || qty <= 0) return;
                        const exists = draft.consumables.find((c) => c.itemId === addConsId);
                        const next = exists
                          ? draft.consumables.map((c) =>
                              c.itemId === addConsId ? { ...c, qty } : c
                            )
                          : [...draft.consumables, { itemId: addConsId, qty }];
                        setDraft({ ...draft, consumables: next });
                      }}
                    >
                      + Добавить
                    </button>
                  </div>

                  <div className="linked-list">
                    {draft.consumables.map((ref) => {
                      const wh = warehouse.find((w) => w.id === ref.itemId);
                      return (
                        <div key={ref.itemId} className="linked-row">
                          <span>
                            <strong>{wh?.name ?? ref.itemId}</strong> ({wh?.unit ?? 'шт'})
                          </span>
                          <div className="linked-row-right">
                            <input
                              type="number"
                              step="any"
                              className="qty-sm-input"
                              min={0.1}
                              value={ref.qty}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  consumables: draft.consumables.map((c) =>
                                    c.itemId === ref.itemId
                                      ? {
                                          ...c,
                                          qty: roundQty(clampNonNegative(Number(e.target.value))),
                                        }
                                      : c
                                  ),
                                })
                              }
                            />
                            <button
                              type="button"
                              className="icon-danger-btn"
                              data-delete-action="ServiceItemModal" onClick={() => void removeServiceItem({
  title: "Удалить расходник «" + (wh?.name ?? ref.itemId) + "»?",
  name: wh?.name ?? ref.itemId,
  description: "Расходник больше не будет автоматически добавляться в заказ-наряды вместе с услугой «" + draft.name + "». Сам товар останется на складе.",
  remove: (cur) => cur ? { ...cur, consumables: cur.consumables.filter((c) => c.itemId !== ref.itemId) } : cur,
})}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {draft.consumables.length === 0 && (
                      <div className="empty-box">Расходные материалы не привязаны.</div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'linked_products' && (
                <div className="svc-pane">
                  <p className="pane-hint">
                    Запчасти и масла со склада, которые автоматически добавятся во вкладку «Товары» заказ-наряда.
                  </p>
                  <div className="inline-add-row">
                    <select
                      className="wo-search-input"
                      value={addProdId}
                      onChange={(e) => setAddProdId(e.target.value)}
                    >
                      {warehouse.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.name} ({w.unit}) — {formatMoney(w.salePrice)}
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="any"
                      className="qty-sm-input"
                      min={0.1}
                      value={addProdQty}
                      onChange={(e) => setAddProdQty(e.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => {
                        const qty = roundQty(clampNonNegative(Number(addProdQty)));
                        if (!addProdId || qty <= 0) return;
                        const exists = draft.linkedProducts.find((c) => c.itemId === addProdId);
                        const next = exists
                          ? draft.linkedProducts.map((c) =>
                              c.itemId === addProdId ? { ...c, qty } : c
                            )
                          : [...draft.linkedProducts, { itemId: addProdId, qty }];
                        setDraft({ ...draft, linkedProducts: next });
                      }}
                    >
                      + Добавить
                    </button>
                  </div>

                  <div className="linked-list">
                    {draft.linkedProducts.map((ref) => {
                      const wh = warehouse.find((w) => w.id === ref.itemId);
                      return (
                        <div key={ref.itemId} className="linked-row">
                          <span>
                            <strong>{wh?.name ?? ref.itemId}</strong> · {formatQty(ref.qty)}{' '}
                            {wh?.unit ?? 'шт'}
                          </span>
                          <div className="linked-row-right">
                            <input
                              type="number"
                              step="any"
                              className="qty-sm-input"
                              min={0.1}
                              value={ref.qty}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  linkedProducts: draft.linkedProducts.map((c) =>
                                    c.itemId === ref.itemId
                                      ? {
                                          ...c,
                                          qty: roundQty(clampNonNegative(Number(e.target.value))),
                                        }
                                      : c
                                  ),
                                })
                              }
                            />
                            <button
                              type="button"
                              className="icon-danger-btn"
                              data-delete-action="ServiceItemModal" onClick={() => void removeServiceItem({
  title: "Удалить связанный товар «" + (wh?.name ?? ref.itemId) + "»?",
  name: wh?.name ?? ref.itemId,
  description: "Товар будет отвязан от услуги «" + draft.name + "» после сохранения. Сам товар останется на складе.",
  remove: (cur) => cur ? { ...cur, linkedProducts: cur.linkedProducts.filter((c) => c.itemId !== ref.itemId) } : cur,
})}
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      );
                    })}
                    {draft.linkedProducts.length === 0 && (
                      <div className="empty-box">Связанные товары не привязаны.</div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'linked_services' && (
                <div className="svc-pane">
                  <p className="pane-hint">
                    Дополнительные услуги, которые будут добавляться вместе с этой услугой.
                  </p>
                  <div className="inline-add-row">
                    <select
                      className="wo-search-input"
                      value={addLinkedSvcId}
                      onChange={(e) => setAddLinkedSvcId(e.target.value)}
                    >
                      {otherServices.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({formatMoney(s.price)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="btn-primary btn-sm"
                      onClick={() => {
                        if (!addLinkedSvcId) return;
                        if (draft.linkedServiceIds.includes(addLinkedSvcId)) return;
                        setDraft({
                          ...draft,
                          linkedServiceIds: [...draft.linkedServiceIds, addLinkedSvcId],
                        });
                      }}
                    >
                      + Привязать
                    </button>
                  </div>

                  <div className="linked-list">
                    {draft.linkedServiceIds.map((sid) => {
                      const s = allServices.find((x) => x.id === sid);
                      return (
                        <div key={sid} className="linked-row">
                          <span>
                            <strong>{s?.name ?? sid}</strong> ({formatMoney(s?.price ?? 0)})
                          </span>
                          <button
                            type="button"
                            className="icon-danger-btn"
                            data-delete-action="ServiceItemModal" onClick={() => void removeServiceItem({
  title: "Удалить связанную услугу «" + (s?.name ?? sid) + "»?",
  name: s?.name ?? sid,
  description: "Связь с услугой «" + draft.name + "» будет удалена после сохранения. Сама услуга останется в каталоге.",
  remove: (cur) => cur ? { ...cur, linkedServiceIds: cur.linkedServiceIds.filter((id) => id !== sid) } : cur,
})}
                          >
                            ✕
                          </button>
                        </div>
                      );
                    })}
                    {draft.linkedServiceIds.length === 0 && (
                      <div className="empty-box">Связанные услуги не выбраны.</div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'merge' && (
                <div className="svc-pane">
                  {isNew ? (
                    <div className="empty-box">
                      Сначала сохраните новую услугу, затем её можно объединить с другой.
                    </div>
                  ) : (
                    <>
                      <p className="pane-hint">
                        Перенесёт все связанные товары, расходники и ссылки из «{draft.name}» в выбранную целевую услугу и удалит текущий дубликат.
                      </p>
                      <label className="form-field">
                        <span>Целевая услуга (куда объединить)</span>
                        <select
                          value={mergeTargetId}
                          onChange={(e) => setMergeTargetId(e.target.value)}
                        >
                          {otherServices.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.name} ({formatMoney(s.price)})
                            </option>
                          ))}
                        </select>
                      </label>
                      <div style={{ marginTop: 14 }}>
                        <button
                          type="button"
                          className="btn-danger"
                          disabled={!mergeTargetId || !onMerge}
                          onClick={async () => {
  if (!mergeTargetId || !onMerge) return;
  const target = allServices.find((s) => s.id === mergeTargetId);
  const ok = await confirmMerge({
    title: 'Объединить услугу «' + draft.name + '» с «' + (target?.name ?? '') + '»?',
    description: 'Услуга «' + draft.name + '» будет удалена из каталога. Все заказ-наряды и связи с ней перейдут к услуге «' + (target?.name ?? '') + '». Несохранённые изменения текущей карточки не сохранятся.',
    confirmLabel: 'Объединить',
  });
  if (ok) {
    trackMergeUndo('Удалено: услуга «' + draft.name + '» объединена с «' + (target?.name ?? '') + '»');
    onMerge(draft.id, mergeTargetId);
  }
}}
                        >
                          Объединить в выбранную услугу
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="modal-footer">
            <div>
              {!isNew && onDelete && (
                <button
                  type="button"
                  className="btn-danger-outline"
                  onClick={() => onDelete(draft.id)}
                >
                  Удалить
                </button>
              )}
            </div>
            <div className="modal-footer-right">
              <button type="button" className="btn-outline" onClick={guard.close}>
                Закрыть
              </button>
              <button type="submit" className="btn-success" disabled={!guard.canSave}>
                Сохранить
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
