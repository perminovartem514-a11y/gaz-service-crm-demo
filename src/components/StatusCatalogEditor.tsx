import React, { useMemo, useState } from 'react';
import { useSettingsInlineEdit } from './settingsDraftContext';
import { ConfirmDialog, useConfirm } from './ConfirmDialog';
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
  const { trackUndo, notify } = useConfirm();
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

  const originalEditing = statuses.find((s) => s.id === editingId);
  const settingsDraft = useSettingsInlineEdit({
    dirty: Boolean(originalEditing && (editLabel !== originalEditing.label || editColor !== originalEditing.color)),
    valid: !originalEditing || !validateStatusLabel(statuses, editLabel, originalEditing.id),
    commit: () => {
      if (!editingId) return true;
      const err = validateStatusLabel(statuses, editLabel, editingId) ?? onUpdate(editingId, editLabel.trim(), editColor);
      if (err) { setEditError(err); return false; }
      setEditingId(null);
      return true;
    },
    cancel: () => setEditingId(null),
  });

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
        <input data-field="statusNew"
          type="text"
          placeholder="Название нового статуса..."
          value={newLabel}
          onChange={(e) => setNewLabel(e.target.value)}
          aria-label="Название нового статуса"
        />
        <button type="submit" className="btn-accent" disabled={Boolean(validateStatusLabel(statuses, newLabel))}>
          + Добавить статус
        </button>
      </form>
{(addError || (newLabel.length > 0 && validateStatusLabel(statuses, newLabel))) && <p className="crm-field-error" role="alert">{addError || validateStatusLabel(statuses, newLabel)}</p>}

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
                  <input data-field="statusEdit"
                    type="text"
                    value={editLabel}
                    onChange={(e) => setEditLabel(e.target.value)}
                    aria-label="Название статуса"
                  />
                  <button type="button" className="btn-primary btn-xs" disabled={!editLabel.trim() || Boolean(validateStatusLabel(statuses, editLabel, s.id)) || (editLabel === s.label && editColor === s.color)} onClick={saveEdit}>
                    Сохранить
                  </button>
                  <button type="button" className="btn-secondary btn-xs" onClick={() => setEditingId(null)}>
                    Отмена
                  </button>
                  {(editError || validateStatusLabel(statuses, editLabel, s.id)) && <p className="crm-field-error" role="alert">{editError || validateStatusLabel(statuses, editLabel, s.id)}</p>}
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
        <ConfirmDialog
          kind={deleteBlockReason(kind, statuses, deleteId) ? 'blocked' : 'delete'}
          title={deleteBlockReason(kind, statuses, deleteId)
            ? 'Нельзя удалить статус «' + deleting.label + '»'
            : 'Удалить статус «' + deleting.label + '»?'}
          description={deleteBlockReason(kind, statuses, deleteId) ?? (
            'Сейчас в нём ' + countText(countFor(deleteId)) + '. Записи и документы не удаляются — выберите статус, в который их перевести. Если в новом статусе меняется списание со склада, остатки будут пересчитаны.'
          )}
          choice={deleteBlockReason(kind, statuses, deleteId) ? undefined : {
            label: 'Перевести в статус',
            value: transferTo,
            required: true,
            options: targets.map((st) => ({ value: st.id, label: st.label })),
          }}
          onResolve={(result, choice) => {
            if (result !== 'confirm') {
              setDeleteId(null);
              return;
            }
            const target = choice || transferTo;
            const blocked = deleteBlockReason(kind, statuses, deleteId);
            if (blocked || !target || target === deleteId) {
              notify(blocked ?? 'Выберите статус, в который перевести документы', { tone: 'error' });
              setDeleteId(null);
              return;
            }
            trackUndo('Удалено: статус «' + deleting.label + '»');
            const err = onDelete(deleteId, target);
            if (err) notify(err, { tone: 'error' });
            setDeleteId(null);
          }}
        />
      )}
    </div>
  );
};
