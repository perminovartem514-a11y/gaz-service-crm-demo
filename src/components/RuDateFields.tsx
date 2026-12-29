import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { CalendarSettings } from '../types';
import {
  addDaysIso,
  buildTimeSlots,
  clampEndTime,
  isoToRu,
  joinDateTime,
  maskDate,
  maskTime,
  monthGrid,
  nearestSlotIndex,
  normalizeTime,
  parseIsoDate,
  rangePreset,
  ruToIso,
  splitDateTime,
  syncEndTimeAfterStartChange,
  todayIso,
  type RangePreset,
} from '../logic/dateTimeInput';

const MONTHS = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];
const MONTHS_SHORT = ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'];
const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];

type Change = (e: { target: { value: string } }) => void;

const CalendarSettingsContext = createContext<CalendarSettings | undefined>(undefined);

export const CalendarSettingsProvider: React.FC<{ value?: CalendarSettings; children: React.ReactNode }> = ({ value, children }) => (
  <CalendarSettingsContext.Provider value={value}>{children}</CalendarSettingsContext.Provider>
);

function useIsMobile(): boolean {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 640px)');
    const onChange = () => setMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return mobile;
}

const CalendarIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M3 10h18M8 3v4M16 3v4" />
  </svg>
);

const ClockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </svg>
);

/** Popover anchored to a field; flips above when needed and stays inside the viewport. On phones it becomes a bottom sheet. */
const Popover: React.FC<{
  anchor: React.RefObject<HTMLElement | null>;
  onClose: () => void;
  label: string;
  className?: string;
  children: React.ReactNode;
}> = ({ anchor, onClose, label, className, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const mobile = useIsMobile();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const place = useCallback(() => {
    const el = ref.current;
    const a = anchor.current;
    if (!el || !a || mobile) return;
    const r = a.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = r.left;
    if (left + w > vw - 8) left = vw - 8 - w;
    if (left < 8) left = 8;
    let top = r.bottom + 6;
    if (top + h > vh - 8) {
      const above = r.top - 6 - h;
      top = above >= 8 ? above : Math.max(8, vh - 8 - h);
    }
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.visibility = 'visible';
  }, [anchor, mobile]);

  useLayoutEffect(() => {
    place();
  });

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || anchor.current?.contains(t)) return;
      closeRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    document.addEventListener('pointerdown', onDown, true);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor, place]);

  return createPortal(
    <>
      {mobile && <div className="dt-sheet-backdrop" onPointerDown={() => closeRef.current()} />}
      <div
        ref={ref}
        className={'dt-popover' + (mobile ? ' dt-sheet' : '') + (className ? ' ' + className : '')}
        role="dialog"
        aria-label={label}
        style={mobile ? undefined : { visibility: 'hidden' }}
      >
        {mobile && <div className="dt-sheet-title">{label}</div>}
        {children}
      </div>
    </>,
    document.body
  );
};

interface DateProps {
  value?: string;
  onChange?: Change;
  className?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  name?: string;
  'aria-label'?: string;
  'data-field'?: string;
  title?: string;
}

export const RuDateInput: React.FC<DateProps> = ({
  value = '',
  onChange,
  className,
  required,
  disabled,
  id,
  name,
  'aria-label': ariaLabel,
  'data-field': dataField,
  title,
}) => {
  const [text, setText] = useState(() => isoToRu(value));
  const [bad, setBad] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const skipFocusOpen = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    setText(isoToRu(value));
    setBad(false);
  }, [value]);

  const emit = (iso: string) => {
    if (iso !== value) onChange?.({ target: { value: iso } });
  };

  const commit = (next: string) => {
    const iso = ruToIso(next);
    if (iso === null) {
      setBad(next.trim().length > 0);
      return;
    }
    setBad(false);
    if (iso) setText(isoToRu(iso));
    emit(iso);
    // Parent may clamp or reject the value (end before start); resync the visible text.
    window.setTimeout(() => {
      setText(isoToRu(valueRef.current));
      setBad(false);
    }, 0);
  };

  const pick = (iso: string) => {
    setText(isoToRu(iso));
    setBad(false);
    emit(iso);
    setOpen(false);
    skipFocusOpen.current = true;
    inputRef.current?.focus();
  };

  const close = () => {
    setOpen(false);
    skipFocusOpen.current = true;
    inputRef.current?.focus();
  };

  return (
    <span ref={wrapRef} className={'dt-field dt-date' + (className ? ' ' + className : '') + (bad ? ' dt-bad' : '') + (disabled ? ' is-disabled' : '')}>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="дд.мм.гггг"
        className={'dt-input ru-date-input' + (bad ? ' ru-date-bad' : '')}
        value={text}
        required={required}
        disabled={disabled}
        id={id}
        name={name}
        aria-label={ariaLabel}
        aria-invalid={bad || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-field={dataField}
        title={title ?? (bad ? 'Неверная дата. Формат: дд.мм.гггг' : undefined)}
        data-ru-date="date"
        onChange={(e) => {
          const next = maskDate(e.target.value);
          setText(next);
          const iso = ruToIso(next);
          if (next === '' || (next.length === 10 && iso !== null)) {
            setBad(false);
            emit(iso ?? '');
          } else setBad(false);
        }}
        onFocus={() => {
          if (skipFocusOpen.current) {
            skipFocusOpen.current = false;
            return;
          }
          if (!disabled) setOpen(true);
        }}
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
        onBlur={(e) => {
          const to = e.relatedTarget as Node | null;
          if (to && document.querySelector('.dt-popover')?.contains(to)) return;
          commit(text);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          } else if (e.key === 'Enter') {
            commit(text);
            if (open) setOpen(false);
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      <button
        type="button"
        className="dt-icon-btn"
        tabIndex={-1}
        disabled={disabled}
        aria-label={(ariaLabel ? ariaLabel + ': ' : '') + 'открыть календарь'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
      >
        <CalendarIcon />
      </button>
      {open && (
        <Popover anchor={wrapRef} onClose={close} label="Выбор даты">
          <CalendarPanel value={ruToIso(text) || value} onPick={pick} onClear={() => pick('')} />
        </Popover>
      )}
    </span>
  );
};

const CalendarPanel: React.FC<{ value: string; onPick: (iso: string) => void; onClear: () => void }> = ({ value, onPick, onClear }) => {
  const today = todayIso();
  const initial = parseIsoDate(value) ?? new Date();
  const [view, setView] = useState({ y: initial.getFullYear(), m: initial.getMonth() });
  const [cursor, setCursor] = useState(value || today);
  const gridRef = useRef<HTMLDivElement>(null);

  const moveCursor = (days: number) => {
    const next = addDaysIso(cursor, days);
    setCursor(next);
    const d = parseIsoDate(next)!;
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };

  const shiftMonth = (delta: number) => {
    const d = new Date(view.y, view.m + delta, 1);
    setView({ y: d.getFullYear(), m: d.getMonth() });
  };

  useEffect(() => {
    gridRef.current?.focus();
  }, []);

  const cells = monthGrid(view.y, view.m);

  return (
    <div className="dt-cal">
      <div className="dt-cal-head">
        <button type="button" className="dt-nav" aria-label="Предыдущий месяц" onClick={() => shiftMonth(-1)}>‹</button>
        <div className="dt-cal-title" aria-live="polite">{MONTHS[view.m]} {view.y}</div>
        <button type="button" className="dt-nav" aria-label="Следующий месяц" onClick={() => shiftMonth(1)}>›</button>
      </div>
      <div className="dt-weekdays" aria-hidden="true">
        {WEEKDAYS.map((w, i) => <span key={w} className={i >= 5 ? 'is-weekend' : undefined}>{w}</span>)}
      </div>
      <div
        ref={gridRef}
        className="dt-days"
        role="grid"
        tabIndex={0}
        aria-label="Календарь"
        onKeyDown={(e) => {
          const map: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
          if (e.key in map) {
            e.preventDefault();
            moveCursor(map[e.key]!);
          } else if (e.key === 'PageUp') {
            e.preventDefault();
            shiftMonth(-1);
          } else if (e.key === 'PageDown') {
            e.preventDefault();
            shiftMonth(1);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onPick(cursor);
          }
        }}
      >
        {cells.map((c) => {
          const cls = [
            'dt-day',
            c.inMonth ? '' : 'is-outside',
            c.iso === today ? 'is-today' : '',
            value && c.iso === value ? 'is-selected' : '',
            c.iso === cursor ? 'is-cursor' : '',
          ].filter(Boolean).join(' ');
          return (
            <button
              key={c.iso}
              type="button"
              tabIndex={-1}
              className={cls}
              aria-label={isoToRu(c.iso)}
              aria-pressed={c.iso === value}
              onClick={() => onPick(c.iso)}
            >
              {c.day}
            </button>
          );
        })}
      </div>
      <div className="dt-quick">
        <button type="button" onClick={() => onPick(today)}>Сегодня</button>
        <button type="button" onClick={() => onPick(addDaysIso(today, 1))}>Завтра</button>
        <button type="button" className="dt-quick-clear" onClick={onClear}>Очистить</button>
      </div>
    </div>
  );
};

interface TimeProps {
  value?: string;
  onChange?: Change;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  /** Date (ISO) used to choose weekday/weekend working hours. */
  date?: string;
  minTime?: string;
  'data-field'?: string;
  'aria-label'?: string;
}

export const RuTimeInput: React.FC<TimeProps> = ({
  value = '',
  onChange,
  className,
  disabled,
  required,
  date,
  minTime,
  'data-field': dataField,
  'aria-label': ariaLabel,
}) => {
  const cal = useContext(CalendarSettingsContext);
  const [text, setText] = useState(value);
  const [bad, setBad] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLSpanElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const skipFocusOpen = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    setText(value);
    setBad(false);
  }, [value]);

  const slots = buildTimeSlots(cal?.dayStepMinutes ?? 30, cal, date);
  const activeIdx = nearestSlotIndex(slots, value);

  useEffect(() => {
    if (!open) return;
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('[data-active="true"]');
    if (list && item) list.scrollTop = item.offsetTop - list.clientHeight / 2 + item.clientHeight / 2;
  }, [open]);

  const emit = (t: string) => {
    if (t !== value) onChange?.({ target: { value: t } });
  };

  const commit = (raw: string) => {
    const t = normalizeTime(raw);
    if (t === null) {
      setBad(raw.trim().length > 0);
      setText(value);
      return;
    }
    setBad(false);
    setText(t);
    emit(t);
    window.setTimeout(() => {
      setText(valueRef.current);
      setBad(false);
    }, 0);
  };

  const pick = (t: string) => {
    setText(t);
    setBad(false);
    emit(t);
    setOpen(false);
    skipFocusOpen.current = true;
    inputRef.current?.focus();
  };

  return (
    <span ref={wrapRef} className={'dt-field dt-time' + (className ? ' ' + className : '') + (bad ? ' dt-bad' : '') + (disabled ? ' is-disabled' : '')}>
      <input
        ref={inputRef}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        className="dt-input ru-time-input"
        data-field={dataField}
        data-ru-time=""
        aria-label={ariaLabel}
        aria-invalid={bad || undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        placeholder="чч:мм"
        disabled={disabled}
        required={required}
        value={text}
        onChange={(e) => {
          setText(maskTime(e.target.value));
          setBad(false);
        }}
        onFocus={() => {
          if (skipFocusOpen.current) {
            skipFocusOpen.current = false;
            return;
          }
          if (!disabled) setOpen(true);
        }}
        onClick={() => {
          if (!disabled) setOpen(true);
        }}
        onBlur={(e) => {
          const to = e.relatedTarget as Node | null;
          if (to && document.querySelector('.dt-popover')?.contains(to)) return;
          commit(text);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!open) {
              setOpen(true);
              return;
            }
            const dir = e.key === 'ArrowDown' ? 1 : -1;
            const base = activeIdx < 0 ? 0 : activeIdx + dir;
            const idx = Math.max(0, Math.min(slots.length - 1, base));
            const next = slots[idx];
            if (next) {
              setText(next);
              emit(next);
            }
          } else if (e.key === 'Enter') {
            commit(text);
            setOpen(false);
          } else if (e.key === 'Escape' && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      <button
        type="button"
        className="dt-icon-btn"
        tabIndex={-1}
        disabled={disabled}
        aria-label={(ariaLabel ? ariaLabel + ': ' : '') + 'выбрать время'}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((v) => !v)}
      >
        <ClockIcon />
      </button>
      {open && (
        <Popover anchor={wrapRef} onClose={() => { setOpen(false); skipFocusOpen.current = true; inputRef.current?.focus(); }} label="Выбор времени" className="dt-time-popover">
          <div ref={listRef} className="dt-slots" role="listbox" aria-label="Время">
            {slots.map((s, i) => {
              const disabledSlot = Boolean(minTime && s < minTime);
              const active = i === activeIdx;
              return (
                <button
                  key={s}
                  type="button"
                  role="option"
                  aria-selected={s === value}
                  data-active={active ? 'true' : undefined}
                  disabled={disabledSlot}
                  className={'dt-slot' + (s === value ? ' is-selected' : '') + (active && s !== value ? ' is-near' : '')}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(s)}
                >
                  {s}
                </button>
              );
            })}
          </div>
          <div className="dt-quick">
            <button type="button" className="dt-quick-clear" onMouseDown={(e) => e.preventDefault()} onClick={() => pick('')}>Очистить</button>
          </div>
        </Popover>
      )}
    </span>
  );
};

interface MonthProps {
  value?: string;
  onChange?: Change;
  className?: string;
  disabled?: boolean;
  'aria-label'?: string;
}

export const RuMonthInput: React.FC<MonthProps> = ({ value = '', onChange, className, disabled, 'aria-label': ariaLabel }) => {
  const m = /^(\d{4})-(\d{2})$/.exec(value || '');
  const now = new Date();
  const year = m ? Number(m[1]) : now.getFullYear();
  const month = m ? Number(m[2]) : now.getMonth() + 1;
  const [open, setOpen] = useState(false);
  const [viewYear, setViewYear] = useState(year);
  const wrapRef = useRef<HTMLSpanElement>(null);

  const emit = (y: number, mo: number) => {
    onChange?.({ target: { value: String(y).padStart(4, '0') + '-' + String(mo).padStart(2, '0') } });
    setOpen(false);
  };

  return (
    <span ref={wrapRef} className={'dt-field dt-month ru-month' + (className ? ' ' + className : '')} data-ru-date="month">
      <button
        type="button"
        className="dt-month-btn"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setViewYear(year);
          setOpen((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span>{MONTHS[month - 1]} {year}</span>
        <CalendarIcon />
      </button>
      {open && (
        <Popover anchor={wrapRef} onClose={() => setOpen(false)} label="Выбор месяца">
          <div className="dt-cal">
            <div className="dt-cal-head">
              <button type="button" className="dt-nav" aria-label="Предыдущий год" onClick={() => setViewYear((y) => y - 1)}>‹</button>
              <div className="dt-cal-title">{viewYear}</div>
              <button type="button" className="dt-nav" aria-label="Следующий год" onClick={() => setViewYear((y) => y + 1)}>›</button>
            </div>
            <div className="dt-months">
              {MONTHS_SHORT.map((label, i) => {
                const selected = Boolean(m) && viewYear === year && i + 1 === month;
                const current = viewYear === now.getFullYear() && i === now.getMonth();
                return (
                  <button
                    key={label}
                    type="button"
                    className={'dt-month-cell' + (selected ? ' is-selected' : '') + (current ? ' is-today' : '')}
                    aria-pressed={selected}
                    onClick={() => emit(viewYear, i + 1)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div className="dt-quick">
              <button type="button" onClick={() => emit(now.getFullYear(), now.getMonth() + 1)}>Текущий месяц</button>
            </div>
          </div>
        </Popover>
      )}
    </span>
  );
};

interface DateTimeProps extends DateProps {
  /** Date used when the user sets a time while the date is empty (end follows start). */
  fallbackDate?: string;
}

export const RuDateTimeInput: React.FC<DateTimeProps> = ({ value = '', onChange, className, disabled, required, fallbackDate, 'data-field': dataField, 'aria-label': ariaLabel }) => {
  const { date, time } = splitDateTime(value);
  const looseTime = !date && /^\d{2}:\d{2}$/.test(value) ? value : '';

  const emit = (d: string, t: string) => {
    if (!d) {
      onChange?.({ target: { value: t ? t : '' } });
      return;
    }
    onChange?.({ target: { value: joinDateTime(d, t) } });
  };

  return (
    <span className={'ru-datetime dt-datetime' + (className ? ' ' + className : '')} data-ru-date="datetime">
      <RuDateInput
        value={date}
        disabled={disabled}
        required={required}
        data-field={dataField}
        aria-label={ariaLabel ? ariaLabel + ', дата' : 'Дата'}
        onChange={(e) => emit(e.target.value || (fallbackDate ?? ''), time || looseTime)}
      />
      <RuTimeInput
        value={time || looseTime}
        disabled={disabled}
        date={date || fallbackDate}
        aria-label={ariaLabel ? ariaLabel + ', время' : 'Время'}
        onChange={(e) => emit(date || fallbackDate || '', e.target.value)}
      />
    </span>
  );
};

const PRESETS: { id: RangePreset; label: string }[] = [
  { id: 'today', label: 'Сегодня' },
  { id: 'week', label: 'Неделя' },
  { id: 'month', label: 'Месяц' },
];

export const DateRangePresets: React.FC<{
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
}> = ({ from, to, onChange }) => (
  <span className="dt-range-presets" role="group" aria-label="Быстрый период">
    {PRESETS.map((p) => {
      const r = rangePreset(p.id);
      const active = from === r.from && to === r.to;
      return (
        <button
          key={p.id}
          type="button"
          className={'dt-preset' + (active ? ' is-active' : '')}
          aria-pressed={active}
          onClick={() => onChange(r.from, r.to)}
        >
          {p.label}
        </button>
      );
    })}
  </span>
);

export { clampEndTime, syncEndTimeAfterStartChange };
