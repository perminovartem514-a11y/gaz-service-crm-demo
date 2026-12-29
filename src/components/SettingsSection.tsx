import { SettingsInput, SettingsSelect, SettingsTextarea } from './SettingsControls';
import { RuTimeInput } from './RuDateFields';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  CalendarSettings,
  CrmSettings,
  CrmState,
  DayStepMinutes,
  PermissionLevel,
  PermissionSection,
  RequiredDocType,
  RoleId,
  TaskBoardSettings,
} from '../types';
import { buildDefaultRequiredFieldsMatrix, buildDefaultRolePermissions, buildDefaultSettings, makeId } from '../types';
import {
  COLUMN_SECTIONS,
  DEFAULT_NUMBERING,
  NAV_SECTION_LABELS,
  SETTINGS_GROUPS,
  SettingsGroupId,
  DirectoryId,
  DirectoryLinkOp,
  applyDirectoryLinks,
  formatDocNumber,
  migrateSettings,
  resetSettingsGroup,
} from '../logic/appSettings';
import { REQUIRED_FIELD_LABELS, ROLE_LABELS, SECTION_LABELS } from '../logic/settings';
import { applyStatusAppearance, validateStatusLabel, deleteBlockReason, StatusKind } from '../logic/statusCatalog';
import { exportBackupJson, parseAndValidateBackupJson } from '../logic/storage';
import { DirectoryEditor, DirectoryRow, moveItem, validateDirectoryName } from './DirectoryEditor';
import { StatusCatalogEditor } from './StatusCatalogEditor';
import { SettingsDraftContext, InlineEditApi } from './settingsDraftContext';
import { useUnsavedChanges } from './useUnsavedChanges';
import { PriceSettingsEditor } from './PriceSettingsEditor';
import { useConfirm } from './ConfirmDialog';
import { addCategory, deleteCategory, renameCategory } from '../logic/categories';

interface SettingsSectionProps {
  crm: CrmState;
  initialGroup?: SettingsGroupId | null;
  onSave: (next: CrmState) => void;
  onRestore: (state: CrmState) => void;
  onResetDemo: () => void;
  onDeleteOrderStatus: (id: string, transferTo: string) => string | null;
}

interface StatusLinkOp {
  kind: 'sales' | 'customerOrders' | 'tasks';
  from: string;
  to: string;
}

const DEFAULT_TASKS: TaskBoardSettings = {
  types: ['Согласование', 'Заказ запчастей', 'Звонок клиенту', 'Контроль качества', 'Общая'],
  templates: [],
  messages: [],
};

function rowsFromStrings(list: string[]): DirectoryRow[] {
  return list.map((name) => ({ id: name, name }));
}

export const SettingsSection: React.FC<SettingsSectionProps> = ({
  crm,
  initialGroup = null,
  onSave,
  onRestore,
  onResetDemo,
  onDeleteOrderStatus,
}) => {
  const { ask, notify, confirm, trackUndo } = useConfirm();
  const [group, setGroup] = useState<SettingsGroupId | null>(initialGroup);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<CrmSettings>(() => migrateSettings(crm.settings));
  const [tasks, setTasks] = useState<TaskBoardSettings>(crm.taskSettings ?? DEFAULT_TASKS);
  const [whCats, setWhCats] = useState<string[]>(crm.warehouseCategories ?? []);
  const [svcCats, setSvcCats] = useState<string[]>(crm.serviceCategories ?? []);
  const [cpCats, setCpCats] = useState<string[]>(crm.contractorCategories ?? []);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const links = useRef<DirectoryLinkOp[]>([]);
  const catLinks = useRef<{ kind: 'warehouse' | 'services' | 'clients'; from: string; to: string }[]>([]);
  const statusLinks = useRef<StatusLinkOp[]>([]);
  const orderStatusDeletes = useRef<{ id: string; transferTo: string }[]>([]);
  const inline = useRef(new Map<string, InlineEditApi>());
  const [, setInlineVersion] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const [backupError, setBackupError] = useState('');
  const [newCat, setNewCat] = useState('');

  useEffect(() => {
    if (initialGroup) setGroup(initialGroup);
  }, [initialGroup]);

  const persisted = useRef(crm);
  useEffect(() => {
    if (persisted.current === crm) return;
    persisted.current = crm;
    setDraft(migrateSettings(crm.settings));
    setTasks(crm.taskSettings ?? DEFAULT_TASKS);
    setWhCats(crm.warehouseCategories ?? []);
    setSvcCats(crm.serviceCategories ?? []);
    setCpCats(crm.contractorCategories ?? []);
    links.current = [];
    catLinks.current = [];
    statusLinks.current = [];
    orderStatusDeletes.current = [];
  }, [crm]);

  const update = (patch: Partial<CrmSettings>) => {
    setDraft((prev) => {
      const next = { ...prev, ...patch };
      draftRef.current = next;
      return next;
    });
  };

  const context = useMemo(() => ({
    register: (id: string, api: InlineEditApi | null) => {
      if (api) inline.current.set(id, api);
      else inline.current.delete(id);
      setInlineVersion((v) => v + 1);
    },
  }), []);

  const inlineApis = Array.from(inline.current.values());
  const inlineDirty = inlineApis.some((a) => a.dirty);
  const inlineValid = inlineApis.every((a) => !a.dirty || a.valid);

  const value = { draft, tasks, whCats, svcCats, cpCats, inlineDirty };
  const initial = {
    draft: migrateSettings(crm.settings),
    tasks: crm.taskSettings ?? DEFAULT_TASKS,
    whCats: crm.warehouseCategories ?? [],
    svcCats: crm.serviceCategories ?? [],
    cpCats: crm.contractorCategories ?? [],
    inlineDirty: false,
  };

  const guard = useUnsavedChanges({
    id: 'settings-section',
    open: true,
    name: 'Настройки',
    value,
    initial,
    errors: {
      companyName: !draft.companyName.trim() && 'Укажите название компании.',
      inline: !inlineValid && 'Исправьте название в редактируемой строке.',
      priceNumbers: [
        ...(draft.priceTypes ?? []).map((p) => p.markupPct),
        ...(draft.markupRules ?? []).flatMap((r) => [r.priceFrom, r.priceTo, r.markupPct]),
        ...(draft.discountCards ?? []).flatMap((c) => [c.serviceDiscountPct ?? c.discountPct, c.productDiscountPct ?? c.discountPct]),
      ].some((n) => n === null || (typeof n === 'number' && !Number.isFinite(n)))
        && 'Заполните пустые числовые поля в группе «Цены».'
    },
    keepOpenAfterSave: true,
    save: () => {
      for (const api of Array.from(inline.current.values())) {
        if (api.dirty && !api.commit()) return false;
      }
      for (const item of orderStatusDeletes.current) {
        const err = onDeleteOrderStatus(item.id, item.transferTo);
        if (err) {
          notify(err, { tone: 'error' });
          return false;
        }
      }
      let next: CrmState = {
        ...crm,
        settings: migrateSettings(draftRef.current),
        taskSettings: tasks,
        warehouseCategories: whCats,
        serviceCategories: svcCats,
        contractorCategories: cpCats,
      };
      next = applyDirectoryLinks(next, links.current);
      for (const op of catLinks.current) {
        if (!op.to || op.from === op.to) continue;
        if (op.kind === 'warehouse') {
          next = { ...next, warehouse: next.warehouse.map((w) => (w.category === op.from ? { ...w, category: op.to } : w)) };
        } else if (op.kind === 'services') {
          next = { ...next, services: next.services.map((w) => (w.category === op.from ? { ...w, category: op.to } : w)) };
        } else {
          next = { ...next, clients: next.clients.map((c) => (c.category === op.from ? { ...c, category: op.to } : c)) };
        }
      }
      for (const op of statusLinks.current) {
        if (op.kind === 'sales') {
          next = { ...next, sales: next.sales.map((s) => (s.status === op.from ? { ...s, status: op.to } : s)) };
        } else if (op.kind === 'customerOrders') {
          next = {
            ...next,
            customerOrders: (next.customerOrders ?? []).map((s) => (s.status === op.from ? { ...s, status: op.to } : s)),
          };
        } else {
          next = { ...next, tasks: next.tasks.map((t) => (t.status === op.from ? { ...t, status: op.to } : t)) };
        }
      }
      links.current = [];
      catLinks.current = [];
      statusLinks.current = [];
      orderStatusDeletes.current = [];
      onSave(next);
      notify('Сохранено: настройки CRM');
      return true;
    },
    close: () => undefined,
  });

  const q = query.trim().toLowerCase();
  const groups = SETTINGS_GROUPS.filter((g) => !q || (g.label + ' ' + g.hint + ' ' + g.keywords).toLowerCase().includes(q));

  const resetGroup = async (id: SettingsGroupId) => {
    if (id === 'backup') return;
    const label = SETTINGS_GROUPS.find((g) => g.id === id)?.label ?? 'группу';
    const ok = await confirm({
      kind: 'action',
      title: 'Сбросить «' + label + '» к умолчанию?',
      description: 'Значения этой группы вернутся к исходным. Изменение вступит в силу после сохранения настроек.',
      confirmLabel: 'Сбросить',
    });
    if (!ok) return;
    setDraft((prev) => resetSettingsGroup(prev, id));
    if (id === 'directories') setTasks(DEFAULT_TASKS);
    if (id === 'warehouse') {
      setWhCats([]);
    }
  };

  const stringDirectory = (
    directory: DirectoryId,
    title: string,
    list: string[],
    setList: (next: string[]) => void,
    countFor?: (name: string) => number
  ) => (
    <DirectoryEditor
      title={title}
      items={rowsFromStrings(list)}
      countFor={countFor ? (item) => countFor(item.name) : undefined}
      countText={(n) => n + ' связ.'}
      onAdd={(name) => {
        const err = validateDirectoryName(rowsFromStrings(list), name);
        if (err) return err;
        setList([...list, name]);
        return null;
      }}
      onRename={(id, name) => {
        const err = validateDirectoryName(rowsFromStrings(list), name, id);
        if (err) return err;
        setList(list.map((item) => (item === id ? name : item)));
        if (id !== name) links.current.push({ directory, from: id, to: name });
        return null;
      }}
      onMove={(id, dir) => {
        const moved = moveItem(rowsFromStrings(list), id, dir).map((item) => item.name);
        setList(moved);
      }}
      onDelete={(id, transferTo) => {
        setList(list.filter((item) => item !== id));
        links.current.push({ directory, from: id, to: transferTo });
        return null;
      }}
    />
  );

  const cal: CalendarSettings = draft.calendarSettings ?? buildDefaultSettings().calendarSettings!;
  const updateCal = (patch: Partial<CalendarSettings>) => update({ calendarSettings: { ...cal, ...patch } });
  const numbering = draft.numbering ?? DEFAULT_NUMBERING;

  const downloadBackup = () => {
    const json = exportBackupJson(crm);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gaz-service-crm-backup-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const onLogo = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 400_000) {
      notify('Логотип больше 400 КБ. Выберите файл поменьше.', { tone: 'error' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => update({ companyLogo: String(reader.result ?? '') });
    reader.readAsDataURL(file);
  };

  const body = () => {
    if (!group) return null;
    if (group === 'company') {
      return (
        <div className="settings-stack">
          <div className="form-grid-2">
            <label className="form-field"><span>Название организации</span>
              <SettingsInput data-field="companyName" value={draft.companyName} onChange={(e) => update({ companyName: e.target.value })} />
            </label>
            <label className="form-field"><span>Телефон</span>
              <SettingsInput value={draft.companyPhone} onChange={(e) => update({ companyPhone: e.target.value })} />
            </label>
            <label className="form-field"><span>Адрес</span>
              <SettingsInput value={draft.companyAddress} onChange={(e) => update({ companyAddress: e.target.value })} />
            </label>
            <label className="form-field"><span>ИНН (текст для печати)</span>
              <SettingsInput value={draft.companyInn} onChange={(e) => update({ companyInn: e.target.value })} />
            </label>
            <label className="form-field"><span>КПП (текст для печати)</span>
              <SettingsInput value={draft.companyKpp ?? ''} onChange={(e) => update({ companyKpp: e.target.value })} />
            </label>
            <label className="form-field"><span>Руководитель</span>
              <SettingsInput value={draft.companyDirector ?? ''} onChange={(e) => update({ companyDirector: e.target.value })} />
            </label>
          </div>
          <div className="settings-logo-row">
            {draft.companyLogo ? <img src={draft.companyLogo} alt="Логотип компании" className="settings-logo" /> : <span className="muted-cell">Логотип не задан</span>}
            <label className="btn-outline settings-file">
              Загрузить логотип
              <SettingsInput type="file" accept="image/*" hidden onChange={(e) => onLogo(e.target.files?.[0])} />
            </label>
            {draft.companyLogo && <button type="button" className="btn-outline" onClick={() => update({ companyLogo: '' })}>Убрать логотип</button>}
          </div>
        </div>
      );
    }
    if (group === 'posts') {
      return (
        <div className="settings-stack">
          <DirectoryEditor
            title="Посты"
            hint="Название поста. Мастер поста меняется в строке ниже."
            items={draft.posts.map((p) => ({ id: String(p.id), name: p.name }))}
            countFor={(item) => crm.bookings.filter((b) => String(b.postId) === item.id).length + crm.workOrders.filter((w) => String(w.postId) === item.id).length}
            countText={(n) => n + ' связ.'}
            onAdd={(name) => {
              const err = validateDirectoryName(draft.posts.map((p) => ({ id: String(p.id), name: p.name })), name);
              if (err) return err;
              const id = Math.max(0, ...draft.posts.map((p) => p.id)) + 1;
              update({ posts: [...draft.posts, { id, name, master: '' }] });
              return null;
            }}
            onRename={(id, name) => {
              const err = validateDirectoryName(draft.posts.map((p) => ({ id: String(p.id), name: p.name })), name, id);
              if (err) return err;
              update({ posts: draft.posts.map((p) => (String(p.id) === id ? { ...p, name } : p)) });
              return null;
            }}
            onMove={(id, dir) => update({ posts: moveItem(draft.posts, Number(id), dir) })}
            onDelete={(id, transferTo) => {
              if (draft.posts.length <= 1) return 'Нельзя удалить последний пост';
              if (transferTo) links.current.push({ directory: 'posts', from: id, to: transferTo });
              update({ posts: draft.posts.filter((p) => String(p.id) !== id) });
              return null;
            }}
          />
          <div className="settings-card">
            <h3>Мастер поста</h3>
            {draft.posts.map((p) => (
              <label key={p.id} className="form-field">
                <span>{p.name}</span>
                <SettingsInput value={p.master} onChange={(e) => update({ posts: draft.posts.map((x) => (x.id === p.id ? { ...x, master: e.target.value } : x)) })} />
              </label>
            ))}
          </div>
          <div className="form-grid-2">
            <label className="form-field"><span>Будни — начало</span><RuTimeInput value={cal.weekdayStart} onChange={(e) => updateCal({ weekdayStart: e.target.value })} /></label>
            <label className="form-field"><span>Будни — окончание</span><RuTimeInput value={cal.weekdayEnd} onChange={(e) => updateCal({ weekdayEnd: e.target.value })} /></label>
            <label className="form-field"><span>Выходные — начало</span><RuTimeInput value={cal.weekendStart} onChange={(e) => updateCal({ weekendStart: e.target.value })} /></label>
            <label className="form-field"><span>Выходные — окончание</span><RuTimeInput value={cal.weekendEnd} onChange={(e) => updateCal({ weekendEnd: e.target.value })} /></label>
          </div>
        </div>
      );
    }
    if (group === 'calendar') {
      return (
        <div className="settings-stack">
          <div className="form-grid-2">
            <label className="form-field"><span>Часовой пояс</span>
              <SettingsInput value={cal.timeZone} onChange={(e) => updateCal({ timeZone: e.target.value })} />
            </label>
            <label className="form-field"><span>Шаг сетки дня</span>
              <SettingsSelect value={cal.dayStepMinutes} onChange={(e) => updateCal({ dayStepMinutes: Number(e.target.value) as DayStepMinutes })}>
                {[10, 15, 30, 60].map((n) => <option key={n} value={n}>{n} мин</option>)}
              </SettingsSelect>
            </label>
          </div>
          <label className="settings-toggle-row">
            <span>Автоматически подставлять окончание заказ-наряда (+2 часа)</span>
            <SettingsInput type="checkbox" checked={cal.autoFillEndDate} onChange={(e) => updateCal({ autoFillEndDate: e.target.checked })} />
          </label>
          <div className="settings-card">
            <h3>Посты, которые видны в календаре</h3>
            {draft.posts.map((p) => (
              <label key={p.id} className="settings-toggle-row">
                <span>{p.name}</span>
                <SettingsInput
                  type="checkbox"
                  checked={cal.visiblePostIds.includes(p.id)}
                  onChange={() => {
                    const has = cal.visiblePostIds.includes(p.id);
                    const visiblePostIds = has ? cal.visiblePostIds.filter((id) => id !== p.id) : [...cal.visiblePostIds, p.id];
                    updateCal({ visiblePostIds });
                  }}
                />
              </label>
            ))}
          </div>
        </div>
      );
    }
    if (group === 'statuses') {
      const catalogs: { kind: StatusKind; title: string; key: 'saleStatuses' | 'customerOrderStatuses' | 'taskStatuses' }[] = [
        { kind: 'sales', title: 'Статусы продаж', key: 'saleStatuses' },
        { kind: 'customerOrders', title: 'Статусы заказов клиентов', key: 'customerOrderStatuses' },
        { kind: 'tasks', title: 'Статусы задач', key: 'taskStatuses' },
      ];
      return (
        <div className="settings-stack">
          <StatusCatalogEditor
            title="Статусы записей и заказ-нарядов"
            hint="Общий справочник статусов календаря и заказ-нарядов."
            kind="orders"
            statuses={draft.statuses}
            countFor={(id) => crm.bookings.filter((b) => b.status === id).length + crm.workOrders.filter((w) => w.status === id).length}
            countText={(n) => n + ' док.'}
            onAdd={(label, color) => {
              const err = validateStatusLabel(draft.statuses, label);
              if (err) return err;
              const st = applyStatusAppearance({
                id: makeId('st'),
                label,
                shortLabel: label,
                color,
                hoverColor: color,
                softBg: '#f8fafc',
                textColor: '#1f2937',
                deductsStock: true,
              }, label, color);
              update({ statuses: [...draft.statuses, st] });
              return null;
            }}
            onUpdate={(id, label, color) => {
              const err = validateStatusLabel(draft.statuses, label, id);
              if (err) return err;
              update({ statuses: draft.statuses.map((s) => (s.id === id ? applyStatusAppearance(s, label, color) : s)) });
              return null;
            }}
            onReorder={(next) => {
              const byId = new Map(draft.statuses.map((s) => [s.id, s]));
              update({ statuses: next.map((item) => byId.get(item.id)).filter((item): item is NonNullable<typeof item> => Boolean(item)) });
            }}
            onDelete={(id, transferTo) => {
              const blocked = deleteBlockReason('orders', draft.statuses, id);
              if (blocked) return blocked;
              orderStatusDeletes.current.push({ id, transferTo });
              update({ statuses: draft.statuses.filter((s) => s.id !== id) });
              return null;
            }}
          />
          {catalogs.map((cat) => {
            const list = draft[cat.key] ?? [];
            return (
              <StatusCatalogEditor
                key={cat.key}
                title={cat.title}
                kind={cat.kind}
                statuses={list}
                countFor={(id) => {
                  if (cat.kind === 'sales') return crm.sales.filter((s) => s.status === id).length;
                  if (cat.kind === 'customerOrders') return (crm.customerOrders ?? []).filter((s) => s.status === id).length;
                  return crm.tasks.filter((t) => t.status === id).length;
                }}
                countText={(n) => n + ' док.'}
                onAdd={(label, color) => {
                  const err = validateStatusLabel(list, label);
                  if (err) return err;
                  update({ [cat.key]: [...list, { id: makeId('sts'), label, color }] });
                  return null;
                }}
                onUpdate={(id, label, color) => {
                  const err = validateStatusLabel(list, label, id);
                  if (err) return err;
                  update({ [cat.key]: list.map((s) => (s.id === id ? { ...s, label, color } : s)) });
                  return null;
                }}
                onReorder={(next) => update({ [cat.key]: next })}
                onDelete={(id, transferTo) => {
                  const blocked = deleteBlockReason(cat.kind, list, id);
                  if (blocked) return blocked;
                  statusLinks.current.push({ kind: cat.kind as StatusLinkOp['kind'], from: id, to: transferTo });
                  update({ [cat.key]: list.filter((s) => s.id !== id) });
                  return null;
                }}
              />
            );
          })}
        </div>
      );
    }
    if (group === 'orders') {
      const defs = draft.workOrderDefaults ?? migrateSettings(draft).workOrderDefaults!;
      const setDefs = (patch: Partial<typeof defs>) => update({ workOrderDefaults: { ...defs, ...patch } });
      const setRule = (key: keyof typeof numbering, patch: Partial<(typeof numbering)['workOrder']>) =>
        update({ numbering: { ...numbering, [key]: { ...numbering[key], ...patch } } });
      return (
        <div className="settings-stack">
          {([
            ['workOrder', 'Заказ-наряды и записи'],
            ['sale', 'Продажи'],
            ['customerOrder', 'Заказы клиентов'],
          ] as const).map(([key, label]) => (
            <div key={key} className="settings-card">
              <h3>Нумерация: {label}</h3>
              <div className="form-grid-3">
                <label className="form-field"><span>Префикс</span>
                  <SettingsInput value={numbering[key].prefix} onChange={(e) => setRule(key, { prefix: e.target.value })} />
                </label>
                <label className="form-field"><span>Следующий номер</span>
                  <SettingsInput type="number" min={0} value={numbering[key].next} onChange={(e) => setRule(key, { next: Math.max(0, Number(e.target.value) || 0) })} />
                </label>
                <label className="form-field"><span>Дополнять нулями до</span>
                  <SettingsInput type="number" min={0} max={8} value={numbering[key].pad} onChange={(e) => setRule(key, { pad: Math.max(0, Number(e.target.value) || 0) })} />
                </label>
              </div>
              <p className="muted-cell">Пример: {formatDocNumber(numbering[key], numbering[key].next)}</p>
            </div>
          ))}
          <div className="settings-card">
            <h3>Поля по умолчанию для нового заказ-наряда</h3>
            <div className="form-grid-2">
              <label className="form-field"><span>Статус</span>
                <SettingsSelect value={defs.status} onChange={(e) => setDefs({ status: e.target.value })}>
                  {draft.statuses.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </SettingsSelect>
              </label>
              <label className="form-field"><span>Пост</span>
                <SettingsSelect value={defs.postId} onChange={(e) => setDefs({ postId: Number(e.target.value) })}>
                  {draft.posts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </SettingsSelect>
              </label>
              <label className="form-field"><span>Сложность</span>
                <SettingsSelect value={defs.complexity} onChange={(e) => setDefs({ complexity: e.target.value })}>
                  <option value="">Не задана</option>
                  {draft.complexities.map((c) => <option key={c} value={c}>{c}</option>)}
                </SettingsSelect>
              </label>
              <label className="form-field"><span>Рекламный источник</span>
                <SettingsSelect value={defs.adSource} onChange={(e) => setDefs({ adSource: e.target.value })}>
                  <option value="">Не задан</option>
                  {draft.adSources.map((c) => <option key={c} value={c}>{c}</option>)}
                </SettingsSelect>
              </label>
              <label className="form-field"><span>Причина обращения</span>
                <SettingsSelect value={defs.appealReason} onChange={(e) => setDefs({ appealReason: e.target.value })}>
                  <option value="">Не задана</option>
                  {(draft.appealReasons ?? []).map((c) => <option key={c} value={c}>{c}</option>)}
                </SettingsSelect>
              </label>
            </div>
          </div>
          <div className="form-grid-2">
            <label className="form-field"><span>Гарантия, дней</span>
              <SettingsInput suffix="дн." type="number" min={0} value={defs.warrantyDays} onChange={(e) => setDefs({ warrantyDays: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
            <label className="form-field"><span>Гарантия, км</span>
              <SettingsInput suffix="км" type="number" min={0} value={defs.warrantyKm} onChange={(e) => setDefs({ warrantyKm: Math.max(0, Number(e.target.value) || 0) })} />
            </label>
          </div>
          <label className="form-field"><span>Текст гарантии для печати</span>
            <SettingsTextarea rows={4} value={draft.warrantyText ?? ''} onChange={(e) => update({ warrantyText: e.target.value })} />
          </label>
        </div>
      );
    }
    if (group === 'warehouse') {
      const warehouses = draft.warehouses ?? [];
      return (
        <div className="settings-stack">
          {stringDirectory('warehouses', 'Склады', warehouses, (next) => update({ warehouses: next }), (name) => crm.warehouse.filter((w) => w.warehouse === name).length)}
          <label className="form-field"><span>Способ расчёта себестоимости</span>
            <SettingsSelect value={draft.costMethod ?? 'FIFO'} onChange={() => update({ costMethod: 'FIFO' })}>
              <option value="FIFO">FIFO — сначала списываются ранние партии</option>
            </SettingsSelect>
          </label>
          <label className="settings-toggle-row">
            <span>Разрешить отрицательные остатки</span>
            <SettingsInput type="checkbox" checked={Boolean(draft.allowNegativeStock)} onChange={(e) => update({ allowNegativeStock: e.target.checked })} />
          </label>
          {stringDirectory('units', 'Единицы измерения', draft.units ?? [], (next) => update({ units: next }), (name) => crm.warehouse.filter((w) => w.unit === name).length)}
          <CategoryList title="Категории склада" items={whCats} setItems={setWhCats} newCat={newCat} setNewCat={setNewCat} countFor={(name) => crm.warehouse.filter((w) => w.category === name).length} onLink={(from, to) => catLinks.current.push({ kind: 'warehouse', from, to })} />
          <CategoryList title="Категории услуг" items={svcCats} setItems={setSvcCats} newCat={newCat} setNewCat={setNewCat} countFor={(name) => crm.services.filter((w) => w.category === name).length} onLink={(from, to) => catLinks.current.push({ kind: 'services', from, to })} />
        </div>
      );
    }
    if (group === 'prices') {
      return <PriceSettingsEditor draft={draft} update={update} current={() => draftRef.current} />;
    }
    if (group === 'services') {
      return (
        <div className="settings-stack">
          <label className="form-field"><span>Ставка нормо-часа, ₽</span>
            <SettingsInput suffix="₽" type="number" min={0} value={draft.normHourRate ?? 2200} onChange={(e) => update({ normHourRate: Math.max(0, Number(e.target.value) || 0) })} />
          </label>
          <label className="settings-toggle-row">
            <span>Фиксированная цена услуги. Если выключено, цена = нормо-часы × ставка.</span>
            <SettingsInput type="checkbox" checked={draft.fixedServicePrice !== false} onChange={(e) => update({ fixedServicePrice: e.target.checked })} />
          </label>
          {stringDirectory('complexities', 'Классы сложности авто', draft.complexities, (next) => update({ complexities: next }), (name) => crm.services.filter((s) => s.complexity === name).length + crm.workOrders.filter((w) => w.complexity === name).length)}
        </div>
      );
    }
    if (group === 'salary') {
      const sal = draft.salaryDefaults ?? migrateSettings(draft).salaryDefaults!;
      const setSal = (patch: Partial<typeof sal>) => update({ salaryDefaults: { ...sal, ...patch } });
      return (
        <div className="form-grid-2 settings-salary">
          <label className="form-field"><span>Схема для нового сотрудника</span>
            <SettingsSelect value={sal.scheme} onChange={(e) => setSal({ scheme: e.target.value as typeof sal.scheme })}>
              <option value="percent">Процент</option>
              <option value="fixed">Фиксированная</option>
              <option value="hourly">Руб./час</option>
              <option value="base">Оклад</option>
              <option value="timesheet">Табель</option>
            </SettingsSelect>
          </label>
          <label className="form-field"><span>Процент по умолчанию</span><SettingsInput suffix="%" type="number" value={sal.percent} onChange={(e) => setSal({ percent: Number(e.target.value) || 0 })} /></label>
          <label className="form-field"><span>Ставка за час</span><SettingsInput suffix="₽" type="number" value={sal.hourlyRate} onChange={(e) => setSal({ hourlyRate: Number(e.target.value) || 0 })} /></label>
          <label className="form-field"><span>Фиксированная сумма</span><SettingsInput suffix="₽" type="number" value={sal.fixedSalary} onChange={(e) => setSal({ fixedSalary: Number(e.target.value) || 0 })} /></label>
          <label className="form-field"><span>Оклад</span><SettingsInput suffix="₽" type="number" value={sal.baseSalary} onChange={(e) => setSal({ baseSalary: Number(e.target.value) || 0 })} /></label>
          <label className="form-field"><span>Процент услуги по умолчанию</span><SettingsInput suffix="%" type="number" value={sal.servicePercent} onChange={(e) => setSal({ servicePercent: Number(e.target.value) || 0 })} /></label>
        </div>
      );
    }
    if (group === 'required') {
      const matrix = draft.requiredFieldsMatrix ?? buildDefaultRequiredFieldsMatrix();
      const docs: { id: RequiredDocType; label: string; fields: string[] }[] = [
        { id: 'workOrder', label: 'Заказ-наряд', fields: ['clientName', 'clientPhone', 'vehicleModel', 'vehiclePlate', 'postId', 'mileage', 'appealReason', 'responsible'] },
        { id: 'customerOrder', label: 'Заказ клиента', fields: ['clientName', 'clientPhone', 'deliveryDate'] },
        { id: 'receipt', label: 'Поступление', fields: ['supplier', 'invoiceNumber', 'warehouse'] },
      ];
      return (
        <div className="settings-stack">
          {docs.map((doc) => (
            <div key={doc.id} className="settings-card">
              <h3>{doc.label}</h3>
              <table className="data-table settings-matrix">
                <thead><tr><th>Поле</th><th>Любой статус</th><th>Завершённый статус</th></tr></thead>
                <tbody>
                  {doc.fields.map((field) => (
                    <tr key={field}>
                      <td>{REQUIRED_FIELD_LABELS[field] ?? field}</td>
                      {(['anyStatus', 'completedStatus'] as const).map((scope) => (
                        <td key={scope} data-label={scope === 'anyStatus' ? 'Любой статус' : 'Завершённый статус'}>
                          <SettingsInput
                            type="checkbox"
                            aria-label={(REQUIRED_FIELD_LABELS[field] ?? field) + ': ' + (scope === 'anyStatus' ? 'Любой статус' : 'Завершённый статус')}
                            checked={Boolean(matrix[doc.id]?.[scope]?.[field])}
                            onChange={(e) => update({
                              requiredFieldsMatrix: {
                                ...matrix,
                                [doc.id]: {
                                  ...matrix[doc.id],
                                  [scope]: { ...matrix[doc.id][scope], [field]: e.target.checked },
                                },
                              },
                            })}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </div>
      );
    }
    if (group === 'roles') {
      const matrix = draft.rolePermissions ?? buildDefaultRolePermissions();
      const roles = Object.keys(ROLE_LABELS) as RoleId[];
      const sections = Object.keys(SECTION_LABELS) as PermissionSection[];
      return (
        <div className="data-table-wrap">
          <table className="data-table settings-matrix">
            <thead>
              <tr><th>Раздел</th>{roles.map((r) => <th key={r}>{ROLE_LABELS[r]}</th>)}</tr>
            </thead>
            <tbody>
              {sections.map((section) => (
                <tr key={section}>
                  <td>{SECTION_LABELS[section]}</td>
                  {roles.map((role) => (
                    <td key={role} data-label={ROLE_LABELS[role]}>
                      <SettingsSelect
                        aria-label={SECTION_LABELS[section] + ': ' + ROLE_LABELS[role]}
                        value={matrix[role]?.[section] ?? 'full'}
                        disabled={role === 'admin' && section === 'settings'}
                        onChange={(e) => update({
                          rolePermissions: {
                            ...matrix,
                            [role]: { ...matrix[role], [section]: e.target.value as PermissionLevel },
                          },
                        })}
                      >
                        <option value="full">Полный</option>
                        <option value="read">Просмотр</option>
                        <option value="none">Нет доступа</option>
                      </SettingsSelect>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    if (group === 'directories') {
      const types = draft.counterpartyTypes ?? [];
      return (
        <div className="settings-stack">
          {stringDirectory('adSources', 'Рекламные источники', draft.adSources, (next) => update({ adSources: next }), (name) => crm.workOrders.filter((w) => w.adSource === name).length)}
          {stringDirectory('vehicleModels', 'Марки и модели авто', draft.vehicleModels ?? [], (next) => update({ vehicleModels: next }), (name) => crm.bookings.filter((b) => b.vehicle === name).length + crm.clients.reduce((n, c) => n + c.vehicles.filter((v) => v.model === name).length, 0))}
          {stringDirectory('appealReasons', 'Причины обращения', draft.appealReasons ?? [], (next) => update({ appealReasons: next }), (name) => crm.workOrders.filter((w) => w.appealReason === name).length)}
          <DirectoryEditor
            title="Типы контрагентов"
            items={types.map((t) => ({ id: t.id, name: t.name }))}
            lockedIds={['person', 'company']}
            countFor={(item) => crm.clients.filter((c) => (c.kind ?? 'person') === item.id).length}
            countText={(n) => n + ' контр.'}
            onAdd={(name) => {
              const err = validateDirectoryName(types.map((t) => ({ id: t.id, name: t.name })), name);
              if (err) return err;
              update({ counterpartyTypes: [...types, { id: makeId('ct'), name }] });
              return null;
            }}
            onRename={(id, name) => {
              const err = validateDirectoryName(types.map((t) => ({ id: t.id, name: t.name })), name, id);
              if (err) return err;
              update({ counterpartyTypes: types.map((t) => (t.id === id ? { ...t, name } : t)) });
              return null;
            }}
            onMove={(id, dir) => update({ counterpartyTypes: moveItem(types, id, dir) })}
            onDelete={(id, transferTo) => {
              update({ counterpartyTypes: types.filter((t) => t.id !== id) });
              links.current.push({ directory: 'counterpartyTypes', from: id, to: transferTo });
              return null;
            }}
          />
          {stringDirectory('positions', 'Должности', draft.positions ?? [], (next) => update({ positions: next }), (name) => crm.staff.filter((s) => s.role === name).length)}
          {stringDirectory('taskTypes', 'Типы задач', tasks.types, (next) => setTasks({ ...tasks, types: next }), (name) => crm.tasks.filter((t) => t.taskType === name).length)}
          <SimpleList title="Шаблоны задач" items={tasks.templates} onChange={(templates) => setTasks({ ...tasks, templates })} />
          <SimpleList title="Сообщения задачника" items={tasks.messages} onChange={(messages) => setTasks({ ...tasks, messages })} />
          <CategoryList title="Категории контрагентов" items={cpCats} setItems={setCpCats} newCat={newCat} setNewCat={setNewCat} countFor={(name) => crm.clients.filter((c) => c.category === name).length} onLink={(from, to) => catLinks.current.push({ kind: 'clients', from, to })} />
        </div>
      );
    }
    if (group === 'print') {
      const pr = draft.printSettings ?? migrateSettings(draft).printSettings!;
      const setPr = (patch: Partial<typeof pr>) => update({ printSettings: { ...pr, ...patch } });
      return (
        <div className="settings-stack">
          <label className="form-field"><span>Дополнительная строка шапки</span>
            <SettingsInput value={pr.headerNote} onChange={(e) => setPr({ headerNote: e.target.value })} />
          </label>
          <label className="settings-toggle-row"><span>Показывать логотип</span><SettingsInput type="checkbox" checked={pr.showLogo} onChange={(e) => setPr({ showLogo: e.target.checked })} /></label>
          <label className="settings-toggle-row"><span>Показывать реквизиты</span><SettingsInput type="checkbox" checked={pr.showRequisites} onChange={(e) => setPr({ showRequisites: e.target.checked })} /></label>
          <label className="form-field"><span>Подпись исполнителя</span><SettingsInput value={pr.executorSignature} onChange={(e) => setPr({ executorSignature: e.target.value })} /></label>
          <label className="form-field"><span>Подпись заказчика</span><SettingsInput value={pr.clientSignature} onChange={(e) => setPr({ clientSignature: e.target.value })} /></label>
          <label className="form-field"><span>Текст акта</span><SettingsTextarea rows={3} value={pr.actText} onChange={(e) => setPr({ actText: e.target.value })} /></label>
          <label className="form-field"><span>Текст акта осмотра / приёмки</span><SettingsTextarea rows={4} value={pr.inspectionText} onChange={(e) => setPr({ inspectionText: e.target.value })} /></label>
          <div className="settings-card">
            <h3>Колонки в печатных формах</h3>
            {([
              ['showExecutorColumn', 'Исполнитель'],
              ['showOemColumn', 'Артикул'],
              ['showQtyColumn', 'Количество'],
              ['showPriceColumn', 'Цена'],
              ['showSumColumn', 'Сумма'],
              ['showWarranty', 'Блок гарантии'],
            ] as const).map(([key, label]) => (
              <label key={key} className="settings-toggle-row">
                <span>{label}</span>
                <SettingsInput type="checkbox" checked={pr[key]} onChange={(e) => setPr({ [key]: e.target.checked })} />
              </label>
            ))}
          </div>
        </div>
      );
    }
    if (group === 'interface') {
      const ui = draft.interfaceSettings ?? migrateSettings(draft).interfaceSettings!;
      const setUi = (patch: Partial<typeof ui>) => update({ interfaceSettings: { ...ui, ...patch } });
      return (
        <div className="settings-stack">
          <div className="form-grid-2">
            <label className="form-field"><span>Плотность таблиц</span>
              <SettingsSelect value={ui.density} onChange={(e) => setUi({ density: e.target.value as typeof ui.density })}>
                <option value="compact">Компактная</option>
                <option value="normal">Обычная</option>
                <option value="comfortable">Просторная</option>
              </SettingsSelect>
            </label>
            <label className="form-field"><span>Стартовый раздел</span>
              <SettingsSelect value={ui.startSection} onChange={(e) => setUi({ startSection: e.target.value as typeof ui.startSection })}>
                {NAV_SECTION_LABELS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </SettingsSelect>
            </label>
            <label className="form-field"><span>Акцентный цвет</span>
              <SettingsInput type="color" value={ui.accentColor} onChange={(e) => setUi({ accentColor: e.target.value })} />
            </label>
            <label className="form-field"><span>Формат даты</span>
              <SettingsSelect value={ui.dateFormat} onChange={(e) => setUi({ dateFormat: e.target.value as typeof ui.dateFormat })}>
                <option value="dmy">31.12.2026</option>
                <option value="iso">2026-12-31</option>
                <option value="long">31 декабря 2026</option>
              </SettingsSelect>
            </label>
          </div>
          {COLUMN_SECTIONS.map((section) => (
            <div key={section.id} className="settings-card">
              <h3>Колонки: {section.label}</h3>
              {section.columns.map((col) => (
                <label key={col.id} className="settings-toggle-row">
                  <span>{col.label}</span>
                  <SettingsInput
                    type="checkbox"
                    checked={ui.columns[section.id]?.[col.id] !== false && (ui.columns[section.id]?.[col.id] ?? col.defaultVisible)}
                    onChange={(e) => setUi({
                      columns: {
                        ...ui.columns,
                        [section.id]: { ...(ui.columns[section.id] ?? {}), [col.id]: e.target.checked },
                      },
                    })}
                  />
                </label>
              ))}
            </div>
          ))}
        </div>
      );
    }
    return (
      <div className="settings-stack">
        <p>Копия сохраняет все данные CRM и настройки в JSON. Импорт заменяет текущую базу после подтверждения.</p>
        <div className="backup-actions">
          <button type="button" className="btn-primary" onClick={downloadBackup}>Скачать JSON</button>
          <button type="button" className="btn-outline" onClick={() => fileRef.current?.click()}>Загрузить JSON</button>
          <SettingsInput ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
            setBackupError('');
            const file = e.target.files?.[0];
            if (!file) return;
            const res = parseAndValidateBackupJson(await file.text());
            e.target.value = '';
            if (!res.ok) { setBackupError(res.error); return; }
            const ok = await confirm({
              kind: 'action',
              title: 'Восстановить базу из резервной копии?',
              description: 'Текущие данные будут заменены данными из файла.',
              confirmLabel: 'Восстановить',
            });
            if (!ok) return;
            trackUndo('База CRM восстановлена из резервной копии JSON');
            onRestore(res.state);
          }} />
        </div>
        {backupError && <div className="error-banner">{backupError}</div>}
        <button type="button" className="btn-danger-outline" onClick={async () => {
          const ok = await confirm({
            title: 'Сбросить демо-данные к исходным?',
            description: 'Все текущие записи, документы и настройки будут заменены исходным демо-набором.',
            confirmLabel: 'Сбросить данные',
          });
          if (!ok) return;
          trackUndo('Удалено: все изменения, демо-данные восстановлены');
          onResetDemo();
        }}>Сбросить демо-данные</button>
      </div>
    );
  };

  const current = SETTINGS_GROUPS.find((g) => g.id === group);

  return (
    <SettingsDraftContext.Provider value={context}>
      <div className={'settings-page settings-controls' + (group ? ' settings-page-open' : '')} {...guard.inlineProps}>
        <div className="settings-page-head">
          <div>
            <h1>Настройки</h1>
            <p>Компания, справочники, документы и интерфейс. Изменения применяются после сохранения.</p>
          </div>
        </div>
        <div className="settings-layout">
          <aside className="settings-nav" aria-label="Группы настроек">
            <label className="settings-search">
              <span className="sr-only">Поиск по настройкам</span>
              <SettingsInput
                type="search"
                placeholder="Поиск по настройкам"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <nav>
              {groups.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className={'settings-nav-item' + (group === g.id ? ' active' : '')}
                  onClick={() => setGroup(g.id)}
                >
                  <span>{g.label}</span>
                  <small>{g.hint}</small>
                </button>
              ))}
              {groups.length === 0 && <p className="muted-cell">Ничего не найдено</p>}
            </nav>
          </aside>
          <section className="settings-content">
            {!group && <div className="settings-empty desktop-only-settings">Выберите группу слева или найдите настройку через поиск.</div>}
            {group && current && (
              <>
                <div className="settings-content-head">
                  <button type="button" className="btn-outline settings-back" onClick={() => setGroup(null)}>← Все группы</button>
                  <div>
                    <h2>{current.label}</h2>
                    <p>{current.hint}</p>
                  </div>
                  {group !== 'backup' && (
                    <button type="button" className="btn-outline settings-reset" onClick={() => void resetGroup(group)}>Сбросить к умолчанию</button>
                  )}
                </div>
                {body()}
              </>
            )}
          </section>
        </div>
        <div className="settings-savebar">
          <span>{guard.dirty ? 'Есть несохранённые изменения' : 'Изменений нет'}</span>
          <button type="button" className="btn-primary" disabled={!guard.canSave} onClick={() => void guard.save()}>Сохранить</button>
        </div>
      </div>
    </SettingsDraftContext.Provider>
  );
};

const SimpleList: React.FC<{ title: string; items: string[]; onChange: (next: string[]) => void }> = ({ title, items, onChange }) => (
  <DirectoryEditor
    title={title}
    items={items.map((name, i) => ({ id: name + '::' + i, name }))}
    onAdd={(name) => {
      if (!name.trim()) return 'Введите название.';
      onChange([...items, name.trim()]);
      return null;
    }}
    onRename={(id, name) => {
      const index = Number(id.split('::').pop());
      if (!name.trim()) return 'Введите название.';
      onChange(items.map((item, i) => (i === index ? name.trim() : item)));
      return null;
    }}
    onMove={(id, dir) => {
      const index = Number(id.split('::').pop());
      const next = index + dir;
      if (next < 0 || next >= items.length) return;
      const copy = items.slice();
      const cur = copy[index];
      const swap = copy[next];
      if (cur === undefined || swap === undefined) return;
      copy[index] = swap;
      copy[next] = cur;
      onChange(copy);
    }}
    onDelete={(id) => {
      const index = Number(id.split('::').pop());
      onChange(items.filter((_, i) => i !== index));
      return null;
    }}
  />
);

const CategoryList: React.FC<{
  title: string;
  items: string[];
  setItems: (next: string[]) => void;
  newCat: string;
  setNewCat: (v: string) => void;
  countFor?: (name: string) => number;
  onLink?: (from: string, to: string) => void;
}> = ({ title, items, setItems, countFor, onLink }) => (
  <DirectoryEditor
    title={title}
    items={items.map((name) => ({ id: name, name }))}
    countFor={countFor ? (item) => countFor(item.name) : undefined}
    countText={(n) => n + ' связ.'}
    onAdd={(name) => {
      const res = addCategory(items, [], name, null);
      if (!res.ok) return res.error;
      setItems(res.categories);
      return null;
    }}
    onRename={(id, name) => {
      const res = renameCategory(items, [], id, name);
      if (!res.ok) return res.error;
      if (id !== name.trim()) onLink?.(id, name.trim());
      setItems(res.categories);
      return null;
    }}
    onMove={() => undefined}
    onDelete={(id, transferTo) => {
      const res = deleteCategory(items, [], id);
      if (!res.ok) return res.error;
      if (transferTo) onLink?.(id, transferTo);
      setItems(res.categories);
      return null;
    }}
  />
);
