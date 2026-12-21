import React, { useState, useEffect } from 'react';
import {
  Booking,
  POSTS,
  STATUSES,
  StatusId,
  formatMin,
  parseTimeToMin,
} from '../types';

interface BookingModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  initial: Partial<Booking>;
  onClose: () => void;
  onSave: (booking: Omit<Booking, 'id' | 'orderNumber'>, existingId?: string) => void;
  onQuickStatus?: (id: string, status: StatusId) => void;
  onDelete?: (id: string) => void;
}

const VEHICLE_PRESETS = [
  'ГАЗель Next',
  'ГАЗель Бизнес',
  'Валдай Next',
  'Соболь 4×4',
  'КАМАЗ Компас',
  'ГАЗон Next',
];

export const BookingModal: React.FC<BookingModalProps> = ({
  open,
  mode,
  initial,
  onClose,
  onSave,
  onQuickStatus,
  onDelete,
}) => {
  const [postId, setPostId] = useState<1 | 2 | 3>(initial.postId || 1);
  const [date, setDate] = useState(initial.date || '');
  const [startTime, setStartTime] = useState(formatMin(initial.startMin ?? 9 * 60));
  const [endTime, setEndTime] = useState(formatMin(initial.endMin ?? 11 * 60));
  const [vehicle, setVehicle] = useState(initial.vehicle || 'ГАЗель Next');
  const [plate, setPlate] = useState(initial.plate || '');
  const [client, setClient] = useState(initial.client || '');
  const [phone, setPhone] = useState(initial.phone || '');
  const [work, setWork] = useState(initial.work || '');
  const [status, setStatus] = useState<StatusId>(initial.status || 'booked');
  const [notes, setNotes] = useState(initial.notes || '');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setPostId(initial.postId || 1);
    setDate(initial.date || '');
    setStartTime(formatMin(initial.startMin ?? 9 * 60));
    setEndTime(formatMin(initial.endMin ?? 11 * 60));
    setVehicle(initial.vehicle || 'ГАЗель Next');
    setPlate(initial.plate || '');
    setClient(initial.client || '');
    setPhone(initial.phone || '');
    setWork(initial.work || '');
    setStatus(initial.status || 'booked');
    setNotes(initial.notes || '');
    setError('');
  }, [open, initial]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const sMin = parseTimeToMin(startTime);
    const eMin = parseTimeToMin(endTime);
    if (!vehicle.trim()) {
      setError('Укажите модель автомобиля.');
      return;
    }
    if (eMin <= sMin) {
      setError('Время окончания должно быть позже времени начала.');
      return;
    }
    if (sMin < 8 * 60 || eMin > 24 * 60) {
      setError('Рабочее время календаря — с 08:00 до 24:00.');
      return;
    }
    const post = POSTS.find((p) => p.id === postId);
    onSave(
      {
        postId,
        date,
        startMin: sMin,
        endMin: eMin,
        vehicle: vehicle.trim(),
        plate: plate.trim() || 'Без госномера',
        client: client.trim() || 'Частный клиент',
        phone: phone.trim(),
        work: work.trim() || 'Диагностика и осмотр',
        status,
        master: post?.master || 'Мастер',
        notes: notes.trim(),
      },
      mode === 'edit' ? initial.id : undefined
    );
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div>
            <h2 id="modal-title" className="modal-title">
              {mode === 'create'
                ? 'Новая запись на пост'
                : `Запись ${initial.orderNumber || ''} — ${initial.vehicle || ''}`}
            </h2>
            {mode === 'edit' && (
              <div className="modal-subtitle">
                Нажмите на статус ниже, чтобы сменить его в один клик
              </div>
            )}
          </div>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Закрыть">
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body">
          <div className="form-group">
            <label className="form-label">Статус записи</label>
            <div className="modal-status-grid">
              {STATUSES.map((st) => {
                const active = status === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    className={`status-chip-btn ${active ? 'active' : ''}`}
                    style={{
                      backgroundColor: active ? st.color : '#f3f4f6',
                      color: active ? '#ffffff' : '#374151',
                      borderColor: active ? st.color : '#d1d5db',
                    }}
                    onClick={() => {
                      setStatus(st.id);
                      if (mode === 'edit' && initial.id && onQuickStatus) {
                        onQuickStatus(initial.id, st.id);
                      }
                    }}
                  >
                    <span
                      className="dot"
                      style={{ backgroundColor: active ? '#ffffff' : st.color }}
                    />
                    {st.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label className="form-label" htmlFor="f-vehicle">Автомобиль</label>
              <input
                id="f-vehicle"
                list="vehicle-presets"
                className="form-input"
                value={vehicle}
                onChange={(e) => setVehicle(e.target.value)}
                placeholder="Например, ГАЗель Next"
                required
              />
              <datalist id="vehicle-presets">
                {VEHICLE_PRESETS.map((v) => (
                  <option key={v} value={v} />
                ))}
              </datalist>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="f-plate">Госномер</label>
              <input
                id="f-plate"
                className="form-input"
                value={plate}
                onChange={(e) => setPlate(e.target.value.toUpperCase())}
                placeholder="А 341 КМ 52"
              />
            </div>
          </div>

          <div className="form-row-3">
            <div className="form-group">
              <label className="form-label" htmlFor="f-post">Пост</label>
              <select
                id="f-post"
                className="form-input"
                value={postId}
                onChange={(e) => setPostId(Number(e.target.value) as 1 | 2 | 3)}
              >
                {POSTS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="f-date">Дата</label>
              <input
                id="f-date"
                type="date"
                className="form-input"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </div>
            <div className="form-group">
              <label className="form-label">Время</label>
              <div className="time-pair">
                <input
                  type="time"
                  className="form-input"
                  value={startTime}
                  step={1800}
                  onChange={(e) => setStartTime(e.target.value)}
                  required
                />
                <span>–</span>
                <input
                  type="time"
                  className="form-input"
                  value={endTime}
                  step={1800}
                  onChange={(e) => setEndTime(e.target.value)}
                  required
                />
              </div>
            </div>
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label className="form-label" htmlFor="f-client">Клиент</label>
              <input
                id="f-client"
                className="form-input"
                value={client}
                onChange={(e) => setClient(e.target.value)}
                placeholder="ООО «СеверТранс» или ФИО"
              />
            </div>
            <div className="form-group">
              <label className="form-label" htmlFor="f-phone">Телефон</label>
              <input
                id="f-phone"
                type="tel"
                className="form-input"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+7 (910) 000-00-00"
              />
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="f-work">Причина обращения / работы</label>
            <input
              id="f-work"
              className="form-input"
              value={work}
              onChange={(e) => setWork(e.target.value)}
              placeholder="Например, ТО-2: масло, фильтры, тормоза"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="f-notes">Комментарий мастера</label>
            <textarea
              id="f-notes"
              rows={2}
              className="form-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Заметки по запчастям или пожелания клиента"
            />
          </div>

          {error && <div className="form-error">{error}</div>}

          <div className="modal-footer">
            {mode === 'edit' && initial.id && onDelete ? (
              <button
                type="button"
                className="btn-danger"
                onClick={() => onDelete(initial.id!)}
              >
                Удалить
              </button>
            ) : (
              <span />
            )}
            <div className="modal-footer-right">
              <button type="button" className="btn-secondary" onClick={onClose}>
                Отмена
              </button>
              <button type="submit" className="btn-primary">
                {mode === 'create' ? 'Создать запись' : 'Сохранить'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
