import { SettingsAddButton, SettingsIconButton, SettingsInput } from './SettingsControls';
import React, { useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import { useSettingsInlineEdit } from './settingsDraftContext';

export interface DirectoryRow {
  id: string;
  name: string;
  color?: string;
}

interface DirectoryEditorProps {
  title: string;
  hint?: string;
  items: DirectoryRow[];
  withColor?: boolean;
  countFor?: (item: DirectoryRow) => number;
  countText?: (count: number) => string;
  lockedIds?: string[];
  onAdd: (name: string, color: string) => string | null;
  onRename: (id: string, name: string, color: string) => string | null;
  onMove: (id: string, dir: -1 | 1) => void;
  onDelete: (id: string, transferTo: string) => string | null;
}

export const DirectoryEditor: React.FC<DirectoryEditorProps> = ({
  title,
  hint,
  items,
  withColor = false,
  countFor,
  countText,
  lockedIds = [],
  onAdd,
  onRename,
  onMove,
  onDelete,
}) => {
  const { ask, notify } = useConfirm();
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('#2563eb');
  const [addError, setAddError] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#2563eb');
  const [editError, setEditError] = useState('');

  const editing = items.find((item) => item.id === editingId);
  useSettingsInlineEdit({
    dirty: Boolean(editing && (editName !== editing.name || (withColor && editColor !== (editing.color ?? '#2563eb')))),
    valid: !editing || Boolean(editName.trim()),
    commit: () => {
      if (!editing) return true;
      const err = onRename(editing.id, editName.trim(), editColor);
      if (err) {
        setEditError(err);
        return false;
      }
      setEditingId(null);
      return true;
    },
    cancel: () => setEditingId(null),
  });

  const submitAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const err = onAdd(newName.trim(), newColor);
    if (err) {
      setAddError(err);
      return;
    }
    setAddError('');
    setNewName('');
  };

  const remove = async (item: DirectoryRow) => {
    if (lockedIds.includes(item.id)) {
      await ask({
        kind: 'blocked',
        title: 'Нельзя удалить «' + item.name + '»',
        description: 'Это системное значение. Его можно переименовать, но нельзя удалить.',
      });
      return;
    }
    const others = items.filter((x) => x.id !== item.id);
    if (others.length === 0) {
      await ask({
        kind: 'blocked',
        title: 'Нельзя удалить «' + item.name + '»',
        description: 'В справочнике должно остаться хотя бы одно значение.',
      });
      return;
    }
    const used = countFor ? countFor(item) : 0;
    let transfer = others[0]?.id ?? '';
    const answer = await ask({
      title: 'Удалить «' + item.name + '»?',
      description:
        used > 0
          ? 'Значение используется: ' + (countText ? countText(used) : String(used)) + '. Выберите, куда перенести связи.'
          : 'Значение будет удалено из справочника.',
      choice:
        used > 0
          ? {
              label: 'Перенести связи в',
              value: transfer,
              options: others.map((x) => ({ value: x.id, label: x.name })),
              required: true,
            }
          : undefined,
      onChoiceChange: (value) => {
        transfer = value;
      },
    });
    if (answer.result !== 'confirm') return;
    const target = answer.choice || transfer;
    const err = onDelete(item.id, target);
    if (err) notify(err, { tone: 'error' });
  };

  return (
    <section className="settings-card">
      <div className="settings-card-head">
        <h3>{title}</h3>
        {hint && <p>{hint}</p>}
      </div>
      <form className="settings-inline-form dir-add" onSubmit={submitAdd}>
        {withColor && (
          <SettingsInput type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} aria-label="Цвет нового значения" />
        )}
        <SettingsInput
          type="text"
          value={newName}
          placeholder="Новое значение"
          aria-label={'Добавить: ' + title}
          onChange={(e) => setNewName(e.target.value)}
        />
        <SettingsAddButton type="submit">Добавить</SettingsAddButton>
      </form>
      {addError && <div className="crm-field-error" role="alert">{addError}</div>}
      <ul className="dir-list">
        {items.map((item, index) => {
          const used = countFor ? countFor(item) : 0;
          const isEdit = editingId === item.id;
          return (
            <li key={item.id} className="dir-row">
              {isEdit ? (
                <>
                  {withColor && (
                    <SettingsInput type="color" value={editColor} onChange={(e) => setEditColor(e.target.value)} aria-label="Цвет" />
                  )}
                  <SettingsInput
                    type="text"
                    value={editName}
                    aria-label="Новое название"
                    onChange={(e) => setEditName(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => {
                      const err = onRename(item.id, editName.trim(), editColor);
                      if (err) setEditError(err);
                      else setEditingId(null);
                    }}
                  >
                    Готово
                  </button>
                  <button type="button" className="btn-outline" onClick={() => setEditingId(null)}>Отмена</button>
                  {editError && <span className="crm-field-error">{editError}</span>}
                </>
              ) : (
                <>
                  {withColor && <span className="dir-swatch" style={{ background: item.color ?? '#64748b' }} aria-hidden="true" />}
                  <span className="dir-name">{item.name}</span>
                  {countFor && <span className="dir-count">{countText ? countText(used) : used}</span>}
                  <span className="dir-actions">
                    <SettingsIconButton icon="up" label={'Выше: ' + item.name} disabled={index === 0} onClick={() => onMove(item.id, -1)} />
                    <SettingsIconButton icon="down" label={'Ниже: ' + item.name} disabled={index === items.length - 1} onClick={() => onMove(item.id, 1)} />
                    <button
                      type="button"
                      className="btn-outline"
                      onClick={() => {
                        setEditingId(item.id);
                        setEditName(item.name);
                        setEditColor(item.color ?? '#2563eb');
                        setEditError('');
                      }}
                    >
                      Изменить
                    </button>
                    <SettingsIconButton icon="delete" label={'Удалить: ' + item.name} onClick={() => void remove(item)} />
                  </span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export function moveItem<T extends { id: string | number }>(list: T[], id: string | number, dir: -1 | 1): T[] {
  const index = list.findIndex((item) => item.id === id);
  const next = index + dir;
  if (index < 0 || next < 0 || next >= list.length) return list;
  const copy = list.slice();
  const current = copy[index];
  const swap = copy[next];
  if (!current || !swap) return list;
  copy[index] = swap;
  copy[next] = current;
  return copy;
}

export function validateDirectoryName(items: DirectoryRow[], name: string, exceptId?: string): string | null {
  const value = name.trim();
  if (!value) return 'Введите название.';
  if (value.length > 80) return 'Название не длиннее 80 символов.';
  const dup = items.some((item) => item.id !== exceptId && item.name.trim().toLowerCase() === value.toLowerCase());
  if (dup) return 'Такое значение уже есть.';
  return null;
}
