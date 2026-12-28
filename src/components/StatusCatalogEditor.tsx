import React, { useMemo, useState } from 'react';
import {
  StatusKind,
  deleteBlockReason,
  moveStatus,
  validateStatusLabel,
} from '../logic/statusCatalog';

export interface EditableStatus {
  id: string;
  label: string;
  color: string;
}

interface StatusCatalogEditorProps {
  title: string;
  hint?: string;
  kind: StatusKind;
  statuses: EditableStatus[];
  countFor: (id: string) => number;
  countText: (count: number) => string;
  onAdd: (label: string, color: string) => string | null;
  onUpdate: (id: string, label: string, color: string) => string | null;
  onReorder: (next: EditableStatus[]) => void;
  onDelete: (id: string, transferTo: string) => string | null;
}

export const StatusCatalogEditor: React.FC<StatusCatalogEditorProps> = ({
  title,
  hint,
  kind,
  statuses,
  countFor,
  countText,
  onAdd,
  onUpdate,
  onReorder,
  onDelete,
}) => {
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState('#2563eb');
  const [addError, setAddError] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editLabel, setEditLabel] = useState('');
  const [editColor, setEditColor] = useState('#2563eb');
  const [editError, setEditError] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [transferTo, setTransferTo] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const deleting = statuses.find((s) => s.id === deleteId) ?? null;
  const targets = useMemo(
    () => statuses.filter((s) => s.id !== deleteId),
    [statuses, deleteId]
  );

  const submitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateStatusLabel(statuses, newLabel) ?? onAdd(newLabel.trim(), newColor);
    if (err) {
      setAddError(err);
      return;
    }
    setAddError(null);
    setNewLabel('');
  };

  const startEdit = (s: EditableStatus) => {
    setEditingId(s.id);
    setEditLabel(s.label);
    setEditColor(s.color);
    setEditError(null);
  };

  const saveEdit = () => {
    if (!editingId) return;
    const err = validateStatusLabel(statuses, editLabel, editingId) ?? onUpdate(editingId, editLabel.trim(), editColor);
    if (err) {
      setEditError(err);
      return;
    }
    setEditingId(null);
    setEditError(null);
  };

  const openDelete = (id: string) => {
    const blocked = deleteBlockReason(kind, statuses, id);
    if (blocked) {
      setDeleteError(blocked);
      setDeleteId(id);
      setTransferTo('');
      return;
    }
    const fallback = statuses.find((s) => s.id !== id)?.id ?? '';
    setDeleteId(id);
    setTransferTo(fallback);
    setDeleteError(null);
  };

  const confirmDelete = () => {
    if (!deleteId) return;
    const blocked = deleteBlockReason(kind, statuses, deleteId);
    if (blocked) {
      setDeleteError(blocked);
      return;
    }
    if (!transferTo || transferTo === deleteId) {
      setDeleteError('Выберите статус, в который перевести документы');
      return;
    }
    const err = onDelete(deleteId, transferTo);
    if (err) {
      setDeleteError(err);
      return;
    }
    setDeleteId(null);
  };

  return (
    <div className="status-catalog">
      <div className="status-catalog-head">
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </div>

      <form className="settings-inline-form status-catalog-add" onSubmit={submitAdd}>
        <input
          type="color"
          className="color-picker-input"
          value={newColor}
          onChange={(e) => setNewColor(e.target.value)}
          aria-label="Цвет нового статуса"
        />
        <input
          type="text"
          placeholder="Название нового статуса..."
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          aria-label="Название нового статуса"
        />
        <button type="submit" className="btn-accent">
          + Добавить статус
        </button>
      </form>
      {addError && <p className="form-error-text">{addError}</p>}

      <div className="settings-list">
        <div className="settings-list-head">Порядок, цвет и название ({statuses.length})</div>
        {statuses.map((s, idx) => {
          const blocked = deleteBlockReason(kind, statuses, s.id);
          const count = countFor(s.id);
          return (
            <div key={s.id} className="settings-list-row status-catalog-row">
              {editingId === s.id ? (
                <div className="settings-edit-inline status-catalog-edit">
                  <input
                    type="color"
                    className="color-picker-input"
                    value={editColor}
                    onChange={(e) => setEditColor(e.target.value)}
                    aria-label="Цвет статуса"
                  />
                  <input
                    type="text"
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    aria-label="Название статуса"
                  />
                  <button type="button" className="btn-primary btn-xs" onClick={saveEdit}>
                    Сохранить
                  </button>
                  <button type="button" className="btn-secondary btn-xs" onClick={() => setEditingId(null)}>
                    Отмена
                  </button>
                  {editError && <p className="form-error-text">{editError}</p>}
                </div>
              ) : (
                <>
                  <div className="settings-status-cell">
                    <span className="settings-pos-num">{idx + 1}.</span>
                    <span className="status-dot" style={{ backgroundColor: s.color }} />
                    <span className="status-catalog-name">{s.label}</span>
                    <span className="status-catalog-count">{countText(count)}</span>
                  </div>
                  <div className="settings-row-actions status-catalog-actions">
                    <button
                      type="button"
                      className="icon-action-btn"
                      aria-label={'Поднять статус «' + s.label + '»'}
                      disabled={idx === 0}
                      onClick={() => onReorder(moveStatus(statuses, s.id, -1))}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="icon-action-btn"
                      aria-label={'Опустить статус «' + s.label + '»'}
                      disabled={idx === statuses.length - 1}
                      onClick={() => onReorder(moveStatus(statuses, s.id, 1))}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="icon-action-btn"
                      aria-label={'Переименовать статус «' + s.label + '»'}
                      onClick={() => startEdit(s)}
                    >
                      ✎
                    </button>
                    <button
                      type="button"
                      className="icon-action-btn danger"
                      aria-label={'Удалить статус «' + s.label + '»'}
                      title={blocked ?? 'Удалить статус'}
                      onClick={() => openDelete(s.id)}
                    >
                      ✕
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      {deleteId && deleting && (
        <div className="modal-backdrop status-delete-backdrop" onClick={() => setDeleteId(null)}>
          <div
            className="modal-card category-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="status-delete-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2 id="status-delete-title">Удалить статус?</h2>
              <button type="button" className="modal-close" onClick={() => setDeleteId(null)} aria-label="Закрыть">
                ✕
              </button>
            </div>
            <div className="modal-body">
              {deleteBlockReason(kind, statuses, deleteId) ? (
                <p className="form-error-text">{deleteBlockReason(kind, statuses, deleteId)}</p>
              ) : (
                <div className="category-delete-copy">
                  <p>
                    Статус <strong>«{deleting.label}»</strong> будет удалён.
                  </p>
                  <p>
                    Сейчас в нём {countText(countFor(deleteId))}. Записи и документы не удаляются — выберите, куда их перевести.
                  </p>
                  <label className="field-label">
                    Перевести в статус
                    <select value={transferTo} onChange={(e) => setTransferTo(e.target.value)}>
                      {targets.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {deleteError && !deleteBlockReason(kind, statuses, deleteId) && (
                <p className="form-error-text">{deleteError}</p>
              )}
            </div>
            <div className="modal-footer">
              <button type="button" className="btn-secondary" onClick={() => setDeleteId(null)}>
                Отмена
              </button>
              {!deleteBlockReason(kind, statuses, deleteId) && (
                <button type="button" className="btn-danger" onClick={confirmDelete}>
                  Удалить статус
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
