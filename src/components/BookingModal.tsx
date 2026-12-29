import React, { useState, useEffect, useRef } from 'react';
import { useUnsavedChanges } from './useUnsavedChanges';
import {
  Booking,
  POSTS,
  PostItem,
  STATUSES,
  StatusId,
  StatusMeta,
  formatMin,
  parseTimeToMin,
} from '../types';
import { RuDateInput, RuTimeInput } from './RuDateFields';
import { clampEndTime, syncEndTimeAfterStartChange } from '../logic/dateTimeInput';

interface BookingModalProps {
  open: boolean;
  posts?: PostItem[];
  statuses?: StatusMeta[];
  mode: 'create' | 'edit';
  initial: Partial<Booking>;
  onClose: () => void;
  onSave: (booking: Omit<Booking, 'id'> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  onOpenWorkOrder?: (booking: Booking) => void;
  onConfigureStatuses?: () => void;
  vehicleModels?: string[];
}

const VEHICLES = [
  'ГАЗель Next',
  'ГАЗель Бизнес',
  'ГАЗон Next',
  'Соболь NN',
  'Соболь 4x4',
  'Валдай Next',
];

export const BookingModal: React.FC<BookingModalProps> = ({
  open,
  posts = POSTS,
  statuses = STATUSES,
  mode,
  initial,
  onClose,
  onSave,
  onDelete,
  onOpenWorkOrder,
  onConfigureStatuses,
  vehicleModels,
}) => {
  const [postId, setPostId] = useState<number>(initial.postId ?? posts[0]?.id ?? 1);
  const [date, setDate] = useState(initial.date ?? '');
  const [startTime, setStartTime] = useState(formatMin(initial.startMin ?? 600));
  const [endTime, setEndTime] = useState(formatMin(initial.endMin ?? 720));
  const [vehicle, setVehicle] = useState(initial.vehicle ?? 'ГАЗель Next');
  const [plate, setPlate] = useState(initial.plate ?? '');
  const [client, setClient] = useState(initial.client ?? '');
  const [phone, setPhone] = useState(initial.phone ?? '');
  const [work, setWork] = useState(initial.work ?? '');
  const [status, setStatus] = useState<StatusId>(initial.status ?? 'preliminary');
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [formError, setFormError] = useState<string | null>(null);
  const lastSaved = useRef<Booking | null>(null);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setPostId(initial.postId ?? 1);
    setDate(initial.date ?? '');
    setStartTime(formatMin(initial.startMin ?? 600));
    setEndTime(formatMin(initial.endMin ?? 720));
    setVehicle(initial.vehicle ?? 'ГАЗель Next');
    setPlate(initial.plate ?? '');
    setClient(initial.client ?? '');
    setPhone(initial.phone ?? '');
    setWork(initial.work ?? '');
    setStatus(initial.status ?? 'preliminary');
    setNotes(initial.notes ?? '');
  }, [open, initial]);

    const bookingErrors = {
    date: !date && 'Укажите дату записи.',
    time: (!startTime || !endTime) ? 'Укажите время начала и окончания.' : parseTimeToMin(endTime) <= parseTimeToMin(startTime) ? 'Время окончания должно быть позже начала.' : '',
    client: !client.trim() && 'Укажите клиента.',
    work: !work.trim() && 'Укажите причину обращения.',
  };
  const guard = useUnsavedChanges({
    id: 'booking',
    open,
    session: (initial.id ?? 'new') + ':' + mode,
    name: mode === 'create' ? 'Новая запись' : 'Запись №' + (initial.orderNumber ?? '') + ' ' + (initial.vehicle ?? ''),
    value: { postId, date, startTime, endTime, vehicle, plate, client, phone, work, status, notes },
    errors: bookingErrors,
    save: () => handleSubmit(),
    close: onClose,
  });

  if (!open) return null;

  const handleSubmit = (): boolean => {
    // Явная проверка вместо нативной HTML5-валидации: ошибка всегда видна в шапке.
    const missing: string[] = [];
    if (!date) missing.push('дату');
    if (!startTime || !endTime) missing.push('время');
    if (!client.trim()) missing.push('клиента');
    if (!work.trim()) missing.push('причину обращения');
    if (missing.length > 0) {
      setFormError('Не сохранено: укажите ' + missing.join(', ') + '.');
      return false;
    }
    setFormError(null);
    const sMin = Math.max(8 * 60, Math.min(23 * 60, parseTimeToMin(startTime)));
    const eMin = Math.max(sMin + 30, Math.min(24 * 60, parseTimeToMin(endTime)));
    const post = posts.find((p) => p.id === postId) ?? posts[0] ?? POSTS[0];
    const saved = {
      id: initial.id,
      orderNumber: initial.orderNumber ?? String(Math.floor(40010 + Math.random() * 890)),
      workOrderId: initial.workOrderId,
      postId,
      date,
      startMin: sMin,
      endMin: eMin,
      vehicle: vehicle.trim() || 'ГАЗель Next',
      plate: plate.trim().toUpperCase() || 'Б/Н',
      client: client.trim() || 'Частный клиент',
      phone: phone.trim() || '+7 (900) 000-00-00',
      work: work.trim() || 'Диагностика / ТО',
      status,
      master: post.master,
      notes: notes.trim() || undefined,
    };
    onSave(saved);
    lastSaved.current = saved.id ? { ...saved, id: saved.id } : null;
    return true;
  };

  return (
    <div className="modal-backdrop" {...guard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) guard.close(); }}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <h2>{mode === 'create' ? 'Быстрая запись на пост' : `Запись №${initial.orderNumber}`}</h2>
            {mode === 'edit' && onOpenWorkOrder && initial.id && (
              <p className="modal-sub-hint">
                Для добавления услуг, товаров со склада и расчёта откройте полноценный заказ-наряд
              </p>
            )}
          </div>
          <button type="button" className="modal-close" onClick={guard.close} aria-label="Закрыть">
            ✕
          </button>
        </div>

        {mode === 'edit' && onOpenWorkOrder && initial.id && (
          <div className="booking-wo-banner">
            <button
              type="button"
              className="btn-success"
              style={{ width: '100%' }}
              onClick={() => { lastSaved.current = null;
              void guard.requestClose(() => onOpenWorkOrder(lastSaved.current ?? (initial as Booking))); }}
            >
              Открыть полный заказ-наряд (Клиент · Услуги · Товары · Склад) →
            </button>
          </div>
        )}

        {formError && (
          <div className="error-banner modal-error" role="alert">
            {formError}
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); void guard.save(); }} className="modal-form" noValidate>
          <div className="form-row">
            <label className="form-field">
              <span>Статус записи</span>
              <div className="booking-status-select-row">
                <span
                  className="status-dot"
                  style={{ backgroundColor: statuses.find((s) => s.id === status)?.color ?? '#64748b' }}
                />
                <select
                  className="booking-status-select"
                  aria-label="Статус записи"
                  value={statuses.some((s) => s.id === status) ? status : statuses[0]?.id ?? ''}
                  onChange={(e) => {
                    if (e.target.value === '__configure_statuses__') {
                      onConfigureStatuses?.();
                      return;
                    }
                    setStatus(e.target.value);
                  }}
                >
                  {statuses.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                  <option value="__configure_statuses__">Настроить статусы…</option>
                </select>
              </div>
            </label>
          </div>

          <div className="form-grid-2">
            <label className="form-field">
              <span>Автомобиль</span>
              <select value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
                {(vehicleModels && vehicleModels.length > 0 ? vehicleModels : VEHICLES).concat(vehicle && !(vehicleModels ?? VEHICLES).includes(vehicle) ? [vehicle] : []).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Госномер</span>
              <input
                type="text"
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                placeholder="С627АА78"
              />
            </label>
          </div>

          <div className="form-grid-3">
            <label className="form-field">
              <span>Пост</span>
              <select
                value={postId}
                onChange={(e) => setPostId(Number(e.target.value))}
              >
                {posts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="form-field">
              <span>Дата</span>
              <RuDateInput data-field="date"

                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </label>
            <div className="form-field">
              <span>Время</span>
              <div className="time-range">
                <RuTimeInput data-field="time"
                  value={startTime}
                  date={date}
                  aria-label="Время начала"
                  onChange={(e) => {
                    const next = e.target.value;
                    setStartTime(next);
                    setEndTime((prev) => syncEndTimeAfterStartChange(next, prev, 60));
                  }}
                  required
                />
                <span>–</span>
                <RuTimeInput
                  value={endTime}
                  date={date}
                  minTime={startTime || undefined}
                  aria-label="Время окончания"
                  onChange={(e) => setEndTime(clampEndTime(startTime, e.target.value))}
                  required
                />
              </div>
            </div>
          </div>

          <div className="form-grid-2">
            <label className="form-field">
              <span>Клиент</span>
              <input data-field="client"
                type="text"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="ООО «СеверЛогистик» или ФИО"
                required
              />
            </label>
            <label className="form-field">
              <span>Телефон</span>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+7 (900) 000-00-00"
              />
            </label>
          </div>

          <label className="form-field">
            <span>Причина обращения / работы</span>
            <input data-field="work"
              type="text"
              value={work}
              onChange={(e) => setWork(e.target.value)}
              placeholder="Например, ТО-2, масло, фильтры, тормоза"
              required
            />
          </label>

          <label className="form-field">
            <span>Комментарий мастера</span>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Заметки по запчастям или пожелания клиента"
            />
          </label>

          <div className="modal-footer">
            {mode === 'edit' && onDelete && initial.id ? (
              <button
                type="button"
                className="btn-danger-outline"
                onClick={() => onDelete(initial.id!)}
              >
                Удалить
              </button>
            ) : (
              <span />
            )}
            <div className="modal-footer-right">
              <button type="button" className="btn-outline" onClick={guard.close}>
                Отмена
              </button>
              <button type="submit" className="btn-primary" disabled={!guard.canSave}>
                {mode === 'create' ? 'Создать запись' : 'Сохранить'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
