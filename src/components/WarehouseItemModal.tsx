import React, { useEffect, useState } from 'react';
import { useUnsavedChanges } from './useUnsavedChanges';
import {
  CrmSettings,
  ItemType,
  StockLot,
  TAX_SYSTEMS,
  TaxSystem,
  UNIT_TYPES,
  UnitType,
  WarehouseItem,
  buildDefaultSettings,
  formatMoney,
  formatQty,
} from '../types';
import { calcMarkupPrice, generateItemPricesByType } from '../logic/settings';
import { Tabs } from './Tabs';

interface WarehouseItemModalProps {
  open: boolean;
  item: WarehouseItem | null;
  isNew: boolean;
  stockLots?: StockLot[];
  settings?: CrmSettings;
  onClose: () => void;
  onSave: (item: WarehouseItem) => void;
  onDelete?: (itemId: string) => void;
}

type ItemModalTab = 'main' | 'prices' | 'lots';

export const WarehouseItemModal: React.FC<WarehouseItemModalProps> = ({
  open,
  item,
  isNew,
  stockLots = [],
  settings,
  onClose,
  onSave,
  onDelete,
}) => {
  const [draft, setDraft] = useState<WarehouseItem | null>(item);
  const [activeTab, setActiveTab] = useState<ItemModalTab>('main');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const effectiveSettings = settings ?? buildDefaultSettings();
  const priceTypes = effectiveSettings.priceTypes ?? buildDefaultSettings().priceTypes ?? [];
  const warehouses = effectiveSettings.warehouses ?? ['Основной склад', 'Склад расходников', 'Моторный участок'];

  useEffect(() => {
    if (open && item) {
      setDraft({ ...item, pricesByType: { ...(item.pricesByType ?? {}) } });
      setActiveTab('main');
      setConfirmDelete(false);
      setFormError(null);
    }
  }, [open, item]);

    const itemErrors = {
    name: Boolean(draft && !draft.name.trim()) && 'Укажите название товара.',
    stockQty: Boolean(draft && (!Number.isFinite(draft.stockQty) || draft.stockQty < 0)) && 'Остаток должен быть числом не меньше 0.',
    minStock: Boolean(draft && (!Number.isFinite(draft.minStock) || draft.minStock < 0)) && 'Минимальный остаток не может быть отрицательным.',
    purchasePrice: Boolean(draft && (!Number.isFinite(draft.purchasePrice) || draft.purchasePrice < 0)) && 'Цена закупки не может быть отрицательной.',
    salePrice: Boolean(draft && (!Number.isFinite(draft.salePrice) || draft.salePrice < 0)) && 'Розничная цена не может быть отрицательной.',
  };
  const guard = useUnsavedChanges({
    id: 'warehouse-item',
    open: open && Boolean(item),
    session: item?.id,
    name: isNew ? 'Новый товар' : (item?.name ?? 'Товар'),
    value: draft,
    errors: itemErrors,
    save: () => handleSubmit(),
    close: onClose,
    onInvalid: () => setActiveTab('main'),
  });

  if (!open || !draft) return null;

  const itemLots = stockLots
    .filter((l) => l.itemId === draft.id)
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date));

  const handleSubmit = (): boolean => {
    if (!draft.name.trim()) {
      setFormError('Не сохранено: укажите название позиции.');
      setActiveTab('main');
      return false;
    }
    if (!Number.isFinite(draft.stockQty)) {
      setFormError('Не сохранено: проверьте остаток.');
      setActiveTab('main');
      return false;
    }
    if (draft.purchasePrice < 0 || draft.salePrice < 0 || draft.minStock < 0) {
      setFormError('Не сохранено: цены и минимальный остаток не могут быть отрицательными.');
      return false;
    }
    setFormError(null);
    onSave({
      ...draft,
      name: draft.name.trim(),
      oem: draft.oem.trim(),
      category: draft.category.trim() || 'Общее',
      manufacturer: draft.manufacturer.trim() || 'ГАЗ',
      warehouse: draft.warehouse.trim() || 'Основной склад',
    });
    return true;
  };

  const handleAutoMarkup = () => {
    const generated = generateItemPricesByType(draft, effectiveSettings);
    const retail = calcMarkupPrice(draft.purchasePrice, effectiveSettings.markupRules);
    setDraft({
      ...draft,
      salePrice: retail > 0 ? retail : draft.salePrice,
      pricesByType: generated,
    });
  };

  return (
    <div className="modal-backdrop" {...guard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) guard.close(); }}>
      <div className="modal-card modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{isNew ? 'Новая позиция склада' : `Товар: ${draft.name}`}</h2>
          <button type="button" className="modal-close" onClick={guard.close} aria-label="Закрыть">
            ✕
          </button>
        </div>

        <Tabs<ItemModalTab>
          variant="modal"
          ariaLabel="Разделы карточки товара"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            { id: 'main', label: 'Основная' },
            { id: 'prices', label: 'Настройка цен', count: priceTypes.length },
            { id: 'lots', label: 'Журнал поступлений / FIFO', count: itemLots.length },
          ]}
        />

        <form onSubmit={(e) => { e.preventDefault(); void guard.save(); }} noValidate>
          <div className="modal-body">
            {formError && <div className="form-error-banner">{formError}</div>}

            {activeTab === 'main' && (
              <>
                <div className="form-grid-2">
                  <label className="form-field full-span">
                    <span>Название *</span>
                    <input data-field="name"
                      type="text"
                      value={draft.name}
                      onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                      placeholder="Например: Фильтр масляный Cummins ISF 2.8"
                      required
                    />
                  </label>

                  <label className="form-field">
                    <span>Номер детали (OEM)</span>
                    <input
                      type="text"
                      value={draft.oem}
                      onChange={(e) => setDraft({ ...draft, oem: e.target.value })}
                      placeholder="LF17356"
                    />
                  </label>

                  <label className="form-field">
                    <span>Производитель</span>
                    <input
                      type="text"
                      value={draft.manufacturer}
                      onChange={(e) => setDraft({ ...draft, manufacturer: e.target.value })}
                      placeholder="ГАЗ / Fleetguard"
                    />
                  </label>

                  <label className="form-field">
                    <span>Категория</span>
                    <input
                      type="text"
                      value={draft.category}
                      onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                      placeholder="Фильтры / Масла и ГСМ"
                    />
                  </label>

                  <label className="form-field">
                    <span>Склад по умолчанию</span>
                    <select
                      value={draft.warehouse}
                      onChange={(e) => setDraft({ ...draft, warehouse: e.target.value })}
                    >
                      {Array.from(new Set([...warehouses, draft.warehouse].filter(Boolean))).map((w) => (
                        <option key={w} value={w}>
                          {w}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="form-field">
                    <span>Тип позиции</span>
                    <select
                      value={draft.type}
                      onChange={(e) => setDraft({ ...draft, type: e.target.value as ItemType })}
                    >
                      <option value="product">Товар (запчасть)</option>
                      <option value="consumable">Расходный материал</option>
                    </select>
                  </label>

                  <label className="form-field">
                    <span>Единица измерения</span>
                    <select
                      value={draft.unit}
                      onChange={(e) => setDraft({ ...draft, unit: e.target.value as UnitType })}
                    >
                      {(effectiveSettings.units && effectiveSettings.units.length > 0 ? effectiveSettings.units : UNIT_TYPES).map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="form-field">
                    <span>Штрихкод</span>
                    <input
                      type="text"
                      value={draft.barcode}
                      onChange={(e) => setDraft({ ...draft, barcode: e.target.value })}
                      placeholder="4607001001001"
                    />
                  </label>

                  <label className="form-field">
                    <span>Система налогообложения (СНО)</span>
                    <select
                      value={draft.taxSystem}
                      onChange={(e) => setDraft({ ...draft, taxSystem: e.target.value as TaxSystem })}
                    >
                      {TAX_SYSTEMS.map((ts) => (
                        <option key={ts} value={ts}>
                          {ts}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="form-field">
                    <span>Текущий остаток</span>
                    <input data-field="stockQty"
                      type="number"
                      step="0.1"
                      value={draft.stockQty}
                      onChange={(e) => setDraft({ ...draft, stockQty: Number(e.target.value) })}
                    />
                  </label>

                  <label className="form-field">
                    <span>Мин. остаток (для «Требуется заказать»)</span>
                    <input data-field="minStock"
                      type="number"
                      step="0.1"
                      min={0}
                      value={draft.minStock}
                      onChange={(e) => setDraft({ ...draft, minStock: Number(e.target.value) })}
                    />
                  </label>

                  <label className="form-field">
                    <span>Цена закупки (₽)</span>
                    <input data-field="purchasePrice"
                      type="number"
                      step="1"
                      min={0}
                      value={draft.purchasePrice}
                      onChange={(e) => setDraft({ ...draft, purchasePrice: Number(e.target.value) })}
                    />
                  </label>

                  <label className="form-field">
                    <span>Розничная цена (₽)</span>
                    <input data-field="salePrice"
                      type="number"
                      step="1"
                      min={0}
                      value={draft.salePrice}
                      onChange={(e) => setDraft({ ...draft, salePrice: Number(e.target.value) })}
                    />
                  </label>
                </div>

                <div className="checkbox-row" style={{ marginTop: 12 }}>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={draft.quickAccess}
                      onChange={(e) => setDraft({ ...draft, quickAccess: e.target.checked })}
                    />
                    <span>Быстрый доступ в заказ-наряде</span>
                  </label>
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      checked={draft.marked}
                      onChange={(e) => setDraft({ ...draft, marked: e.target.checked })}
                    />
                    <span>Маркированный товар (Честный ЗНАК)</span>
                  </label>
                </div>
              </>
            )}

            {activeTab === 'prices' && (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
                  <p className="td-muted" style={{ margin: 0 }}>
                    Цены по типам из «Настройки → Склад → Типы цен». Автоматический расчёт использует правила «Проценки».
                  </p>
                  <button type="button" className="btn-secondary btn-sm" onClick={handleAutoMarkup}>
                    Рассчитать по «Проценке»
                  </button>
                </div>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Тип цены</th>
                      <th>Наценка по правилу</th>
                      <th style={{ textAlign: 'right' }}>Цена (₽)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {priceTypes.map((pt) => {
                      const val =
                        draft.pricesByType?.[pt.id] ??
                        (pt.id === 'pt-purchase'
                          ? draft.purchasePrice
                          : pt.isDefault
                          ? draft.salePrice
                          : Math.round(draft.purchasePrice * (1 + pt.markupPct / 100)));
                      return (
                        <tr key={pt.id}>
                          <td>
                            <strong>{pt.name}</strong>
                            {pt.isDefault && <span className="badge-soft" style={{ marginLeft: 6 }}>По умолч.</span>}
                          </td>
                          <td className="td-muted">{pt.markupPct}%</td>
                          <td style={{ textAlign: 'right' }}>
                            <input
                              type="number"
                              min={0}
                              step={1}
                              style={{ width: 120, textAlign: 'right' }}
                              value={val}
                              onChange={(e) => {
                                const num = Math.max(0, Number(e.target.value) || 0);
                                const nextMap = { ...(draft.pricesByType ?? {}), [pt.id]: num };
                                setDraft({
                                  ...draft,
                                  salePrice: pt.isDefault ? num : draft.salePrice,
                                  pricesByType: nextMap,
                                });
                              }}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === 'lots' && (
              <div>
                <p className="td-muted" style={{ marginBottom: 12 }}>
                  Партии списания по методу <strong>FIFO</strong> (сначала списываются самые ранние поступления).
                </p>
                {itemLots.length === 0 ? (
                  <div className="empty-state">Партии поступления для этой позиции пока не сформированы.</div>
                ) : (
                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>№ поступления</th>
                          <th>Дата</th>
                          <th>Склад</th>
                          <th>Поставщик</th>
                          <th style={{ textAlign: 'right' }}>Было</th>
                          <th style={{ textAlign: 'right' }}>Остаток</th>
                          <th style={{ textAlign: 'right' }}>Цена закупки</th>
                        </tr>
                      </thead>
                      <tbody>
                        {itemLots.map((lot) => (
                          <tr key={lot.id}>
                            <td><strong>{lot.receiptNumber}</strong></td>
                            <td className="tabular-nums">{lot.date}</td>
                            <td>{lot.warehouse}</td>
                            <td>{lot.supplier}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>{formatQty(lot.initialQty)} {draft.unit}</td>
                            <td className="tabular-nums" style={{ textAlign: 'right', fontWeight: 600, color: lot.remainingQty > 0 ? '#15803d' : '#94a3b8' }}>
                              {formatQty(lot.remainingQty)} {draft.unit}
                            </td>
                            <td className="tabular-nums" style={{ textAlign: 'right' }}>{formatMoney(lot.purchasePrice)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="modal-footer">
            <div>
              {!isNew && onDelete && (
                <button
                  type="button"
                  className="btn-danger-outline"
                  onClick={() => onDelete(draft.id)}
                >
                  В корзину
                </button>
              )}
            </div>
            <div className="modal-footer-actions">
              <button type="button" className="btn-secondary" onClick={guard.close}>
                Отмена
              </button>
              <button type="submit" className="btn-primary" disabled={!guard.canSave}>
                Сохранить
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
