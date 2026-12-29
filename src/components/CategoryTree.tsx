import { SettingsIconButton, SettingsInput } from './SettingsControls';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useUnsavedChanges } from './useUnsavedChanges';
import { ConfirmDialog, useConfirm } from './ConfirmDialog';
import {
  UNCATEGORIZED,
  buildCategoryTree,
  flattenCategoryTree,
  isSystemCategory,
  leafCategoryName,
} from '../logic/categories';

export interface CategoryDeleteInfo {
  itemCount: number;
  childCount: number;
  destinationLabel: string;
}

interface CategoryTreeProps {
  title: string;
  allLabel: string;
  categories: string[];
  selected: string;
  totalCount: number;
  countFor: (path: string) => number;
  itemNoun: [string, string, string];
  onSelect: (path: string) => void;
  onAdd: (name: string, parentPath: string | null) => string | null;
  onRename: (path: string, newName: string) => string | null;
  onDelete: (path: string) => string | null;
  describeDelete: (path: string) => CategoryDeleteInfo | { error: string };
}

type DialogMode =
  | { kind: 'rename'; path: string }
  | { kind: 'add'; parentPath: string | null }
  | { kind: 'delete'; path: string };

function pluralRu(n: number, forms: [string, string, string]): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

export const CategoryTree: React.FC<CategoryTreeProps> = ({
  title,
  allLabel,
  categories,
  selected,
  totalCount,
  countFor,
  itemNoun,
  onSelect,
  onAdd,
  onRename,
  onDelete,
  describeDelete,
}) => {
  const tree = useMemo(() => flattenCategoryTree(buildCategoryTree(categories)), [categories]);
  const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(null);
  const { trackUndo, notify } = useConfirm();
  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [draftName, setDraftName] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const pressTimer = useRef<number | null>(null);
  const pressStart = useRef<{ x: number; y: number } | null>(null);
  const longPressed = useRef(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const closeMenu = () => setMenu(null);

  useEffect(() => {
    if (!menu) return;
    const onDoc = (e: MouseEvent) => {
      if (menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) return;
      closeMenu();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    const onScroll = () => closeMenu();
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [menu]);

  const openMenuAt = (path: string, x: number, y: number) => {
    const width = 240;
    const height = 168;
    const left = Math.max(8, Math.min(x, window.innerWidth - width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - height - 8));
    setMenu({ path, x: left, y: top });
  };

  const openMenuForRow = (path: string, row: HTMLElement) => {
    const rect = row.getBoundingClientRect();
    const width = 240;
    const beside = rect.right + 6;
    if (beside + width <= window.innerWidth - 8) {
      openMenuAt(path, beside, rect.top);
      return;
    }
    openMenuAt(path, Math.max(8, rect.left + 8), rect.bottom + 4);
  };

  const clearPress = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
    pressStart.current = null;
  };

  const openRename = (path: string) => {
    closeMenu();
    setDraftName(leafCategoryName(path));
    setFormError(null);
    setDialog({ kind: 'rename', path });
  };

  const openAdd = (parentPath: string | null) => {
    closeMenu();
    setDraftName('');
    setFormError(null);
    setDialog({ kind: 'add', parentPath });
  };

  const openDelete = (path: string) => {
    closeMenu();
    setFormError(null);
    setDialog({ kind: 'delete', path });
  };

  const submitDialog = () => {
    if (!dialog) return;
    if (dialog.kind === 'rename') {
      const err = onRename(dialog.path, draftName);
      if (err) {
        setFormError(err);
        return;
      }
      setDialog(null);
      return;
    }
    if (dialog.kind === 'add') {
      const err = onAdd(draftName, dialog.parentPath);
      if (err) {
        setFormError(err);
        return;
      }
      setDialog(null);
      return;
    }
    const err = onDelete(dialog.path);
    if (err) {
      setFormError(err);
      return;
    }
    setDialog(null);
  };

  const deleteInfo =
    dialog?.kind === 'delete' ? describeDelete(dialog.path) : null;

    const guard = useUnsavedChanges({
    id: 'category-tree',
    open: Boolean(dialog && dialog.kind !== 'delete'),
    session: dialog ? JSON.stringify(dialog) : null,
    name: dialog?.kind === 'rename' ? 'Категория «' + leafCategoryName(dialog.path) + '»' : 'Новая категория',
    value: draftName,
    initial: dialog?.kind === 'rename' ? leafCategoryName(dialog.path) : '',
    errors: { category: !draftName.trim() ? 'Укажите название категории.' : formError },
    save: () => {
      if (!dialog || dialog.kind === 'delete') return false;
      const err = dialog.kind === 'rename' ? onRename(dialog.path, draftName) : onAdd(draftName, dialog.parentPath);
      if (err) { setFormError(err); return false; }
      setDialog(null);
      return true;
    },
    close: () => setDialog(null),
  });

  return (
    <aside className="folder-tree-panel" aria-label={title}>
      <div className="folder-tree-title">{title}</div>
      <button
        type="button"
        className={'folder-tree-item ' + (selected === 'all' ? 'active' : '')}
        onClick={() => onSelect('all')}
      >
        <span className="folder-tree-label">📁 {allLabel}</span>
        <span className="folder-count">{totalCount}</span>
      </button>

      {tree.map((node) => {
        const system = isSystemCategory(node.path);
        return (
          <div
            key={node.path}
            className={
              'folder-tree-row' +
              (selected === node.path ? ' active' : '') +
              (menu?.path === node.path ? ' menu-open' : '')
            }
            style={{ paddingLeft: node.depth * 14 }}
            onContextMenu={(e) => {
              e.preventDefault();
              openMenuForRow(node.path, e.currentTarget);
            }}
            onPointerDown={(e) => {
              if (e.pointerType === 'mouse') return;
              longPressed.current = false;
              pressStart.current = { x: e.clientX, y: e.clientY };
              pressTimer.current = window.setTimeout(() => {
                longPressed.current = true;
                openMenuForRow(node.path, e.currentTarget);
              }, 480);
            }}
            onPointerMove={(e) => {
              if (!pressStart.current) return;
              const dx = e.clientX - pressStart.current.x;
              const dy = e.clientY - pressStart.current.y;
              if (dx * dx + dy * dy > 100) clearPress();
            }}
            onPointerUp={clearPress}
            onPointerCancel={clearPress}
            onPointerLeave={clearPress}
          >
            <button
              type="button"
              className={'folder-tree-item folder-tree-select ' + (selected === node.path ? 'active' : '')}
              onClick={() => {
                if (longPressed.current) {
                  longPressed.current = false;
                  return;
                }
                onSelect(node.path);
              }}
            >
              <span className="folder-tree-label">
                {node.depth > 0 ? '↳ ' : '📂 '}
                {node.name}
              </span>
              <span className="folder-count">{countFor(node.path)}</span>
            </button>
            <button
              type="button"
              className="folder-tree-more"
              aria-label={'Действия с категорией «' + node.name + '»'}
              aria-haspopup="menu"
              onClick={(e) => {
                e.stopPropagation();
                const row = e.currentTarget.closest('.folder-tree-row');
                if (row instanceof HTMLElement) openMenuForRow(node.path, row);
              }}
            >
              ⋯
            </button>
            {system && <span className="sr-only">Системная категория</span>}
          </div>
        );
      })}

      <button type="button" className="folder-tree-add" onClick={() => openAdd(null)}>
        + Добавить категорию
      </button>

      {menu && (
        <div
          ref={menuRef}
          className="category-context-menu"
          role="menu"
          style={{ left: menu.x, top: menu.y }}
        >
          <div className="category-context-title">{leafCategoryName(menu.path)}</div>
          <button
            type="button"
            role="menuitem"
            disabled={isSystemCategory(menu.path)}
            onClick={() => openRename(menu.path)}
          >
            Переименовать
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={isSystemCategory(menu.path)}
            onClick={() => openAdd(menu.path)}
          >
            Добавить подкатегорию
          </button>
          <button
            type="button"
            role="menuitem"
            className="danger"
            disabled={isSystemCategory(menu.path)}
            onClick={() => openDelete(menu.path)}
          >
            Удалить
          </button>
          {isSystemCategory(menu.path) && (
            <div className="category-context-note">Системную категорию нельзя изменить</div>
          )}
        </div>
      )}

      {dialog && dialog.kind === 'delete' && (
        <ConfirmDialog
          kind={deleteInfo && 'error' in deleteInfo ? 'blocked' : 'delete'}
          title={deleteInfo && 'error' in deleteInfo
            ? 'Нельзя удалить категорию «' + leafCategoryName(dialog.path) + '»'
            : 'Удалить категорию «' + leafCategoryName(dialog.path) + '»?'}
          description={deleteInfo && 'error' in deleteInfo ? deleteInfo.error : deleteInfo ? (
            <>
              <p>Внутри {deleteInfo.itemCount} {pluralRu(deleteInfo.itemCount, itemNoun)}. Позиции не удаляются — они перейдут в «{deleteInfo.destinationLabel}».</p>
              {deleteInfo.childCount > 0 && (
                <p>Подкатегорий: {deleteInfo.childCount}. Они поднимутся на уровень выше и сохранят свои позиции.</p>
              )}
            </>
          ) : null}
          onResolve={(result) => {
            if (result === 'confirm' && dialog.kind === 'delete') {
              trackUndo('Удалено: категория «' + leafCategoryName(dialog.path) + '»');
              const err = onDelete(dialog.path);
              if (err) notify(err, { tone: 'error' });
            }
            setDialog(null);
          }}
        />
      )}

      {dialog && dialog.kind !== 'delete' && (
        <div className="modal-backdrop" {...guard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) guard.close(); }}>
          <div
            className="modal-card category-dialog settings-controls"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header">
              <h2>
                {dialog.kind === 'rename'
                  ? 'Переименовать категорию'
                  : dialog.parentPath
                    ? 'Новая подкатегория'
                    : 'Новая категория'}
              </h2>
              <SettingsIconButton icon="close" label="Закрыть" onClick={guard.close} />
            </div>
            <div className="modal-body">
                <label className="field-label">
                  {dialog.kind === 'add' && dialog.parentPath
                    ? 'Название подкатегории в «' + leafCategoryName(dialog.parentPath) + '»'
                    : 'Название категории'}
                  <SettingsInput data-field="category"
                    type="text"
                    value={draftName}
                    autoFocus
                    placeholder="Например: Подвеска"
                    onChange={(e) => {
                      setDraftName(e.target.value);
                      setFormError(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void guard.save();
                      }
                    }}
                  />
                </label>
              {formError && <p className="form-error-text">{formError}</p>}
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={guard.close}>
                  Отмена
                </button>
                  <button disabled={!guard.canSave} type="button" className="btn-primary" onClick={() => void guard.save()}>
                    Сохранить
                  </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </aside>
  );
};

export { UNCATEGORIZED };
