import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TimesheetCode } from '../types';
import {
  TS_CYCLE,
  TS_LABELS,
  formatTimesheetDay,
  nextTimesheetCode,
  timesheetClass,
} from '../logic/timesheet';

export const TimesheetLegend: React.FC = () => (
  <ul className="ts-legend" aria-label="Обозначения табеля">
    {TS_CYCLE.map((code) => (
      <li key={code || 'empty'}>
        <span className={'ts-chip ' + timesheetClass(code)} aria-hidden="true">{code || '·'}</span>
        <span>{TS_LABELS[code]}</span>
      </li>
    ))}
  </ul>
);

interface TimesheetCellProps {
  staffName: string;
  month: string;
  day: number;
  code: TimesheetCode;
  onChange: (code: TimesheetCode) => void;
}

export const TimesheetCell: React.FC<TimesheetCellProps> = ({ staffName, month, day, code, onChange }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0 });
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const date = formatTimesheetDay(month, day);
  const label = date + ': ' + TS_LABELS[code] + '. Нажмите, чтобы выбрать другую отметку';

  const close = (restoreFocus = true) => {
    setOpen(false);
    if (restoreFocus) buttonRef.current?.focus({ preventScroll: true });
  };

  const place = () => {
    const b = buttonRef.current;
    const m = menuRef.current;
    if (!b || !m) return;
    const r = b.getBoundingClientRect();
    const w = m.offsetWidth;
    const h = m.offsetHeight;
    const gap = 6;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, window.innerWidth - w - 8));
    let top = r.bottom + gap;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - gap);
    setPos({ top, left });
  };

  useLayoutEffect(() => {
    if (!open) return;
    place();
    const selected = menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]');
    (selected ?? menuRef.current?.querySelector<HTMLButtonElement>('button'))?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || buttonRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      place();
    };
    const onResize = () => place();
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  const onMenuKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? []);
    const idx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = e.key === 'ArrowDown' ? (idx + 1) % items.length : (idx - 1 + items.length) % items.length;
      items[next]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={'ts-cell-btn ' + timesheetClass(code)}
        title={label}
        aria-label={staffName + ', ' + label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-ts-day={day}
        onClick={(e) => {
          if (e.shiftKey) {
            setOpen(false);
            onChange(nextTimesheetCode(code));
            return;
          }
          setOpen((v) => !v);
        }}
      >
        {code || '·'}
      </button>
      {open && createPortal(
        <div
          ref={menuRef}
          className="ts-popover no-print"
          role="menu"
          aria-label={staffName + ', ' + date}
          style={{ top: pos.top, left: pos.left }}
          onKeyDown={onMenuKey}
        >
          <div className="ts-popover-head">
            <strong>{date}</strong>
            <span>{staffName}</span>
          </div>
          {TS_CYCLE.map((c) => (
            <button
              key={c || 'empty'}
              type="button"
              role="menuitemradio"
              aria-checked={c === code}
              className={'ts-option' + (c === code ? ' selected' : '')}
              data-ts-code={c}
              onClick={() => {
                if (c !== code) onChange(c);
                close();
              }}
            >
              <span className={'ts-chip ' + timesheetClass(c)} aria-hidden="true">{c || '·'}</span>
              <span className="ts-option-label">{TS_LABELS[c]}</span>
              {c === code && <span className="ts-option-check" aria-hidden="true">✓</span>}
            </button>
          ))}
        </div>,
        document.body
      )}
    </>
  );
};
