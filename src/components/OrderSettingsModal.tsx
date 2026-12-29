import { RuTimeInput } from './RuDateFields';
import React, { useEffect, useRef, useState } from 'react';
import { useUnsavedChanges } from './useUnsavedChanges';
import { SettingsDraftContext, InlineEditApi, useSettingsInlineEdit } from './settingsDraftContext';
import { useConfirm, countLabel } from './ConfirmDialog';
import type { CrmState } from '../types';
import {
  AutoRecommendationRule,
  CalendarSettings,
  ClientRecord,
  CrmSettings,
  DayStepMinutes,
  DiscountCardItem,
  MarkupRule,
  PermissionLevel,
  PermissionSection,
  PostItem,
  PriceTypeItem,
  RequiredDocType,
  RequiredFieldsSettings,
  RoleId,
  StatusMeta,
  buildDefaultRequiredFieldsMatrix,
  buildDefaultRolePermissions,
  buildDefaultSettings,
  makeId,
} from '../types';
import { REQUIRED_FIELD_LABELS, ROLE_LABELS, SECTION_LABELS } from '../logic/settings';
import { StatusCatalogEditor } from './StatusCatalogEditor';
import { applyStatusAppearance, validateStatusLabel } from '../logic/statusCatalog';

export type SettingsLeftSection =
  | 'requisites'
  | 'general'
  | 'orders'
  | 'calendar'
  | 'warehouse'
  | 'staff'
  | 'integrations'
  | 'extra';

type LeftSection = SettingsLeftSection;

type OrdersSubTab =
  | 'vehicles'
  | 'discountCards'
  | 'requiredFields'
  | 'posts'
  | 'adSources'
  | 'complexities'
  | 'statuses';

interface OrderSettingsModalProps {
  open: boolean;
  initialSection?: SettingsLeftSection;
  settings: CrmSettings;
  clients: ClientRecord[];
  crmData?: CrmState;
  onClose: () => void;
  onUpdateSettings: (next: CrmSettings) => void;
  onAddVehicleToFirstClient?: (model: string, plate: string, vin: string, year: string) => void;
  initialStatusFocus?: 'booking' | 'orders' | null;
  statusUsage?: { bookings: { status: string }[]; workOrders: { status: string }[] };
  onDeleteOrderStatus?: (id: string, transferTo: string) => string | null;
}

const LEFT_MENU: { id: LeftSection; label: string }[] = [
  { id: 'requisites', label: 'Реквизиты' },
  { id: 'general', label: 'Основные' },
  { id: 'orders', label: 'Заказ-наряды' },
  { id: 'calendar', label: 'Календарь' },
  { id: 'warehouse', label: 'Склад' },
  { id: 'staff', label: 'Сотрудники' },
  { id: 'integrations', label: 'Интеграции' },
  { id: 'extra', label: 'Дополнительно' },
];

const ORDERS_SUBTABS: { id: OrdersSubTab; label: string }[] = [
  { id: 'vehicles', label: 'Автомобили' },
  { id: 'discountCards', label: 'Дисконтные карты' },
  { id: 'requiredFields', label: 'Обязательные поля' },
  { id: 'posts', label: 'Посты' },
  { id: 'adSources', label: 'Реклама' },
  { id: 'complexities', label: 'Сложность работ' },
  { id: 'statuses', label: 'Статусы заказ-нарядов' },
];

function computeSoftBg(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '#f8fafc';
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const mix = (c: number) => Math.round(c * 0.1 + 255 * 0.9);
  return `rgb(${mix(r)}, ${mix(g)}, ${mix(b)})`;
}

const OrderSettingsModalInner: React.FC<OrderSettingsModalProps & { draftUi?: React.ReactNode; draftRoot?: Record<string, string>; requestClose?: () => void }> = ({
  draftUi,
  draftRoot,
  requestClose,
  open,
  initialSection,
  settings,
  clients,
  crmData,
  onClose,
  onUpdateSettings,
  onAddVehicleToFirstClient,
  initialStatusFocus = null,
  statusUsage,
  onDeleteOrderStatus,
}) => {
  const [leftSection, setLeftSection] = useState<LeftSection>(initialSection ?? 'general');
  useEffect(() => {
    if (open && initialSection) {
      setLeftSection(initialSection);
    }
    if (open && initialStatusFocus === 'orders') {
      setLeftSection('orders');
      setSubTab('statuses');
    }
    if (open && initialStatusFocus === 'booking') {
      setLeftSection('calendar');
      window.setTimeout(() => {
        document.getElementById('booking-statuses-settings')?.scrollIntoView({ block: 'start' });
      }, 50);
    }
  }, [open, initialSection, initialStatusFocus]);

  // Extra state for Splus Global Settings
  const [newCardProdPct, setNewCardProdPct] = useState('3');
  const [reqDocType, setReqDocType] = useState<RequiredDocType>('workOrder');
  const [newWarehouseName, setNewWarehouseName] = useState('');
  const [newPriceTypeName, setNewPriceTypeName] = useState('');
  const [newPriceTypeMarkup, setNewPriceTypeMarkup] = useState('25');
  const [newMarkupFrom, setNewMarkupFrom] = useState('0');
  const [newMarkupTo, setNewMarkupTo] = useState('5000');
  const [newMarkupPct, setNewMarkupPct] = useState('40');
  const [newRuleName, setNewRuleName] = useState('');
  const [newRuleKm, setNewRuleKm] = useState('10000');
  const [newRuleDays, setNewRuleDays] = useState('180');
  const [subTab, setSubTab] = useState<OrdersSubTab>('posts');

  // Posts CRUD state
  const [newPostName, setNewPostName] = useState('');
  const [newPostMaster, setNewPostMaster] = useState('');
  const [editingPostId, setEditingPostId] = useState<number | null>(null);
  const [editPostName, setEditPostName] = useState('');
  const [editPostMaster, setEditPostMaster] = useState('');

  // Statuses CRUD state
  const [newStatusLabel, setNewStatusLabel] = useState('');
  const [newStatusColor, setNewStatusColor] = useState('#2563eb');
  const [editingStatusId, setEditingStatusId] = useState<string | null>(null);
  const [editStatusLabel, setEditStatusLabel] = useState('');
  const [editStatusColor, setEditStatusColor] = useState('#2563eb');

  // Ads & Complexities
  const [newAdSource, setNewAdSource] = useState('');
  const [newComplexity, setNewComplexity] = useState('');

  // Discount Cards
  const [newCardName, setNewCardName] = useState('');
  const [newCardPct, setNewCardPct] = useState('5');

  // Vehicles quick add
  const [newVehModel, setNewVehModel] = useState('');
  const [newVehPlate, setNewVehPlate] = useState('');
  const [newVehYear, setNewVehYear] = useState('2023');

    const { ask: askSetting, trackUndo: trackSettingUndo } = useConfirm();
  const settingsDraftContext = React.useContext(SettingsDraftContext);
  const latestSettings = useRef(settings);
  latestSettings.current = settings;
  const usage = (count: (crm: CrmState) => number, where: string): string | undefined => {
    if (!crmData) return undefined;
    const n = count(crmData);
    return n > 0
      ? "Используется в " + where + ": " + n + ". Сначала измените связанные записи, чтобы не нарушить их историю."
      : undefined;
  };
  const removeSetting = async (o: { title: string; name: string; description: string; blocked?: string; patch: Partial<CrmSettings> }) => {
    if (o.blocked) {
      await askSetting({ kind: "blocked", title: "Нельзя удалить «" + o.name + "»", description: o.blocked });
      return;
    }
    const res = await askSetting({ title: o.title, description: o.description });
    if (res.result !== "confirm") return;
    if (settingsDraftContext?.removeDraft) {
      settingsDraftContext.removeDraft(o.name, o.patch as Record<string, unknown>);
      return;
    }
    trackSettingUndo("Удалено: «" + o.name + "»");
    onUpdateSettings({ ...latestSettings.current, ...o.patch });
  };

    const editedPost = settings.posts.find((p) => p.id === editingPostId);
  useSettingsInlineEdit({
    dirty: Boolean(editedPost && (editPostName !== editedPost.name || editPostMaster !== editedPost.master)),
    valid: !editedPost || Boolean(editPostName.trim()),
    commit: () => {
      if (!editedPost) return true;
      if (!editPostName.trim()) return false;
      handleSavePostEdit(editedPost.id);
      return true;
    },
    cancel: () => setEditingPostId(null),
  });

  if (!open) return null;

  const update = (patch: Partial<CrmSettings>) => {
    onUpdateSettings({ ...settings, ...patch });
  };

  /* --- Posts handlers --- */
  const handleAddPost = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPostName.trim()) return;
    const nextId = settings.posts.reduce((m, p) => Math.max(m, p.id), 0) + 1;
    const post: PostItem = {
      id: nextId,
      name: newPostName.trim(),
      master: newPostMaster.trim() || 'Дежурный мастер',
    };
    update({ posts: [...settings.posts, post] });
    setNewPostName('');
    setNewPostMaster('');
  };

  const handleSavePostEdit = (id: number) => {
    if (!editPostName.trim()) return;
    update({
      posts: settings.posts.map((p) =>
        p.id === id
          ? { ...p, name: editPostName.trim(), master: editPostMaster.trim() || p.master }
          : p
      ),
    });
    setEditingPostId(null);
  };

  const handleDeletePost = (id: number) => {
    const post = settings.posts.find((p) => p.id === id);
    if (!post) return;
    const linked = crmData
      ? crmData.bookings.filter((b) => b.postId === id).length +
        crmData.workOrders.filter((w) => w.postId === id).length +
        crmData.staff.filter((m) => !m.deleted && m.postId === id).length
      : 0;
    void removeSetting({
      title: 'Удалить пост «' + post.name + '»?',
      name: post.name,
      blocked: settings.posts.length <= 1
        ? 'Нельзя удалить последний пост. В календаре должен остаться хотя бы один пост.'
        : linked
          ? 'С этим постом связаны записи, заказ-наряды или сотрудники: ' + linked + '. Сначала перенесите их на другой пост.'
          : undefined,
      description: 'Пост исчезнет из календаря. Связанных записей у него нет.',
      patch: { posts: settings.posts.filter((p) => p.id !== id) },
    });
  };

  /* --- Statuses handlers --- */
  const handleAddStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStatusLabel.trim()) return;
    const label = newStatusLabel.trim();
    const st: StatusMeta = {
      id: makeId('st'),
      label,
      shortLabel: label.length > 22 ? label.slice(0, 22) + '…' : label,
      color: newStatusColor,
      hoverColor: newStatusColor,
      softBg: computeSoftBg(newStatusColor),
      textColor: '#1f2937',
      deductsStock: true,
    };
    update({ statuses: [...settings.statuses, st] });
    setNewStatusLabel('');
  };

  const handleSaveStatusEdit = (id: string) => {
    if (!editStatusLabel.trim()) return;
    const label = editStatusLabel.trim();
    update({
      statuses: settings.statuses.map((s) =>
        s.id === id
          ? {
              ...s,
              label,
              shortLabel: label.length > 22 ? label.slice(0, 22) + '…' : label,
              color: editStatusColor,
              hoverColor: editStatusColor,
              softBg: computeSoftBg(editStatusColor),
            }
          : s
      ),
    });
    setEditingStatusId(null);
  };

  const handleDeleteStatus = (id: string) => {
    if (settings.statuses.length <= 1) return;
    update({ statuses: settings.statuses.filter((s) => s.id !== id) });
  };

  /* --- Ads --- */
  const handleAddAd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAdSource.trim()) return;
    if (settings.adSources.includes(newAdSource.trim())) return;
    update({ adSources: [...settings.adSources, newAdSource.trim()] });
    setNewAdSource('');
  };

  /* --- Complexities --- */
  const handleAddComplexity = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newComplexity.trim()) return;
    if (settings.complexities.includes(newComplexity.trim())) return;
    update({ complexities: [...settings.complexities, newComplexity.trim()] });
    setNewComplexity('');
  };

  /* --- Discount cards --- */
  const handleAddCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCardName.trim()) return;
    const pct = Math.max(0, Math.min(100, Number(newCardPct) || 0));
    const item: DiscountCardItem = {
      id: makeId('dc'),
      name: newCardName.trim(),
      discountPct: pct,
    };
    update({ discountCards: [...settings.discountCards, item] });
    setNewCardName('');
    setNewCardPct('5');
  };

  /* --- Required fields --- */
  const toggleRequired = (key: keyof RequiredFieldsSettings) => {
    update({
      requiredFields: {
        ...settings.requiredFields,
        [key]: !settings.requiredFields[key],
      },
    });
  };

  const allVehicles = clients.flatMap((c) =>
    c.vehicles.map((v) => ({ ...v, ownerName: c.name, ownerPhone: c.phone }))
  );

  return (
    <div className="modal-backdrop" {...draftRoot} onClick={(e) => { if (e.target === e.currentTarget) (requestClose ?? onClose)(); }}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="settings-modal-header">
          <h2>Настройки</h2>
          <button type="button" className="modal-close" onClick={requestClose ?? onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        <div className="settings-modal-body">
          <nav className="settings-sidebar" aria-label="Разделы настроек">
            {LEFT_MENU.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`settings-nav-item ${leftSection === item.id ? 'active' : ''}`}
                onClick={() => setLeftSection(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="settings-content">
            {leftSection === 'orders' && (
              <>
                <div className="settings-subtabs" role="tablist">
                  {ORDERS_SUBTABS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={subTab === t.id}
                      className={`settings-subtab ${subTab === t.id ? 'active' : ''}`}
                      onClick={() => setSubTab(t.id)}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="settings-panel">
                  {subTab === 'posts' && (
                    <div>
                      <form className="settings-inline-form" onSubmit={handleAddPost}>
                        <input
                          type="text"
                          placeholder="Название поста (например, Пост №4)"
                          value={newPostName}
                          onChange={(e) => setNewPostName(e.target.value)}
                        />
                        <input
                          type="text"
                          placeholder="Мастер поста"
                          value={newPostMaster}
                          onChange={(e) => setNewPostMaster(e.target.value)}
                        />
                        <button type="submit" className="btn-accent">
                          + Добавить пост
                        </button>
                      </form>

                      <div className="settings-list">
                        <div className="settings-list-head">Наименование</div>
                        {settings.posts.map((p) => (
                          <div key={p.id} className="settings-list-row">
                            {editingPostId === p.id ? (
                              <div className="settings-edit-inline">
                                <input data-field="postEdit"
                                  type="text"
                                  value={editPostName}
                                  onChange={(e) => setEditPostName(e.target.value)}
                                />
                                <input
                                  type="text"
                                  value={editPostMaster}
                                  onChange={(e) => setEditPostMaster(e.target.value)}
                                />
                                <button type="button" className="btn-primary btn-xs" disabled={!editPostName.trim() || (editPostName === p.name && editPostMaster === p.master)} onClick={() => handleSavePostEdit(p.id)}>
                                  Сохранить
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary btn-xs"
                                  onClick={() => setEditingPostId(null)}
                                >
                                  Отмена
                                </button>
                                {!editPostName.trim() && <span className="crm-field-error" role="alert">Укажите название поста.</span>}
                              </div>
                            ) : (
                              <>
                                <div>
                                  <strong>{p.name}</strong>
                                  <span className="settings-row-sub"> · {p.master}</span>
                                </div>
                                <div className="settings-row-actions">
                                  <button
                                    type="button"
                                    className="icon-action-btn"
                                    title="Редактировать"
                                    onClick={() => {
                                      setEditingPostId(p.id);
                                      setEditPostName(p.name);
                                      setEditPostMaster(p.master);
                                    }}
                                  >
                                    ✎
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-action-btn danger"
                                    title="Удалить"
                                    disabled={settings.posts.length <= 1}
                                    data-delete-action="OrderSettingsModal" onClick={() => handleDeletePost(p.id)}
                                  >
                                    ✕
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {subTab === 'statuses' && (
                    <StatusCatalogEditor
                      title="Статусы заказ-нарядов"
                      hint="Эти же статусы используются у записей в календаре. Порядок здесь задаёт порядок в списках и на доске."
                      kind="orders"
                      statuses={settings.statuses}
                      countFor={(id) =>
                        (statusUsage?.workOrders.filter((w) => w.status === id).length ?? 0) +
                        (statusUsage?.bookings.filter((b) => b.status === id).length ?? 0)
                      }
                      countText={(n) => n + ' ' + pluralDocs(n)}
                      onAdd={(label, color) => {
                        const err = validateStatusLabel(settings.statuses, label);
                        if (err) return err;
                        const st: StatusMeta = {
                          id: makeId('st'),
                          label,
                          shortLabel: label.length > 22 ? label.slice(0, 22) + '…' : label,
                          color,
                          hoverColor: color,
                          softBg: '#f8fafc',
                          textColor: '#1f2937',
                          deductsStock: true,
                        };
                        update({ statuses: [...settings.statuses, applyStatusAppearance(st, label, color)] });
                        return null;
                      }}
                      onUpdate={(id, label, color) => {
                        const err = validateStatusLabel(settings.statuses, label, id);
                        if (err) return err;
                        update({
                          statuses: settings.statuses.map((item) =>
                            item.id === id ? applyStatusAppearance(item, label, color) : item
                          ),
                        });
                        return null;
                      }}
                      onReorder={(next) => {
                        const byId = new Map(settings.statuses.map((item) => [item.id, item]));
                        update({
                          statuses: next.map((item) => byId.get(item.id)).filter((item): item is StatusMeta => Boolean(item)),
                        });
                      }}
                      onDelete={(id, transferTo) => onDeleteOrderStatus ? onDeleteOrderStatus(id, transferTo) : 'Удаление недоступно'}
                    />
                  )}

                  {subTab === 'adSources' && (
                    <div>
                      <form className="settings-inline-form" onSubmit={handleAddAd}>
                        <input
                          type="text"
                          placeholder="Новый источник рекламы (например, Яндекс.Карты)"
                          value={newAdSource}
                          onChange={(e) => setNewAdSource(e.target.value)}
                        />
                        <button type="submit" className="btn-accent">
                          + Добавить источник
                        </button>
                      </form>
                      <div className="settings-list">
                        <div className="settings-list-head">Источники рекламы</div>
                        {settings.adSources.map((ad) => (
                          <div key={ad} className="settings-list-row">
                            <span>{ad}</span>
                            <button
                              type="button"
                              className="icon-action-btn danger"
                              title="Удалить"
                              data-delete-action="OrderSettingsModal" onClick={() => void removeSetting({
  title: "Удалить рекламный источник «" + ad + "»?",
  name: ad,
  blocked: usage((crm) => crm.workOrders.filter((w) => w.adSource === ad).length, "заказ-нарядах"),
  description: "Источник больше не будет доступен при создании заказ-нарядов.",
  patch: { adSources: settings.adSources.filter((x) => x !== ad) },
})}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {subTab === 'complexities' && (
                    <div>
                      <form className="settings-inline-form" onSubmit={handleAddComplexity}>
                        <input
                          type="text"
                          placeholder="Новая сложность работ..."
                          value={newComplexity}
                          onChange={(e) => setNewComplexity(e.target.value)}
                        />
                        <button type="submit" className="btn-accent">
                          + Добавить
                        </button>
                      </form>
                      <div className="settings-list">
                        <div className="settings-list-head">Сложность работ</div>
                        {settings.complexities.map((c) => (
                          <div key={c} className="settings-list-row">
                            <span>{c}</span>
                            <button
                              type="button"
                              className="icon-action-btn danger"
                              title="Удалить"
                              data-delete-action="OrderSettingsModal" onClick={() => void removeSetting({
  title: "Удалить сложность работ «" + c + "»?",
  name: c,
  blocked: usage((crm) => crm.workOrders.filter((w) => w.complexity === c).length + crm.services.filter((s) => s.complexity === c).length, "заказ-нарядах и услугах"),
  description: "Эта сложность больше не будет доступна для выбора.",
  patch: { complexities: settings.complexities.filter((x) => x !== c) },
})}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {subTab === 'discountCards' && (
                    <div>
                      <form className="settings-inline-form" onSubmit={handleAddCard} style={{ flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          placeholder="Название карты (например, Партнёр 10%/5%)"
                          value={newCardName}
                          onChange={(e) => setNewCardName(e.target.value)}
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          style={{ maxWidth: 110 }}
                          placeholder="% работы"
                          title="Скидка на работы (%)"
                          value={newCardPct}
                          onChange={(e) => setNewCardPct(e.target.value)}
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          style={{ maxWidth: 110 }}
                          placeholder="% товары"
                          title="Скидка на товары (%)"
                          value={newCardProdPct}
                          onChange={(e) => setNewCardProdPct(e.target.value)}
                        />
                        <button type="submit" className="btn-accent">
                          + Добавить карту
                        </button>
                      </form>
                      <div className="settings-list">
                        <div className="settings-list-head">
                          Дисконтные карты (раздельные % на работы и товары — автоприменение в ЗН)
                        </div>
                        {settings.discountCards.map((card) => (
                          <div key={card.id} className="settings-list-row">
                            <div>
                              <strong>{card.name}</strong>
                              <span className="settings-row-sub">
                                {' '}· работы {card.serviceDiscountPct ?? card.discountPct}% · товары {card.productDiscountPct ?? card.discountPct}%
                              </span>
                            </div>
                            <button
                              type="button"
                              className="icon-action-btn danger"
                              title="Удалить"
                              data-delete-action="OrderSettingsModal" onClick={() => void removeSetting({
  title: "Удалить дисконтную карту «" + card.name + "»?",
  name: card.name,
  blocked: usage((crm) =>
    crm.clients.filter((c) => c.discountCardId === card.id).length +
    crm.workOrders.filter((w) => w.discountCard === card.name || w.discountCard === card.id).length +
    crm.sales.filter((s) => s.discountCard === card.name || s.discountCard === card.id).length,
    "карточках контрагентов, заказ-нарядах и продажах"),
  description: "Карта больше не будет доступна для назначения скидок.",
  patch: { discountCards: settings.discountCards.filter((c) => c.id !== card.id) },
})}
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {subTab === 'requiredFields' && (() => {
                    const matrix = settings.requiredFieldsMatrix ?? buildDefaultRequiredFieldsMatrix();
                    const docRules = matrix[reqDocType];
                    const docFieldKeys: Record<RequiredDocType, string[]> = {
                      workOrder: ['clientName', 'clientPhone', 'vehicleModel', 'vehiclePlate', 'postId', 'mileage', 'appealReason', 'responsible'],
                      customerOrder: ['clientName', 'clientPhone', 'deliveryDate'],
                      receipt: ['supplier', 'invoiceNumber', 'warehouse'],
                    };
                    const toggleMatrix = (scope: 'anyStatus' | 'completedStatus', field: string) => {
                      const nextMatrix = {
                        ...matrix,
                        [reqDocType]: {
                          ...docRules,
                          [scope]: {
                            ...docRules[scope],
                            [field]: !docRules[scope][field],
                          },
                        },
                      };
                      const nextReqLegacy = { ...settings.requiredFields };
                      if (reqDocType === 'workOrder' && scope === 'anyStatus' && field in nextReqLegacy) {
                        nextReqLegacy[field as keyof RequiredFieldsSettings] = Boolean(nextMatrix.workOrder.anyStatus[field]);
                      }
                      update({ requiredFieldsMatrix: nextMatrix, requiredFields: nextReqLegacy });
                    };
                    return (
                      <div>
                        <div className="seg-control" style={{ marginBottom: 12 }}>
                          {(
                            [
                              ['workOrder', 'Заказ-наряд'],
                              ['customerOrder', 'Заказ клиента'],
                              ['receipt', 'Поступление'],
                            ] as [RequiredDocType, string][]
                          ).map(([dt, lbl]) => (
                            <button
                              key={dt}
                              type="button"
                              className={reqDocType === dt ? 'seg-btn active' : 'seg-btn'}
                              onClick={() => setReqDocType(dt)}
                            >
                              {lbl}
                            </button>
                          ))}
                        </div>
                        <div className="settings-list">
                          <div className="settings-list-head" style={{ display: 'grid', gridTemplateColumns: '1fr 120px 140px', gap: 8 }}>
                            <span>Поле документа</span>
                            <span style={{ textAlign: 'center' }}>Любой статус</span>
                            <span style={{ textAlign: 'center' }}>Завершённый статус</span>
                          </div>
                          {docFieldKeys[reqDocType].map((field) => (
                            <div
                              key={field}
                              className="settings-list-row"
                              style={{ display: 'grid', gridTemplateColumns: '1fr 120px 140px', gap: 8, alignItems: 'center' }}
                            >
                              <span>{REQUIRED_FIELD_LABELS[field] ?? field}</span>
                              <div style={{ textAlign: 'center' }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(docRules.anyStatus[field])}
                                  onChange={() => toggleMatrix('anyStatus', field)}
                                />
                              </div>
                              <div style={{ textAlign: 'center' }}>
                                <input
                                  type="checkbox"
                                  checked={Boolean(docRules.completedStatus[field])}
                                  onChange={() => toggleMatrix('completedStatus', field)}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {subTab === 'vehicles' && (
                    <div>
                      {onAddVehicleToFirstClient && (
                        <form
                          className="settings-inline-form"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!newVehModel.trim() || !newVehPlate.trim()) return;
                            onAddVehicleToFirstClient(
                              newVehModel.trim(),
                              newVehPlate.trim().toUpperCase(),
                              'X96DEMO' + Math.floor(100000 + Math.random() * 899999),
                              newVehYear.trim() || '2023'
                            );
                            setNewVehModel('');
                            setNewVehPlate('');
                          }}
                        >
                          <input
                            type="text"
                            placeholder="Марка и модель (ГАЗель NN)"
                            value={newVehModel}
                            onChange={(e) => setNewVehModel(e.target.value)}
                          />
                          <input
                            type="text"
                            placeholder="Госномер (А123ВС78)"
                            value={newVehPlate}
                            onChange={(e) => setNewVehPlate(e.target.value)}
                            style={{ maxWidth: 160 }}
                          />
                          <input
                            type="text"
                            placeholder="Год"
                            value={newVehYear}
                            onChange={(e) => setNewVehYear(e.target.value)}
                            style={{ maxWidth: 80 }}
                          />
                          <button type="submit" className="btn-accent">
                            + Добавить авто
                          </button>
                        </form>
                      )}
                      <div className="settings-list">
                        <div className="settings-list-head">
                          Автомобили в базе ({allVehicles.length})
                        </div>
                        {allVehicles.map((v) => (
                          <div key={v.id} className="settings-list-row">
                            <div>
                              <strong>{v.model}</strong> ({v.plate})
                              <span className="settings-row-sub">
                                {' '}
                                · VIN: {v.vin || '—'} · {v.ownerName}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {leftSection === 'requisites' && (
              <div className="settings-panel">
                <h3>Реквизиты автосервиса (подставляются в печатные формы)</h3>
                <div className="form-grid-2" style={{ marginTop: 12 }}>
                  <label className="form-field">
                    <span>Название организации</span>
                    <input data-field="companyName" type="text" value={settings.companyName} onChange={(e) => update({ companyName: e.target.value })} />
                  </label>
                  <label className="form-field">
                    <span>ИНН / КПП</span>
                    <input type="text" value={settings.companyInn} onChange={(e) => update({ companyInn: e.target.value })} />
                  </label>
                  <label className="form-field">
                    <span>ОГРН</span>
                    <input type="text" value={settings.companyOgrn ?? ''} onChange={(e) => update({ companyOgrn: e.target.value })} />
                  </label>
                  <label className="form-field">
                    <span>Руководитель</span>
                    <input type="text" value={settings.companyDirector ?? ''} onChange={(e) => update({ companyDirector: e.target.value })} />
                  </label>
                  <label className="form-field">
                    <span>Адрес</span>
                    <input type="text" value={settings.companyAddress} onChange={(e) => update({ companyAddress: e.target.value })} />
                  </label>
                  <label className="form-field">
                    <span>Телефон</span>
                    <input type="text" value={settings.companyPhone} onChange={(e) => update({ companyPhone: e.target.value })} />
                  </label>
                  <label className="form-field">
                    <span>Банк</span>
                    <input type="text" value={settings.companyBank ?? ''} onChange={(e) => update({ companyBank: e.target.value })} />
                  </label>
                  <label className="form-field">
                    <span>БИК / Расчётный счёт</span>
                    <input type="text" value={settings.companyAccount ?? ''} onChange={(e) => update({ companyAccount: e.target.value })} />
                  </label>
                </div>
              </div>
            )}

            {leftSection === 'general' && (() => {
              const def = buildDefaultSettings();
              const rules = settings.autoRecommendationRules ?? def.autoRecommendationRules ?? [];
              const addAutoRule = (e: React.FormEvent) => {
                e.preventDefault();
                if (!newRuleName.trim()) return;
                const nextRule: AutoRecommendationRule = {
                  id: makeId('ar'),
                  name: newRuleName.trim(),
                  intervalKm: Math.max(500, Number(newRuleKm) || 10000),
                  intervalDays: Math.max(30, Number(newRuleDays) || 180),
                  recType: 'service',
                };
                update({ autoRecommendationRules: [...rules, nextRule] });
                setNewRuleName('');
              };
              return (
                <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <h3>Основные параметры работы (движок Splus)</h3>
                  <div className="form-grid-2">
                    <label className="form-field">
                      <span>Стоимость нормо-часа (₽)</span>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={settings.normHourRate ?? 2200}
                        onChange={(e) => update({ normHourRate: Math.max(0, Number(e.target.value) || 0) })}
                      />
                    </label>
                    <label className="form-field">
                      <span>Способ расчёта себестоимости</span>
                      <select value={settings.costMethod ?? 'FIFO'} onChange={() => update({ costMethod: 'FIFO' })}>
                        <option value="FIFO">FIFO (по партиям поступления)</option>
                      </select>
                    </label>
                    <label className="form-field">
                      <span>Среднесуточный пробег (км/сутки)</span>
                      <input
                        type="number"
                        min={1}
                        value={settings.avgDailyMileageKm ?? 120}
                        onChange={(e) => update({ avgDailyMileageKm: Math.max(1, Number(e.target.value) || 120) })}
                      />
                    </label>
                    <label className="form-field">
                      <span>Режим расчёта авторекомендаций</span>
                      <select
                        value={settings.autoRecommendationMode ?? 'mileage_or_time'}
                        onChange={(e) =>
                          update({
                            autoRecommendationMode: e.target.value as CrmSettings['autoRecommendationMode'],
                          })
                        }
                      >
                        <option value="mileage_or_time">По пробегу / времени (что наступит ранее)</option>
                        <option value="mileage_only">Только по пробегу</option>
                        <option value="time_only">Только по времени (дням)</option>
                      </select>
                    </label>
                  </div>

                  <div className="settings-list">
                    <div className="settings-list-head">Переключатели расчёта цен, склада и зарплаты</div>
                    {(
                      [
                        ['fixedServicePrice', 'Фиксированная стоимость услуг (если выкл. — нормо-часы × ставка нормо-часа)', settings.fixedServicePrice !== false],
                        ['allowNegativeStock', 'Разрешить отрицательные остатки на складе при списании', Boolean(settings.allowNegativeStock)],
                        ['searchAnalogues', 'Поиск аналогов запчастей на складах', settings.searchAnalogues !== false],
                        ['includeConsumablesInOrderTotal', 'Учитывать расходные материалы в итоговой стоимости заказ-наряда', settings.includeConsumablesInOrderTotal !== false],
                        ['deductConsumablesFromExecutorPay', 'Вычитать себестоимость расходников при расчёте ЗП исполнителей', Boolean(settings.deductConsumablesFromExecutorPay)],
                        ['applyDiscountToOutputPay', 'Учитывать скидку при расчёте ЗП от выработки (%)', settings.applyDiscountToOutputPay !== false],
                        ['applyDiscountToResponsiblePay', 'Учитывать скидку при расчёте ЗП ответственного (приёмщика)', settings.applyDiscountToResponsiblePay !== false],
                        ['mileageControl', 'Контроль пробега в заказ-наряде', settings.mileageControl !== false],
                      ] as [keyof CrmSettings, string, boolean][]
                    ).map(([key, label, checked]) => (
                      <label key={key} className="settings-list-row settings-toggle-row">
                        <span>{label}</span>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => update({ [key]: e.target.checked } as Partial<CrmSettings>)}
                        />
                      </label>
                    ))}
                  </div>

                  <div className="settings-list">
                    <div className="settings-list-head">Правила авторекомендаций (по пробегу / дням)</div>
                    <form className="settings-inline-form" onSubmit={addAutoRule} style={{ padding: '8px 12px', flexWrap: 'wrap' }}>
                      <input
                        type="text"
                        placeholder="Название регламентной работы..."
                        value={newRuleName}
                        onChange={(e) => setNewRuleName(e.target.value)}
                      />
                      <input
                        type="number"
                        style={{ maxWidth: 110 }}
                        placeholder="Интервал км"
                        value={newRuleKm}
                        onChange={(e) => setNewRuleKm(e.target.value)}
                      />
                      <input
                        type="number"
                        style={{ maxWidth: 100 }}
                        placeholder="Дней"
                        value={newRuleDays}
                        onChange={(e) => setNewRuleDays(e.target.value)}
                      />
                      <button type="submit" className="btn-accent">+ Правило</button>
                    </form>
                    {rules.map((r) => (
                      <div key={r.id} className="settings-list-row">
                        <div>
                          <strong>{r.name}</strong>
                          <span className="settings-row-sub">
                            {' '}· каждые {r.intervalKm.toLocaleString('ru-RU')} км или {r.intervalDays} дн.
                          </span>
                        </div>
                        <button
                          type="button"
                          className="icon-action-btn danger"
                          data-delete-action="OrderSettingsModal" onClick={() => void removeSetting({
  title: "Удалить правило авторекомендаций «" + r.name + "»?",
  name: r.name,
  description: "Новые рекомендации по этому правилу создаваться не будут. Уже созданные рекомендации останутся.",
  patch: { autoRecommendationRules: rules.filter((x) => x.id !== r.id) },
})}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>

                  <label className="form-field">
                    <span>Текст гарантии (выводится в печатных формах заказ-наряда и акта)</span>
                    <textarea
                      rows={4}
                      value={settings.warrantyText ?? def.warrantyText ?? ''}
                      onChange={(e) => update({ warrantyText: e.target.value })}
                    />
                  </label>
                </div>
              );
            })()}

            {leftSection === 'calendar' && (() => {
              const cal: CalendarSettings = settings.calendarSettings ?? buildDefaultSettings().calendarSettings!;
              const updateCal = (patch: Partial<CalendarSettings>) =>
                update({ calendarSettings: { ...cal, ...patch } });
              const togglePost = (postId: number) => {
                const exists = cal.visiblePostIds.includes(postId);
                const next = exists
                  ? cal.visiblePostIds.filter((id) => id !== postId)
                  : [...cal.visiblePostIds, postId];
                if (next.length > 0) updateCal({ visiblePostIds: next });
              };
              return (
                <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <h3>Настройки календаря</h3>
                  <div className="form-grid-2">
                    <label className="form-field">
                      <span>Часовой пояс</span>
                      <select value={cal.timeZone} onChange={(e) => updateCal({ timeZone: e.target.value })}>
                        <option value="Europe/Moscow">Europe/Moscow (UTC+3)</option>
                        <option value="Europe/Samara">Europe/Samara (UTC+4)</option>
                        <option value="Asia/Yekaterinburg">Asia/Yekaterinburg (UTC+5)</option>
                      </select>
                    </label>
                    <label className="form-field">
                      <span>Интервал сетки в режиме «День»</span>
                      <select
                        value={cal.dayStepMinutes}
                        onChange={(e) => updateCal({ dayStepMinutes: Number(e.target.value) as DayStepMinutes })}
                      >
                        <option value={10}>10 минут</option>
                        <option value={15}>15 минут</option>
                        <option value={30}>30 минут</option>
                        <option value={60}>1 час (60 минут)</option>
                      </select>
                    </label>
                    <label className="form-field">
                      <span>Будни — начало работы</span>
                      <RuTimeInput value={cal.weekdayStart} onChange={(e) => updateCal({ weekdayStart: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>Будни — окончание работы</span>
                      <RuTimeInput value={cal.weekdayEnd} onChange={(e) => updateCal({ weekdayEnd: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>Выходные — начало работы</span>
                      <RuTimeInput value={cal.weekendStart} onChange={(e) => updateCal({ weekendStart: e.target.value })} />
                    </label>
                    <label className="form-field">
                      <span>Выходные — окончание работы</span>
                      <RuTimeInput value={cal.weekendEnd} onChange={(e) => updateCal({ weekendEnd: e.target.value })} />
                    </label>
                  </div>

                  <label className="settings-list-row settings-toggle-row" style={{ border: '1px solid var(--border)', borderRadius: 8 }}>
                    <span>Автоматически подставлять дату завершения заказ-наряда (+2 часа)</span>
                    <input
                      type="checkbox"
                      checked={cal.autoFillEndDate}
                      onChange={(e) => updateCal({ autoFillEndDate: e.target.checked })}
                    />
                  </label>

                  <div id="booking-statuses-settings">
                    <StatusCatalogEditor
                      title="Статусы записи"
                      hint="Статусы записей клиентов в календаре. Цвет статуса виден на карточке записи. Можно добавить, переименовать, сменить цвет, поменять порядок и удалить с переводом записей."
                      kind="orders"
                      statuses={settings.statuses}
                      countFor={(id) => statusUsage?.bookings.filter((b) => b.status === id).length ?? 0}
                      countText={(n) => n + ' ' + pluralBookings(n)}
                      onAdd={(label, color) => {
                        const err = validateStatusLabel(settings.statuses, label);
                        if (err) return err;
                        const st: StatusMeta = {
                          id: makeId('st'),
                          label,
                          shortLabel: label.length > 22 ? label.slice(0, 22) + '…' : label,
                          color,
                          hoverColor: color,
                          softBg: '#f8fafc',
                          textColor: '#1f2937',
                          deductsStock: true,
                        };
                        update({ statuses: [...settings.statuses, applyStatusAppearance(st, label, color)] });
                        return null;
                      }}
                      onUpdate={(id, label, color) => {
                        const err = validateStatusLabel(settings.statuses, label, id);
                        if (err) return err;
                        update({
                          statuses: settings.statuses.map((item) =>
                            item.id === id ? applyStatusAppearance(item, label, color) : item
                          ),
                        });
                        return null;
                      }}
                      onReorder={(next) => {
                        const byId = new Map(settings.statuses.map((item) => [item.id, item]));
                        update({
                          statuses: next.map((item) => byId.get(item.id)).filter((item): item is StatusMeta => Boolean(item)),
                        });
                      }}
                      onDelete={(id, transferTo) => onDeleteOrderStatus ? onDeleteOrderStatus(id, transferTo) : 'Удаление недоступно'}
                    />
                  </div>

                  <div className="settings-list">
                    <div className="settings-list-head">Отображаемые посты в календаре (Неделя / День)</div>
                    {settings.posts.map((p) => (
                      <label key={p.id} className="settings-list-row settings-toggle-row">
                        <span>
                          <strong>{p.name}</strong> <span className="settings-row-sub">· {p.master}</span>
                        </span>
                        <input
                          type="checkbox"
                          checked={cal.visiblePostIds.includes(p.id)}
                          onChange={() => togglePost(p.id)}
                        />
                      </label>
                    ))}
                  </div>
                </div>
              );
            })()}

            {leftSection === 'warehouse' && (() => {
              const def = buildDefaultSettings();
              const warehouses = settings.warehouses ?? def.warehouses ?? ['Основной склад'];
              const priceTypes = settings.priceTypes ?? def.priceTypes ?? [];
              const markupRules = settings.markupRules ?? def.markupRules ?? [];
              return (
                <div className="settings-panel" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  <h3>Настройки склада: склады, типы цен и «Проценка»</h3>

                  <div className="settings-list">
                    <div className="settings-list-head">Склады организации</div>
                    <form
                      className="settings-inline-form"
                      style={{ padding: '8px 12px' }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newWarehouseName.trim() || warehouses.includes(newWarehouseName.trim())) return;
                        update({ warehouses: [...warehouses, newWarehouseName.trim()] });
                        setNewWarehouseName('');
                      }}
                    >
                      <input
                        type="text"
                        placeholder="Новый склад..."
                        value={newWarehouseName}
                        onChange={(e) => setNewWarehouseName(e.target.value)}
                      />
                      <button type="submit" className="btn-accent">+ Склад</button>
                    </form>
                    {warehouses.map((w) => (
                      <div key={w} className="settings-list-row">
                        <span>{w}</span>
                        {warehouses.length > 1 && (
                          <button
                            type="button"
                            className="icon-action-btn danger"
                            data-delete-action="OrderSettingsModal" onClick={() => void removeSetting({
  title: "Удалить склад «" + w + "»?",
  name: w,
  blocked: usage((crm) => crm.warehouse.filter((i) => i.warehouse === w).length, "карточках товаров"),
  description: "Склад будет удалён из списка складов.",
  patch: { warehouses: warehouses.filter((x) => x !== w) },
})}
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="settings-list">
                    <div className="settings-list-head">Типы цен (используются в договорах контрагентов и карточках товаров)</div>
                    <form
                      className="settings-inline-form"
                      style={{ padding: '8px 12px' }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!newPriceTypeName.trim()) return;
                        const pt: PriceTypeItem = {
                          id: makeId('pt'),
                          name: newPriceTypeName.trim(),
                          markupPct: Math.max(0, Number(newPriceTypeMarkup) || 0),
                          isDefault: false,
                        };
                        update({ priceTypes: [...priceTypes, pt] });
                        setNewPriceTypeName('');
                      }}
                    >
                      <input
                        type="text"
                        placeholder="Тип цены (например, Партнёрская)"
                        value={newPriceTypeName}
                        onChange={(e) => setNewPriceTypeName(e.target.value)}
                      />
                      <input
                        type="number"
                        style={{ maxWidth: 110 }}
                        placeholder="Наценка %"
                        value={newPriceTypeMarkup}
                        onChange={(e) => setNewPriceTypeMarkup(e.target.value)}
                      />
                      <button type="submit" className="btn-accent">+ Тип цены</button>
                    </form>
                    {priceTypes.map((pt) => (
                      <div key={pt.id} className="settings-list-row">
                        <div>
                          <strong>{pt.name}</strong>
                          <span className="settings-row-sub">
                            {' '}· наценка {pt.markupPct}% {pt.isDefault ? '· По умолчанию' : ''}
                          </span>
                        </div>
                        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                          {!pt.isDefault && (
                            <button
                              type="button"
                              className="btn-secondary btn-sm"
                              onClick={() =>
                                update({
                                  priceTypes: priceTypes.map((x) => ({ ...x, isDefault: x.id === pt.id })),
                                })
                              }
                            >
                              По умолч.
                            </button>
                          )}
                          {priceTypes.length > 1 && (
                            <button
                              type="button"
                              className="icon-action-btn danger"
                              data-delete-action="OrderSettingsModal" onClick={() => void removeSetting({
  title: "Удалить тип цены «" + pt.name + "»?",
  name: pt.name,
  blocked: pt.isDefault
    ? "Это тип цены по умолчанию. Сначала назначьте другой тип цены по умолчанию."
    : usage((crm) =>
        crm.workOrders.filter((w) => w.priceTypeId === pt.id).length +
        crm.sales.filter((s) => s.priceTypeId === pt.id).length +
        crm.clients.reduce((n, c) => n + (c.contracts ?? []).filter((ct) => ct.salePriceTypeId === pt.id || ct.purchasePriceTypeId === pt.id).length, 0),
        "заказ-нарядах, продажах и договорах"),
  description: "Тип цены больше не будет доступен для выбора.",
  patch: { priceTypes: priceTypes.filter((x) => x.id !== pt.id) },
})}
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="settings-list">
                    <div className="settings-list-head">Правила наценки «Проценка» (по диапазонам закупочной цены)</div>
                    <form
                      className="settings-inline-form"
                      style={{ padding: '8px 12px', flexWrap: 'wrap' }}
                      onSubmit={(e) => {
                        e.preventDefault();
                        const rule: MarkupRule = {
                          id: makeId('mr'),
                          priceFrom: Math.max(0, Number(newMarkupFrom) || 0),
                          priceTo: Math.max(0, Number(newMarkupTo) || 0),
                          markupPct: Math.max(0, Number(newMarkupPct) || 0),
                        };
                        update({ markupRules: [...markupRules, rule] });
                      }}
                    >
                      <input
                        type="number"
                        style={{ maxWidth: 110 }}
                        placeholder="Цена от"
                        value={newMarkupFrom}
                        onChange={(e) => setNewMarkupFrom(e.target.value)}
                      />
                      <input
                        type="number"
                        style={{ maxWidth: 110 }}
                        placeholder="Цена до"
                        value={newMarkupTo}
                        onChange={(e) => setNewMarkupTo(e.target.value)}
                      />
                      <input
                        type="number"
                        style={{ maxWidth: 100 }}
                        placeholder="Наценка %"
                        value={newMarkupPct}
                        onChange={(e) => setNewMarkupPct(e.target.value)}
                      />
                      <button type="submit" className="btn-accent">+ Диапазон</button>
                    </form>
                    {markupRules.map((mr) => (
                      <div key={mr.id} className="settings-list-row">
                        <span>
                          От <strong>{mr.priceFrom.toLocaleString('ru-RU')} ₽</strong> до{' '}
                          <strong>{mr.priceTo >= 9000000 ? '∞' : `${mr.priceTo.toLocaleString('ru-RU')} ₽`}</strong> → наценка{' '}
                          <strong>+{mr.markupPct}%</strong>
                        </span>
                        <button
                          type="button"
                          className="icon-action-btn danger"
                          data-delete-action="OrderSettingsModal" onClick={() => void removeSetting({
  title: "Удалить правило наценки «+" + mr.markupPct + "%»?",
  name: "наценка +" + mr.markupPct + "%",
  description: "Правило больше не будет применяться к расчёту цен. Уже сохранённые цены товаров не изменятся.",
  patch: { markupRules: markupRules.filter((x) => x.id !== mr.id) },
})}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}

            {leftSection === 'staff' && (() => {
              const perms = settings.rolePermissions ?? buildDefaultRolePermissions();
              const roles: RoleId[] = ['admin', 'advisor', 'mechanic', 'storekeeper'];
              const sections: PermissionSection[] = [
                'calendar',
                'orders',
                'sales',
                'warehouse',
                'services',
                'clients',
                'staff',
                'tasks',
                'reports',
                'settings',
              ];
              const cyclePerm = (role: RoleId, sec: PermissionSection) => {
                const cur = perms[role][sec];
                const next: PermissionLevel = cur === 'full' ? 'read' : cur === 'read' ? 'none' : 'full';
                update({
                  rolePermissions: {
                    ...perms,
                    [role]: { ...perms[role], [sec]: next },
                  },
                });
              };
              const permBadge = (lvl: PermissionLevel) =>
                lvl === 'full'
                  ? { label: 'Полный', bg: '#dcfce7', color: '#166534' }
                  : lvl === 'read'
                  ? { label: 'Чтение', bg: '#e0f2fe', color: '#075985' }
                  : { label: 'Нет', bg: '#f1f5f9', color: '#64748b' };
              return (
                <div className="settings-panel">
                  <h3>Матрица прав доступа по ролям</h3>
                  <p className="td-muted" style={{ margin: '6px 0 12px' }}>
                    Нажмите на ячейку, чтобы переключить доступ (Полный → Чтение → Нет). В шапке CRM можно переключить активную роль для предпросмотра прав.
                  </p>
                  <div style={{ overflowX: 'auto' }}>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Раздел CRM</th>
                          {roles.map((r) => (
                            <th key={r} style={{ textAlign: 'center' }}>{ROLE_LABELS[r]}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {sections.map((sec) => (
                          <tr key={sec}>
                            <td><strong>{SECTION_LABELS[sec]}</strong></td>
                            {roles.map((r) => {
                              const b = permBadge(perms[r][sec]);
                              return (
                                <td key={r} style={{ textAlign: 'center' }}>
                                  <button
                                    type="button"
                                    onClick={() => cyclePerm(r, sec)}
                                    style={{
                                      border: 'none',
                                      borderRadius: 6,
                                      padding: '4px 10px',
                                      fontSize: 12,
                                      fontWeight: 600,
                                      background: b.bg,
                                      color: b.color,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {b.label}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}

            {(leftSection === 'integrations' || leftSection === 'extra') && (
              <div className="settings-panel">
                <h3>{LEFT_MENU.find((m) => m.id === leftSection)?.label}</h3>
                <p className="td-muted" style={{ marginTop: 8 }}>
                  {leftSection === 'integrations'
                    ? 'Внешние подключения (каталоги по VIN, базы нормо-часов, мессенджеры и телефония) подключаются после запуска серверной версии. В демо работают встроенный справочник ГАЗ, импорт УПД XML и шаблоны печати.'
                    : 'Печатные шаблоны документов (Заказ-наряд, Акт приемки, ТОРГ-12, УПД, Акт выполненных работ, Счёт) используют реквизиты и текст гарантии из разделов «Реквизиты» и «Основные».'}
                </p>
              </div>
            )}
          </div>
        </div>
        {draftUi}
      </div>
    </div>
  );
};


export const OrderSettingsModal: React.FC<OrderSettingsModalProps> = (props) => {
  if (!props.open) return null;
  return <OrderSettingsDraft {...props} />;
};

const OrderSettingsDraft: React.FC<OrderSettingsModalProps> = (props) => {
  const { notify } = useConfirm();
  const [draft, setDraft] = useState<CrmSettings>(props.settings);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const persisted = useRef(props.settings);
  const inline = useRef(new Map<string, InlineEditApi>());
  const [inlineVersion, setInlineVersion] = useState(0);

  useEffect(() => {
    const prev = persisted.current;
    const next = props.settings;
    if (prev === next) return;
    persisted.current = next;
    const keys = new Set([...Object.keys(prev), ...Object.keys(next)]) as Set<keyof CrmSettings>;
    const merged = { ...draftRef.current };
    for (const key of keys) {
      if (prev[key] !== next[key]) Object.assign(merged, { [key]: next[key] });
    }
    draftRef.current = merged;
    setDraft(merged);
  }, [props.settings]);

  const context = React.useMemo(() => ({
    register: (id: string, api: InlineEditApi | null) => {
      if (api) inline.current.set(id, api);
      else inline.current.delete(id);
      setInlineVersion((v) => v + 1);
    },
    removeDraft: (name: string, patch: Record<string, unknown>) => {
      const before = draftRef.current;
      const after = { ...before, ...patch } as CrmSettings;
      draftRef.current = after;
      setDraft(after);
      notify("Удалено: «" + name + "»", {
        tone: "info",
        duration: 6000,
        undo: () => {
          if (draftRef.current !== after) {
            notify("Не удалось отменить: настройки изменились после удаления", { tone: "error" });
            return;
          }
          draftRef.current = before;
          setDraft(before);
          notify("Удаление отменено, данные восстановлены");
        },
      });
    },
  }), [notify]);

  const inlineApis = Array.from(inline.current.values());
  const inlineDirty = inlineApis.some((a) => a.dirty);
  const inlineValid = inlineApis.every((a) => !a.dirty || a.valid);
  void inlineVersion;

  const close = () => {
    draftRef.current = props.settings;
    props.onClose();
  };

  const guard = useUnsavedChanges({
    id: "settings",
    open: true,
    name: "Настройки",
    value: { draft, inlineDirty },
    initial: { draft: props.settings, inlineDirty: false },
    errors: {
      companyName: !draft.companyName.trim() && "Укажите название компании.",
      inline: !inlineValid && "Исправьте название в редактируемой строке настроек.",
    },
    save: () => {
      for (const api of Array.from(inline.current.values())) {
        if (api.dirty && !api.commit()) return false;
      }
      props.onUpdateSettings(draftRef.current);
      notify("Сохранено: настройки CRM");
      props.onClose();
      return true;
    },
    close,
  });

  const deleteStatus = (id: string, transferTo: string): string | null => {
    if (!props.onDeleteOrderStatus) return "Удаление недоступно";
    const exists = props.settings.statuses.some((s) => s.id === id);
    if (exists) {
      const err = props.onDeleteOrderStatus(id, transferTo);
      if (err) return err;
    }
    const next = { ...draftRef.current, statuses: draftRef.current.statuses.filter((s) => s.id !== id) };
    draftRef.current = next;
    setDraft(next);
    return null;
  };

  return (
    <SettingsDraftContext.Provider value={context}>
      <OrderSettingsModalInner
        {...props}
        settings={draft}
        onUpdateSettings={(next) => {
          draftRef.current = next;
          setDraft(next);
        }}
        onDeleteOrderStatus={deleteStatus}
        requestClose={guard.close}
        draftRoot={guard.rootProps}
        draftUi={
          <div className="modal-footer settings-draft-footer">
            <span className="muted-cell">{guard.dirty ? "Есть несохранённые изменения" : "Изменений нет"}</span>
            <div className="modal-footer-btns">
              <button type="button" className="btn-outline" onClick={guard.close}>Отмена</button>
              <button type="button" className="btn-primary" disabled={!guard.canSave} onClick={() => void guard.save()}>Сохранить</button>
            </div>
          </div>
        }
      />
    </SettingsDraftContext.Provider>
  );
};


function pluralDocs(n: number): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return 'документов';
  if (last === 1) return 'документ';
  if (last >= 2 && last <= 4) return 'документа';
  return 'документов';
}

function pluralBookings(n: number): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return 'записей';
  if (last === 1) return 'запись';
  if (last >= 2 && last <= 4) return 'записи';
  return 'записей';
}
