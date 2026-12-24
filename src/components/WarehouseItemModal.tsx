import React, { useEffect, useState } from 'react';
import {
  ItemType,
  TAX_SYSTEMS,
  TaxSystem,
  UNIT_TYPES,
  UnitType,
  WarehouseItem,
} from '../types';
import { clampNonNegative, roundMoney, roundQty } from '../logic/math';

interface WarehouseItemModalProps {
  open: boolean;
  item: WarehouseItem | null;
  isNew: boolean;
  onClose: () => void;
  onSave: (item: WarehouseItem) => void;
  onDelete?: (itemId: string) => void;
}

export const WarehouseItemModal: React.FC<WarehouseItemModalProps> = ({
  open,
  item,
  isNew,
  onClose,
  onSave,
  onDelete,
}) => {
  const [draft, setDraft] = useState<WarehouseItem | null>(item);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open && item) {
      setDraft({ ...item });
      setConfirmDelete(false);
      setFormError(null);
    }
  }, [open, item]);

  if (!open || !draft) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.name.trim()) {
      setFormError('Не сохранено: укажите название позиции.');
      return;
    }
    setFormError(null);
    onSave({
      ...draft,
      name: draft.name.trim(),
      oem: draft.oem.trim(),
      category: draft.category.trim() || 'Запчасти',
      manufacturer: draft.manufacturer.trim() || '—',
      warehouse: draft.warehouse.trim() || 'Основной склад',
      barcode: draft.barcode.trim(),
      minStock: roundQty(clampNonNegative(draft.minStock)),
      stockQty: roundQty(clampNonNegative(draft.stockQty)),
      purchasePrice: roundMoney(clampNonNegative(draft.purchasePrice)),
      salePrice: roundMoney(clampNonNegative(draft.salePrice)),
    });
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card modal-wide"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={isNew ? 'Новый товар' : draft.name}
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
        <div className="modal-header">
          <h2>{isNew ? 'Новая позиция склада' : draft.name}</h2>
        </div>

        {formError && (
          <div className="error-banner modal-error" role="alert">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="modal-form" noValidate>
          <div className="form-grid-2">
            <label className="form-field">
              <span>Название *</span>
              <input
                type="text"
                required
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                placeholder='Например: "Крестовина ШРУСа (ГАЗ 33027)"'
              />
            </label>
            <label className="form-field">
              <span>Номер детали (OEM)</span>
              <input
                type="text"
                value={draft.oem}
                onChange={(e) => setDraft({ ...draft, oem: e.target.value })}
                placeholder="DEMO-FJ-2201"
              />
            </label>
          </div>

          <div className="form-grid-2">
            <label className="form-field">
              <span>Категория</span>
              <input
                type="text"
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                placeholder="Масла и жидкости / Фильтры / Тормозная система"
              />
            </label>
            <label className="form-field">
              <span>Производитель</span>
              <input
                type="text"
                value={draft.manufacturer}
                onChange={(e) => setDraft({ ...draft, manufacturer: e.target.value })}
                placeholder="DemoDrive / ГАЗ-Демо"
              />
            </label>
          </div>

          <div className="form-grid-3">
            <label className="form-field">
              <span>Ед. измерения</span>
              <select
                value={draft.unit}
                onChange={(e) => setDraft({ ...draft, unit: e.target.value as UnitType })}
              >
                {UNIT_TYPES.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Тип</span>
              <select
                value={draft.type}
                onChange={(e) => setDraft({ ...draft, type: e.target.value as ItemType })}
              >
                <option value="product">Товар</option>
                <option value="consumable">Расходник</option>
              </select>
            </label>
            <label className="form-field">
              <span>Штрихкод</span>
              <input
                type="text"
                value={draft.barcode}
                onChange={(e) => setDraft({ ...draft, barcode: e.target.value })}
                placeholder="4600000000000"
              />
            </label>
          </div>

          <div className="form-grid-3">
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
            <label className="form-field">
              <span>Текущий остаток ({draft.unit})</span>
              <input
                type="number"
                step="any"
                min={0}
                value={draft.stockQty}
                onChange={(e) =>
                  setDraft({ ...draft, stockQty: clampNonNegative(Number(e.target.value)) })
                }
              />
            </label>
            <label className="form-field">
              <span>Мин. остаток ({draft.unit})</span>
              <input
                type="number"
                step="any"
                min={0}
                value={draft.minStock}
                onChange={(e) =>
                  setDraft({ ...draft, minStock: clampNonNegative(Number(e.target.value)) })
                }
              />
            </label>
          </div>

          <div className="form-grid-3">
            <label className="form-field">
              <span>Цена закупки, ₽</span>
              <input
                type="number"
                step="any"
                min={0}
                value={draft.purchasePrice}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    purchasePrice: clampNonNegative(Number(e.target.value)),
                  })
                }
              />
            </label>
            <label className="form-field">
              <span>Цена продажи, ₽</span>
              <input
                type="number"
                step="any"
                min={0}
                value={draft.salePrice}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    salePrice: clampNonNegative(Number(e.target.value)),
                  })
                }
              />
            </label>
            <label className="form-field">
              <span>Склад</span>
              <input
                type="text"
                value={draft.warehouse}
                onChange={(e) => setDraft({ ...draft, warehouse: e.target.value })}
              />
            </label>
          </div>

          <div className="toggle-row">
            <label className="toggle-switch">
              <input
                type="checkbox"
                checked={draft.quickAccess}
                onChange={(e) => setDraft({ ...draft, quickAccess: e.target.checked })}
              />
              <span>Быстрый доступ в заказ-наряде</span>
            </label>
            <label className="toggle-switch">
              <input
                type="checkbox"
                checked={draft.marked}
                onChange={(e) => setDraft({ ...draft, marked: e.target.checked })}
              />
              <span>Маркированный товар</span>
            </label>
          </div>

          <div className="modal-footer">
            <div>
              {!isNew && onDelete && (
                !confirmDelete ? (
                  <button
                    type="button"
                    className="btn-danger-outline"
                    onClick={() => setConfirmDelete(true)}
                  >
                    Удалить
                  </button>
                ) : (
                  <div className="confirm-inline">
                    <span>Удалить позицию?</span>
                    <button
                      type="button"
                      className="btn-danger btn-sm"
                      onClick={() => onDelete(draft.id)}
                    >
                      Да
                    </button>
                    <button
                      type="button"
                      className="btn-outline btn-sm"
                      onClick={() => setConfirmDelete(false)}
                    >
                      Нет
                    </button>
                  </div>
                )
              )}
            </div>
            <div className="modal-footer-right">
              <button type="button" className="btn-outline" onClick={onClose}>
                Закрыть
              </button>
              <button type="submit" className="btn-coral">
                Сохранить
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
