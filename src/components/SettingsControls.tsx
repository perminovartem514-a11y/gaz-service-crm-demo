import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDecimalInput, parseDecimalInput } from '../logic/markupRanges';

const cx = (...names: (string | undefined | false)[]) => names.filter(Boolean).join(' ');

export const SettingsInput: React.FC<React.ComponentPropsWithRef<'input'> & { suffix?: string }> = ({ className, type = 'text', suffix, ...props }) => {
  if (type === 'hidden') return <input type={type} className={className} {...props} />;
  const kind = type === 'checkbox' || type === 'radio'
    ? 'sf-choice sf-' + type
    : type === 'color' ? 'sf-color'
    : type === 'file' ? 'sf-file'
    : type === 'number' ? 'sf-control sf-number'
    : 'sf-control';
  const input = <input data-settings-control={type} type={type} className={cx(kind, suffix && 'sf-has-suffix sf-decimal', className)} {...props} />;
  if (!suffix) return input;
  return (
    <span className={'sf-decimal-wrap ' + (suffix === '%' ? 'sf-percent' : 'sf-unit')} data-suffix={suffix}>
      {input}
      <span className="sf-suffix" aria-hidden="true">{suffix}</span>
    </span>
  );
};

export const SettingsSelect: React.FC<React.ComponentPropsWithRef<'select'>> = ({ className, ...props }) => (
  <select data-settings-control="select" className={cx('sf-control sf-select', className)} {...props} />
);

export const SettingsTextarea: React.FC<React.ComponentPropsWithRef<'textarea'>> = ({ className, ...props }) => (
  <textarea data-settings-control="textarea" className={cx('sf-control sf-textarea', className)} {...props} />
);

interface DecimalProps {
  value: number;
  onValueChange: (value: number) => void;
  label: string;
  suffix?: string;
  kind?: 'money' | 'percent';
  invalid?: boolean;
}

export const SettingsDecimalInput: React.FC<DecimalProps> = ({
  value, onValueChange, label, suffix, kind = 'percent', invalid = false,
}) => {
  const toText = (n: number) => Number.isFinite(n) ? formatDecimalInput(String(n)) : '';
  const [text, setText] = useState(() => toText(value));
  const focused = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const caret = useRef<number | null>(null);

  useEffect(() => {
    if (!focused.current || !Object.is(parseDecimalInput(text), value)) {
      if (focused.current && Number.isNaN(value) && Number.isNaN(parseDecimalInput(text))) return;
      setText(toText(value));
    }
  }, [value]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (el && caret.current !== null && document.activeElement === el) {
      el.setSelectionRange(caret.current, caret.current);
    }
    caret.current = null;
  }, [text]);

  const change = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const position = e.target.selectionStart ?? raw.length;
    const parsed = parseDecimalInput(raw);
    if (parsed === null) {
      e.target.value = text;
      return;
    }
    const formatted = formatDecimalInput(raw);
    const significant = raw.slice(0, position).replace(/\s/g, '').length;
    let next = 0;
    let seen = 0;
    while (next < formatted.length && seen < significant) {
      if (!/\s/.test(formatted[next]!)) seen++;
      next++;
    }
    caret.current = next;
    e.target.value = formatted;
    elRestore(e.target, next);
    setText(formatted);
    onValueChange(parsed);
  };

  const input = (
    <SettingsInput
      ref={inputRef}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      aria-label={label}
      aria-invalid={invalid || !Number.isFinite(value) || undefined}
      className={'sf-decimal' + (suffix ? ' sf-has-suffix' : '')}
      onFocus={(e) => {
        focused.current = true;
        e.currentTarget.select();
      }}
      onChange={change}
      onBlur={() => {
        focused.current = false;
        if (Number.isFinite(value)) setText(toText(value));
      }}
    />
  );

  return (
    <span className={'sf-decimal-wrap sf-' + kind + (invalid || !Number.isFinite(value) ? ' is-invalid' : '')}>
      {input}
      {suffix && <span className="sf-suffix" aria-hidden="true">{suffix}</span>}
    </span>
  );
};

function elRestore(el: HTMLInputElement, position: number) {
  el.setSelectionRange(position, position);
}

type IconName = 'up' | 'down' | 'delete' | 'edit' | 'close';

const paths: Record<IconName, React.ReactNode> = {
  up: <path d="M12 19V5m-6 6 6-6 6 6" />,
  down: <path d="M12 5v14m-6-6 6 6 6-6" />,
  delete: <><path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3" /></>,
  edit: <><path d="m15 5 4 4M4 20l4-.8L20 7a2.8 2.8 0 0 0-4-4L4.8 15 4 20Z" /></>,
  close: <path d="M6 6l12 12M18 6 6 18" />,
};

export const SettingsIconButton: React.FC<
  Omit<React.ComponentPropsWithRef<'button'>, 'children'> & { icon: IconName; label: string }
> = ({ icon, label, className, title, onMouseEnter, onMouseLeave, onFocus, onBlur, onClick, ...props }) => {
  const [tip, setTip] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const text = title || label;

  const show = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const below = r.top < 100;
    setTip({
      left: Math.max(100, Math.min(window.innerWidth - 100, r.left + r.width / 2)),
      top: below ? r.bottom + 6 : r.top - 6,
      below,
    });
  };

  useEffect(() => {
    if (!tip) return;
    const hide = () => setTip(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('keydown', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('keydown', hide);
    };
  }, [tip]);

  return (
    <>
      <button
        {...props}
        type="button"
        className={cx('icon-action-btn sf-icon', (icon === 'delete') && 'danger', className)}
        aria-label={label}
        onMouseEnter={(e) => { show(e.currentTarget); onMouseEnter?.(e); }}
        onMouseLeave={(e) => { setTip(null); onMouseLeave?.(e); }}
        onFocus={(e) => { if (e.currentTarget.matches(':focus-visible')) show(e.currentTarget); onFocus?.(e); }}
        onBlur={(e) => { setTip(null); onBlur?.(e); }}
        onClick={(e) => { setTip(null); onClick?.(e); }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {paths[icon]}
        </svg>
      </button>
      {tip && createPortal(
        <span
          role="tooltip"
          className={'sf-tooltip' + (tip.below ? ' is-below' : '')}
          style={{ left: tip.left, top: tip.top }}
        >
          {text}
        </span>,
        document.body
      )}
    </>
  );
};

export const SettingsAddButton: React.FC<React.ComponentPropsWithRef<'button'>> = ({ children, className, type = 'button', ...props }) => (
  <button {...props} type={type} className={cx('sf-add', className)}>
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    {children}
  </button>
);

export const SettingsDefaultChoice: React.FC<{
  checked: boolean;
  name: string;
  label: string;
  onSelect: () => void;
}> = ({ checked, name, label, onSelect }) => (
  <label className={'sf-default' + (checked ? ' is-selected' : '')} title={checked ? 'Используется по умолчанию' : 'Сделать по умолчанию'}>
    <SettingsInput type="radio" name={name} checked={checked} onChange={onSelect} aria-label={'По умолчанию: ' + label} />
    <span className={checked ? 'sf-default-text' : 'sr-only'}>{checked ? 'Основной' : 'По умолчанию'}</span>
  </label>
);
