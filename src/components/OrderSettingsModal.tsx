import React, { useState } from 'react';
import {
  ClientRecord,
  CrmSettings,
  DiscountCardItem,
  PostItem,
  RequiredFieldsSettings,
  StatusMeta,
  makeId,
} from '../types';

type LeftSection =
  | 'requisites'
  | 'general'
  | 'orders'
  | 'warehouse'
  | 'staff'
  | 'integrations'
  | 'extra';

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
  settings: CrmSettings;
  clients: ClientRecord[];
  onClose: () => void;
  onUpdateSettings: (next: CrmSettings) => void;
  onAddVehicleToFirstClient?: (model: string, plate: string, vin: string, year: string) => void;
}

const LEFT_MENU: { id: LeftSection; label: string }[] = [
  { id: 'requisites', label: 'Реквизиты' },
  { id: 'general', label: 'Основные' },
  { id: 'orders', label: 'Заказ-наряды' },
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

export const OrderSettingsModal: React.FC<OrderSettingsModalProps> = ({
  open,
  settings,
  clients,
  onClose,
  onUpdateSettings,
  onAddVehicleToFirstClient,
}) => {
  const [leftSection, setLeftSection] = useState<LeftSection>('orders');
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
    if (settings.posts.length <= 1) return;
    update({ posts: settings.posts.filter((p) => p.id !== id) });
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
    <div className="modal-backdrop" onClick={onClose}>
      <div className="settings-modal" onClick={(e) => e.stopPropagation()}>
        <div className="settings-modal-header">
          <h2>Настройки</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Закрыть">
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
                                <input
                                  type="text"
                                  value={editPostName}
                                  onChange={(e) => setEditPostName(e.target.value)}
                                />
                                <input
                                  type="text"
                                  value={editPostMaster}
                                  onChange={(e) => setEditPostMaster(e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="btn-primary btn-xs"
                                  onClick={() => handleSavePostEdit(p.id)}
                                >
                                  Сохранить
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary btn-xs"
                                  onClick={() => setEditingPostId(null)}
                                >
                                  Отмена
                                </button>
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
                                    onClick={() => handleDeletePost(p.id)}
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
                    <div>
                      <form className="settings-inline-form" onSubmit={handleAddStatus}>
                        <input
                          type="color"
                          className="color-picker-input"
                          value={newStatusColor}
                          onChange={(e) => setNewStatusColor(e.target.value)}
                          title="Цвет статуса"
                        />
                        <input
                          type="text"
                          placeholder="Название нового статуса..."
                          value={newStatusLabel}
                          onChange={(e) => setNewStatusLabel(e.target.value)}
                        />
                        <button type="submit" className="btn-accent">
                          + Добавить статус
                        </button>
                      </form>

                      <div className="settings-list">
                        <div className="settings-list-head">
                          Позиция и название ({settings.statuses.length})
                        </div>
                        {settings.statuses.map((s, idx) => (
                          <div key={s.id} className="settings-list-row">
                            {editingStatusId === s.id ? (
                              <div className="settings-edit-inline">
                                <input
                                  type="color"
                                  className="color-picker-input"
                                  value={editStatusColor}
                                  onChange={(e) => setEditStatusColor(e.target.value)}
                                />
                                <input
                                  type="text"
                                  value={editStatusLabel}
                                  onChange={(e) => setEditStatusLabel(e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="btn-primary btn-xs"
                                  onClick={() => handleSaveStatusEdit(s.id)}
                                >
                                  Сохранить
                                </button>
                                <button
                                  type="button"
                                  className="btn-secondary btn-xs"
                                  onClick={() => setEditingStatusId(null)}
                                >
                                  Отмена
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="settings-status-cell">
                                  <span className="settings-pos-num">{idx + 1}.</span>
                                  <span
                                    className="status-dot"
                                    style={{ backgroundColor: s.color }}
                                  />
                                  <span>{s.label}</span>
                                </div>
                                <div className="settings-row-actions">
                                  <button
                                    type="button"
                                    className="icon-action-btn"
                                    title="Редактировать"
                                    onClick={() => {
                                      setEditingStatusId(s.id);
                                      setEditStatusLabel(s.label);
                                      setEditStatusColor(s.color);
                                    }}
                                  >
                                    ✎
                                  </button>
                                  <button
                                    type="button"
                                    className="icon-action-btn danger"
                                    title="Удалить"
                                    disabled={settings.statuses.length <= 1}
                                    onClick={() => handleDeleteStatus(s.id)}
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
                              onClick={() =>
                                update({ adSources: settings.adSources.filter((x) => x !== ad) })
                              }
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
                              onClick={() =>
                                update({
                                  complexities: settings.complexities.filter((x) => x !== c),
                                })
                              }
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
                      <form className="settings-inline-form" onSubmit={handleAddCard}>
                        <input
                          type="text"
                          placeholder="Название карты (например, Партнёр 7%)"
                          value={newCardName}
                          onChange={(e) => setNewCardName(e.target.value)}
                        />
                        <input
                          type="number"
                          min={0}
                          max={100}
                          style={{ maxWidth: 96 }}
                          placeholder="%"
                          value={newCardPct}
                          onChange={(e) => setNewCardPct(e.target.value)}
                        />
                        <button type="submit" className="btn-accent">
                          + Добавить карту
                        </button>
                      </form>
                      <div className="settings-list">
                        <div className="settings-list-head">Дисконтные карты</div>
                        {settings.discountCards.map((card) => (
                          <div key={card.id} className="settings-list-row">
                            <div>
                              <strong>{card.name}</strong>
                              <span className="settings-row-sub"> · скидка {card.discountPct}%</span>
                            </div>
                            <button
                              type="button"
                              className="icon-action-btn danger"
                              title="Удалить"
                              onClick={() =>
                                update({
                                  discountCards: settings.discountCards.filter(
                                    (c) => c.id !== card.id
                                  ),
                                })
                              }
                            >
                              ✕
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {subTab === 'requiredFields' && (
                    <div className="settings-list">
                      <div className="settings-list-head">
                        Поля, обязательные для заполнения при сохранении заказ-наряда
                      </div>
                      {(
                        [
                          ['clientName', 'ФИО / название контрагента'],
                          ['clientPhone', 'Телефон клиента'],
                          ['vehicleModel', 'Марка и модель автомобиля'],
                          ['vehiclePlate', 'Государственный номер'],
                          ['postId', 'Пост обслуживания'],
                          ['mileage', 'Пробег автомобиля'],
                          ['appealReason', 'Причина обращения'],
                        ] as [keyof RequiredFieldsSettings, string][]
                      ).map(([key, label]) => (
                        <label key={key} className="settings-list-row settings-toggle-row">
                          <span>{label}</span>
                          <input
                            type="checkbox"
                            checked={settings.requiredFields[key]}
                            onChange={() => toggleRequired(key)}
                          />
                        </label>
                      ))}
                    </div>
                  )}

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
                    <input
                      type="text"
                      value={settings.companyName}
                      onChange={(e) => update({ companyName: e.target.value })}
                    />
                  </label>
                  <label className="form-field">
                    <span>ИНН / КПП</span>
                    <input
                      type="text"
                      value={settings.companyInn}
                      onChange={(e) => update({ companyInn: e.target.value })}
                    />
                  </label>
                  <label className="form-field">
                    <span>Адрес</span>
                    <input
                      type="text"
                      value={settings.companyAddress}
                      onChange={(e) => update({ companyAddress: e.target.value })}
                    />
                  </label>
                  <label className="form-field">
                    <span>Телефон</span>
                    <input
                      type="text"
                      value={settings.companyPhone}
                      onChange={(e) => update({ companyPhone: e.target.value })}
                    />
                  </label>
                </div>
              </div>
            )}

            {leftSection !== 'orders' && leftSection !== 'requisites' && (
              <div className="settings-panel">
                <h3>{LEFT_MENU.find((m) => m.id === leftSection)?.label}</h3>
                <p className="td-muted" style={{ marginTop: 8 }}>
                  В демо-версии здесь отображаются базовые параметры сервиса. Все рабочие справочники
                  заказ-нарядов (посты, 14 статусов, реклама, сложность, дисконтные карты, обязательные
                  поля и автомобили) доступны в разделе «Заказ-наряды» слева.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
