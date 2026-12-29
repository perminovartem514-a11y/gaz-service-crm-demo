import React, { useEffect, useState } from 'react';

const MONTHS = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

type Change = (e: { target: { value: string } }) => void;

function isoToRu(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return '';
  return m[3] + '.' + m[2] + '.' + m[1];
}

function ruToIso(text: string): string | null {
  const t = text.trim();
  if (!t) return '';
  const m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(t);
  if (!m) return null;
  const d = Number(m[1]);
  const mo = Number(m[2]);
  const y = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return String(y).padStart(4, '0') + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
}

function maskDate(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return digits.slice(0, 2) + '.' + digits.slice(2);
  return digits.slice(0, 2) + '.' + digits.slice(2, 4) + '.' + digits.slice(4);
}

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
  useEffect(() => {
    setText(isoToRu(value));
    setBad(false);
  }, [value]);

  const commit = (next: string) => {
    const iso = ruToIso(next);
    if (iso === null) {
      setBad(next.trim().length > 0);
      return;
    }
    setBad(false);
    if (iso !== value) onChange?.({ target: { value: iso } });
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      placeholder="дд.мм.гггг"
      className={'ru-date-input' + (className ? ' ' + className : '') + (bad ? ' ru-date-bad' : '')}
      value={text}
      required={required}
      disabled={disabled}
      id={id}
      name={name}
      aria-label={ariaLabel}
      aria-invalid={bad || undefined}
      data-field={dataField}
      title={title}
      data-ru-date="date"
      onChange={(e) => {
        const next = maskDate(e.target.value);
        setText(next);
        if (next === '' || ruToIso(next) !== null) commit(next);
        else setBad(false);
      }}
      onBlur={() => commit(text)}
    />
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
  const year = m ? Number(m[1]) : new Date().getFullYear();
  const month = m ? Number(m[2]) : new Date().getMonth() + 1;
  const years: number[] = [];
  for (let y = year - 6; y <= year + 6; y++) years.push(y);
  const emit = (y: number, mo: number) => {
    onChange?.({ target: { value: String(y).padStart(4, '0') + '-' + String(mo).padStart(2, '0') } });
  };
  return (
    <span className={'ru-month' + (className ? ' ' + className : '')} data-ru-date="month">
      <select
        aria-label={ariaLabel ? ariaLabel + ', месяц' : 'Месяц'}
        value={month}
        disabled={disabled}
        onChange={(e) => emit(year, Number(e.target.value))}
      >
        {MONTHS.map((label, i) => (
          <option key={label} value={i + 1}>{label}</option>
        ))}
      </select>
      <select
        aria-label={ariaLabel ? ariaLabel + ', год' : 'Год'}
        value={year}
        disabled={disabled}
        onChange={(e) => emit(Number(e.target.value), month)}
      >
        {years.map((y) => (
          <option key={y} value={y}>{y}</option>
        ))}
      </select>
    </span>
  );
};

interface DateTimeProps extends DateProps {}

export const RuDateTimeInput: React.FC<DateTimeProps> = ({ value = '', onChange, className, disabled, required, 'data-field': dataField, 'aria-label': ariaLabel }) => {
  const [datePart, timePartRaw] = (value || '').split('T');
  const timePart = (timePartRaw || '').slice(0, 5);
  const [timeText, setTimeText] = useState(timePart);
  useEffect(() => setTimeText(timePart), [timePart]);

  const emit = (d: string, t: string) => {
    if (!d) {
      onChange?.({ target: { value: '' } });
      return;
    }
    const time = /^\d{2}:\d{2}$/.test(t) ? t : '00:00';
    onChange?.({ target: { value: d + 'T' + time } });
  };

  return (
    <span className={'ru-datetime' + (className ? ' ' + className : '')} data-ru-date="datetime">
      <RuDateInput
        value={datePart || ''}
        disabled={disabled}
        required={required}
        data-field={dataField}
        aria-label={ariaLabel ? ariaLabel + ', дата' : 'Дата'}
        onChange={(e) => emit(e.target.value, timeText || timePart || '00:00')}
      />
      <input
        type="text"
        inputMode="numeric"
        className="ru-time-input"
        placeholder="чч:мм"
        aria-label={ariaLabel ? ariaLabel + ', время' : 'Время'}
        value={timeText}
        disabled={disabled}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 4);
          const next = digits.length <= 2 ? digits : digits.slice(0, 2) + ':' + digits.slice(2);
          setTimeText(next);
          if (/^([01]\d|2[0-3]):[0-5]\d$/.test(next) && datePart) emit(datePart, next);
        }}
        onBlur={() => {
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(timeText)) setTimeText(timePart);
        }}
      />
    </span>
  );
};

export const RuTimeInput: React.FC<{
  value?: string;
  onChange?: Change;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  'data-field'?: string;
  'aria-label'?: string;
}> = ({ value = '', onChange, className, disabled, required, 'data-field': dataField, 'aria-label': ariaLabel }) => {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const commit = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    let next = raw;
    if (digits.length === 3) next = '0' + digits[0] + ':' + digits.slice(1);
    else if (digits.length === 4) next = digits.slice(0, 2) + ':' + digits.slice(2);
    else if (digits.length === 1 || digits.length === 2) next = digits.padStart(2, '0') + ':00';
    const m = /^(\d{2}):(\d{2})$/.exec(next);
    if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) {
      setText(value);
      return;
    }
    setText(next);
    if (next !== value) onChange?.({ target: { value: next } });
  };
  return (
    <input
      type="text"
      inputMode="numeric"
      className={className}
      data-field={dataField}
      data-ru-time=""
      aria-label={ariaLabel}
      placeholder="чч:мм"
      disabled={disabled}
      required={required}
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={(e) => commit(e.target.value)}
    />
  );
};
