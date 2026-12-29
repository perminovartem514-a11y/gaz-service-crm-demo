import { SettingsIconButton, SettingsInput } from './SettingsControls';
import React, { useMemo, useState } from 'react';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useConfirm } from './ConfirmDialog';
import {
  ClientRecord,
  CrmTask,
  StaffMember,
  TASK_BOARD_COLUMNS,
  TASK_PRIORITY_LABELS,
  TaskBoardColumn,
  TaskBoardSettings,
  TaskPriority,
  WorkOrder,
  makeId,
} from '../types';
import {
  filterTasksSplus,
  getTaskBoardColumn,
  moveTaskToBoardColumn,
  nowLocalIso,
  todayIso,
} from '../logic/tasks';
import { DateRangePresets, RuDateInput } from './RuDateFields';

interface TasksTabProps {
  tasks: CrmTask[];
  staff: StaffMember[];
  workOrders: WorkOrder[];
  clients: ClientRecord[];
  taskSettings: TaskBoardSettings;
  onSaveTask: (task: CrmTask, isNew: boolean) => void;
  onDeleteTask: (taskId: string) => void | Promise<boolean>;
  onUpdateTaskSettings: (next: TaskBoardSettings) => void;
  onOpenWorkOrder?: (wo: WorkOrder) => void;
}

export const TasksTab: React.FC<TasksTabProps> = ({
  tasks,
  staff,
  workOrders,
  clients,
  taskSettings,
  onSaveTask,
  onDeleteTask,
  onUpdateTaskSettings,
  onOpenWorkOrder,
}) => {
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [search, setSearch] = useState('');
  const [taskType, setTaskType] = useState<string>('all');
  const [responsibleId, setResponsibleId] = useState<string>('all');
  const [assigneeId, setAssigneeId] = useState<string>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [myOnly, setMyOnly] = useState(false);

  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<TaskBoardColumn, boolean>>({
    overdue: true,
    todo: true,
    done: true,
    cancelled: true,
  });

  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<{ data: CrmTask; isNew: boolean } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'types' | 'templates' | 'messages'>('types');
  const [newSettingText, setNewSettingText] = useState('');

  const today = todayIso();
  const currentUserId = staff[0]?.id ?? '';

  const ctx = useMemo(() => {
    const orderNumbers: Record<string, string> = {};
    const orderPlates: Record<string, string> = {};
    const orderVins: Record<string, string> = {};
    for (const wo of workOrders) {
      orderNumbers[wo.id] = wo.number;
      orderPlates[wo.id] = wo.vehiclePlate;
      orderVins[wo.id] = wo.vehicleVin;
    }
    const clientNames: Record<string, string> = {};
    const clientPhones: Record<string, string> = {};
    for (const c of clients) {
      clientNames[c.id] = c.name;
      clientPhones[c.id] = c.phone;
    }
    return { orderNumbers, orderPlates, orderVins, clientNames, clientPhones };
  }, [workOrders, clients]);

  const filtered = useMemo(
    () =>
      filterTasksSplus(
        tasks,
        {
          search,
          taskType,
          responsibleId,
          assigneeId,
          dateFrom,
          dateTo,
          myOnly,
          currentUserId,
        },
        ctx
      ),
    [tasks, search, taskType, responsibleId, assigneeId, dateFrom, dateTo, myOnly, currentUserId, ctx]
  );

  const byColumn = useMemo(() => {
    const map: Record<TaskBoardColumn, CrmTask[]> = {
      overdue: [],
      todo: [],
      done: [],
      cancelled: [],
    };
    for (const t of filtered) {
      map[getTaskBoardColumn(t, today)].push(t);
    }
    return map;
  }, [filtered, today]);

  const openNewTask = (defaultCol: TaskBoardColumn = 'todo') => {
    const defStaff = staff[0];
    const base: CrmTask = {
      id: makeId('tsk'),
      title: '',
      details: '',
      taskType: taskSettings.types[0] ?? 'Общая',
      responsibleId: defStaff?.id ?? '',
      responsibleName: defStaff?.name ?? '',
      assigneeId: defStaff?.id ?? '',
      assigneeName: defStaff?.name ?? '',
      status: defaultCol === 'done' ? 'Выполнена' : 'Новая',
      done: defaultCol === 'done',
      cancelled: defaultCol === 'cancelled',
      priority: 'normal',
      dueDate: today,
      createdAt: nowLocalIso(),
    };
    setEditingTask({ data: base, isNew: true });
  };

  const handleDropToCol = (col: TaskBoardColumn) => {
    if (!draggingId) return;
    const target = tasks.find((t) => t.id === draggingId);
    setDraggingId(null);
    if (!target) return;
    const updated = moveTaskToBoardColumn(target, col, today);
    onSaveTask(updated, false);
  };

  const addSettingItem = () => {
    const val = newSettingText.trim();
    if (!val) return;
    onUpdateTaskSettings({
      ...taskSettings,
      [settingsTab]: [...taskSettings[settingsTab], val],
    });
    setNewSettingText('');
  };

    const { ask: askTaskDelete, confirm: confirmTaskDelete, trackUndo: trackTaskUndo } = useConfirm();

    const guard = useUnsavedChanges({
    id: 'task',
    open: Boolean(editingTask),
    session: editingTask?.data.id,
    name: editingTask ? (editingTask.isNew ? 'Новая задача' : tasks.find((t) => t.id === editingTask.data.id)?.title || editingTask.data.title || 'Задача') : '',
    value: editingTask?.data ?? null,
    errors: editingTask ? {title: !editingTask.data.title.trim() && 'Укажите название задачи.',} : {},
    save: () => {
      if (!editingTask) return false;
      onSaveTask(editingTask.data, editingTask.isNew);
      setEditingTask(null);
      return true;
    },
    close: () => setEditingTask(null),
  });

    const taskSettingsGuard = useUnsavedChanges({
    id: 'task-settings',
    open: settingsOpen,
    name: 'Настройки задачника',
    value: newSettingText,
    initial: '',
    errors: {
      newSetting: taskSettings[settingsTab].includes(newSettingText.trim()) ? 'Такой пункт уже есть в списке.' : '',
    },
    save: () => {
      if (!newSettingText.trim()) return false;
      addSettingItem();
      return true;
    },
    close: () => { setNewSettingText(''); setSettingsOpen(false); },
  });

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Задачи</h1>
          <p>Канбан задач сервиса с двусторонней синхронизацией с заказ-нарядами</p>
        </div>
        <div className="header-actions-inline">
          <div className="view-switcher">
            <button
              type="button"
              className={'view-btn ' + (viewMode === 'board' ? 'active' : '')}
              onClick={() => setViewMode('board')}
            >
              Доска
            </button>
            <button
              type="button"
              className={'view-btn ' + (viewMode === 'list' ? 'active' : '')}
              onClick={() => setViewMode('list')}
            >
              Список
            </button>
          </div>
          <button
            type="button"
            className={'btn-outline ' + (myOnly ? 'btn-active-tint' : '')}
            onClick={() => setMyOnly((v) => !v)}
          >
            Мои задачи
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
                {TASK_BOARD_COLUMNS.map((c) => (
                  <label key={c.id} className="col-picker-item">
                    <input
                      type="checkbox"
                      checked={visibleCols[c.id]}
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
          <button
            type="button"
            className="btn-outline"
            title="Настройки задачника"
            onClick={() => setSettingsOpen(true)}
          >
            ⚙ Настройки
          </button>
          <button type="button" className="btn-primary" onClick={() => openNewTask('todo')}>
            + Добавить задачу
          </button>
        </div>
      </div>

      <div className="filter-bar">
        <input
          type="text"
          className="filter-search"
          placeholder="Поиск: формулировка, детали, клиент, госномер, VIN, телефон..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="post-select"
          value={taskType}
          onChange={(e) => setTaskType(e.target.value)}
        >
          <option value="all">Все типы</option>
          {taskSettings.types.map((tp) => (
            <option key={tp} value={tp}>
              {tp}
            </option>
          ))}
        </select>
        <select
          className="post-select"
          value={responsibleId}
          onChange={(e) => setResponsibleId(e.target.value)}
        >
          <option value="all">Все ответственные</option>
          {staff
            .filter((s) => !s.deleted)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
        <select
          className="post-select"
          value={assigneeId}
          onChange={(e) => setAssigneeId(e.target.value)}
        >
          <option value="all">Все исполнители</option>
          {staff
            .filter((s) => !s.deleted)
            .map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
        </select>
        <RuDateInput

          className="date-input-sm"
          value={dateFrom}
          onChange={(e) => setDateFrom(e.target.value)}
          aria-label="Срок с"
        />
        <RuDateInput

          className="date-input-sm"
          value={dateTo}
          onChange={(e) => setDateTo(e.target.value)}
          aria-label="Срок по"
        />
          <DateRangePresets from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
      </div>

      {viewMode === 'board' ? (
        <div className="tasks-kanban-grid">
          {TASK_BOARD_COLUMNS.filter((c) => visibleCols[c.id]).map((col) => {
            const colTasks = byColumn[col.id];
            return (
              <div
                key={col.id}
                className="task-kanban-col"
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => handleDropToCol(col.id)}
              >
                <div className="task-kanban-head" style={{ borderTopColor: col.color }}>
                  <span className="task-kanban-title">{col.label}</span>
                  <span className="task-kanban-count">{colTasks.length}</span>
                </div>
                <div className="task-kanban-body">
                  {colTasks.map((t) => {
                    const linkedWo = t.workOrderId
                      ? workOrders.find((w) => w.id === t.workOrderId)
                      : undefined;
                    return (
                      <div
                        key={t.id}
                        draggable
                        onDragStart={() => setDraggingId(t.id)}
                        onDragEnd={() => setDraggingId(null)}
                        className="task-card"
                      >
                        <div className="task-card-top">
                          <span className="task-type-chip">{t.taskType || 'Общая'}</span>
                          <span className={'prio-chip prio-' + t.priority}>
                            {TASK_PRIORITY_LABELS[t.priority]}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="task-card-title-btn"
                          onClick={() => setEditingTask({ data: { ...t }, isNew: false })}
                        >
                          {t.title}
                        </button>
                        {t.details && <p className="task-card-details">{t.details}</p>}
                        <div className="task-card-meta">
                          <span>Исполнитель: {t.assigneeName || '—'}</span>
                          {t.dueDate && <span className="mono">Срок: {t.dueDate}</span>}
                          {(t.clientName || t.vehiclePlate) && (
                            <span>
                              {t.clientName}
                              {t.vehiclePlate ? ' · ' + t.vehiclePlate : ''}
                            </span>
                          )}
                        </div>
                        <div className="task-card-footer">
                          {linkedWo && onOpenWorkOrder ? (
                            <button
                              type="button"
                              className="btn-xs-outline"
                              onClick={() => onOpenWorkOrder(linkedWo)}
                            >
                              ЗН №{linkedWo.number}
                            </button>
                          ) : (
                            <span />
                          )}
                          <select
                            className="task-status-select"
                            aria-label="Переместить задачу"
                            value={col.id}
                            onChange={(e) =>
                              onSaveTask(
                                moveTaskToBoardColumn(
                                  t,
                                  e.target.value as TaskBoardColumn,
                                  today
                                ),
                                false
                              )
                            }
                          >
                            {TASK_BOARD_COLUMNS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    );
                  })}
                  {colTasks.length === 0 && <div className="task-col-empty">Нет задач</div>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Формулировка</th>
                <th>Тип</th>
                <th>Колонка</th>
                <th>Исполнитель</th>
                <th>Клиент / ЗН</th>
                <th>Срок</th>
                <th className="num">Действия</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((t) => {
                const colId = getTaskBoardColumn(t, today);
                const colMeta = TASK_BOARD_COLUMNS.find((c) => c.id === colId)!;
                return (
                  <tr key={t.id}>
                    <td className="font-medium">{t.title}</td>
                    <td>{t.taskType || 'Общая'}</td>
                    <td>
                      <span
                        className="badge-pill"
                        style={{ backgroundColor: colMeta.color + '18', color: colMeta.color }}
                      >
                        {colMeta.label}
                      </span>
                    </td>
                    <td>{t.assigneeName || '—'}</td>
                    <td>
                      {t.clientName || '—'}
                      {t.workOrderNumber ? ' (ЗН №' + t.workOrderNumber + ')' : ''}
                    </td>
                    <td className="mono">{t.dueDate || '—'}</td>
                    <td className="num row-actions-cell">
                      <button
                        type="button"
                        className="icon-btn-sm"
                        onClick={() => setEditingTask({ data: { ...t }, isNew: false })}
                      >
                        ✎
                      </button>
                      <button
                        type="button"
                        className="icon-btn-sm danger"
                        onClick={() => onDeleteTask(t.id)}
                      >
                        ✕
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="table-footer-bar">
            <span>Всего: {filtered.length} задач</span>
          </div>
        </div>
      )}

      {editingTask && (
        <div className="modal-backdrop" {...guard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) guard.close(); }}>
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingTask.isNew ? 'Новая задача' : 'Редактировать задачу'}</h2>
              <button type="button" className="modal-close" onClick={guard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <label className="field-label">
                Формулировка задачи
                <input data-field="title"
                  type="text"
                  value={editingTask.data.title}
                  placeholder="Например: Позвонить клиенту по готовности"
                  onChange={(e) =>
                    setEditingTask({
                      ...editingTask,
                      data: { ...editingTask.data, title: e.target.value },
                    })
                  }
                />
              </label>
              {taskSettings.templates.length > 0 && (
                <div className="template-chips">
                  {taskSettings.templates.map((tpl) => (
                    <button
                      key={tpl}
                      type="button"
                      className="btn-xs-outline"
                      onClick={() =>
                        setEditingTask({
                          ...editingTask,
                          data: { ...editingTask.data, title: tpl },
                        })
                      }
                    >
                      {tpl}
                    </button>
                  ))}
                </div>
              )}
              <label className="field-label">
                Детали
                <textarea
                  rows={2}
                  value={editingTask.data.details ?? ''}
                  onChange={(e) =>
                    setEditingTask({
                      ...editingTask,
                      data: { ...editingTask.data, details: e.target.value },
                    })
                  }
                />
              </label>
              <div className="form-grid-3">
                <label className="field-label">
                  Тип задачи
                  <select
                    value={editingTask.data.taskType ?? 'Общая'}
                    onChange={(e) =>
                      setEditingTask({
                        ...editingTask,
                        data: { ...editingTask.data, taskType: e.target.value },
                      })
                    }
                  >
                    {taskSettings.types.map((tp) => (
                      <option key={tp} value={tp}>
                        {tp}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Исполнитель
                  <select
                    value={editingTask.data.assigneeId}
                    onChange={(e) => {
                      const st = staff.find((x) => x.id === e.target.value);
                      setEditingTask({
                        ...editingTask,
                        data: {
                          ...editingTask.data,
                          assigneeId: st?.id ?? '',
                          assigneeName: st?.name ?? '',
                        },
                      });
                    }}
                  >
                    {staff
                      .filter((s) => !s.deleted)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </label>
                <label className="field-label">
                  Ответственный
                  <select
                    value={editingTask.data.responsibleId ?? ''}
                    onChange={(e) => {
                      const st = staff.find((x) => x.id === e.target.value);
                      setEditingTask({
                        ...editingTask,
                        data: {
                          ...editingTask.data,
                          responsibleId: st?.id ?? '',
                          responsibleName: st?.name ?? '',
                        },
                      });
                    }}
                  >
                    <option value="">—</option>
                    {staff
                      .filter((s) => !s.deleted)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <div className="form-grid-3">
                <label className="field-label">
                  Срок
                  <RuDateInput

                    value={editingTask.data.dueDate ?? ''}
                    onChange={(e) =>
                      setEditingTask({
                        ...editingTask,
                        data: { ...editingTask.data, dueDate: e.target.value },
                      })
                    }
                  />
                </label>
                <label className="field-label">
                  Приоритет
                  <select
                    value={editingTask.data.priority}
                    onChange={(e) =>
                      setEditingTask({
                        ...editingTask,
                        data: { ...editingTask.data, priority: e.target.value as TaskPriority },
                      })
                    }
                  >
                    <option value="low">Низкий</option>
                    <option value="normal">Обычный</option>
                    <option value="high">Высокий</option>
                  </select>
                </label>
                <label className="field-label">
                  Статус на доске
                  <select
                    value={getTaskBoardColumn(editingTask.data, today)}
                    onChange={(e) =>
                      setEditingTask({
                        ...editingTask,
                        data: moveTaskToBoardColumn(
                          editingTask.data,
                          e.target.value as TaskBoardColumn,
                          today
                        ),
                      })
                    }
                  >
                    {TASK_BOARD_COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-grid-2">
                <label className="field-label">
                  Заказ-наряд (синхронизация с вкладкой «Задачи»)
                  <select
                    value={editingTask.data.workOrderId ?? ''}
                    onChange={(e) => {
                      const wo = workOrders.find((x) => x.id === e.target.value);
                      setEditingTask({
                        ...editingTask,
                        data: {
                          ...editingTask.data,
                          workOrderId: wo?.id,
                          workOrderNumber: wo?.number,
                          clientId: wo?.clientId ?? editingTask.data.clientId,
                          clientName: wo?.clientName ?? editingTask.data.clientName,
                          clientPhone: wo?.clientPhone ?? editingTask.data.clientPhone,
                          vehiclePlate: wo?.vehiclePlate ?? editingTask.data.vehiclePlate,
                          vehicleVin: wo?.vehicleVin ?? editingTask.data.vehicleVin,
                        },
                      });
                    }}
                  >
                    <option value="">Без привязки к ЗН</option>
                    {workOrders.map((w) => (
                      <option key={w.id} value={w.id}>
                        ЗН №{w.number} · {w.vehicleModel} ({w.vehiclePlate}) — {w.clientName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Контрагент
                  <select
                    value={editingTask.data.clientId ?? ''}
                    onChange={(e) => {
                      const c = clients.find((x) => x.id === e.target.value);
                      setEditingTask({
                        ...editingTask,
                        data: {
                          ...editingTask.data,
                          clientId: c?.id,
                          clientName: c?.name,
                          clientPhone: c?.phone,
                        },
                      });
                    }}
                  >
                    <option value="">Без привязки к клиенту</option>
                    {clients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <div>
                {!editingTask.isNew && (
                  <button
                    type="button"
                    className="btn-danger-outline"
                    onClick={() => {
                      void Promise.resolve(onDeleteTask(editingTask.data.id)).then((deleted) => {
                        if (deleted !== false) setEditingTask(null);
                      });
                    }}
                  >
                    Удалить задачу
                  </button>
                )}
              </div>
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

      {settingsOpen && (
        <div className="modal-backdrop" {...taskSettingsGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) taskSettingsGuard.close(); }}>
          <div className="modal-card settings-controls" role="dialog" aria-modal="true" aria-label="Настройки задачника" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Настройки задачника</h2>
              <SettingsIconButton icon="close" label="Закрыть" onClick={taskSettingsGuard.close} />
            </div>
            <div className="modal-body">
              <div className="subtabs-bar compact-subtabs">
                <button
                  type="button"
                  className={'subtab-btn ' + (settingsTab === 'types' ? 'active' : '')}
                  onClick={() => setSettingsTab('types')}
                >
                  Типы задач
                </button>
                <button
                  type="button"
                  className={'subtab-btn ' + (settingsTab === 'templates' ? 'active' : '')}
                  onClick={() => setSettingsTab('templates')}
                >
                  Формулировки задач
                </button>
                <button
                  type="button"
                  className={'subtab-btn ' + (settingsTab === 'messages' ? 'active' : '')}
                  onClick={() => setSettingsTab('messages')}
                >
                  Сообщения
                </button>
              </div>
              <div className="inline-add-row">
                <SettingsInput data-field="newSetting"
                  type="text"
                  className="filter-search"
                  placeholder="Добавить пункт..."
                  value={newSettingText}
                  onChange={(e) => setNewSettingText(e.target.value)}
                />
                <button type="button" className="btn-primary" disabled={!taskSettingsGuard.canSave} onClick={() => void taskSettingsGuard.save()}>
                  Добавить
                </button>
              </div>
              <ul className="settings-list-simple">
                {taskSettings[settingsTab].map((item, idx) => (
                  <li key={item + '-' + idx}>
                    <span>{item}</span>
                    <SettingsIconButton icon="delete" label={'Удалить: ' + item} data-delete-action="TasksTab" onClick={() => void (async () => {
  const label = settingsTab === "types" ? "тип задачи" : settingsTab === "templates" ? "формулировку задачи" : "сообщение";
  const linked = settingsTab === "types" ? tasks.filter((t) => t.taskType === item).length : 0;
  if (linked) {
    await askTaskDelete({
      kind: "blocked",
      title: "Нельзя удалить тип задачи «" + item + "»",
      description: "Этот тип указан в задачах: " + linked + ". Сначала измените тип у этих задач.",
    });
    return;
  }
  const ok = await confirmTaskDelete({
    title: "Удалить " + label + " «" + item + "»?",
    description: "Пункт будет удалён из настроек задачника и больше не появится в подсказках.",
  });
  if (!ok) return;
  trackTaskUndo("Удалено: «" + item + "»");
  onUpdateTaskSettings({
    ...taskSettings,
    [settingsTab]: taskSettings[settingsTab].filter((_, i) => i !== idx),
  });
})()} />
                  </li>
                ))}
              </ul>
            </div>
            <div className="modal-footer">
              <span />
              <button type="button" className="btn-primary" onClick={taskSettingsGuard.close}>
                Готово
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
