import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { CrmSettings } from '../types';
import { companyRequisites, formatPrintMoney, moneyToWords } from '../logic/printFormat';

interface PrintPreviewProps {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  toolbar?: React.ReactNode;
  landscape?: boolean;
  children: React.ReactNode;
}

/** Shared preview window. Rendered in a portal so print CSS can hide the whole app and print only the sheet. */
export const PrintPreview: React.FC<PrintPreviewProps> = ({ open, title, subtitle, onClose, toolbar, landscape, children }) => {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    document.body.classList.add('print-preview-open');
    if (landscape) document.body.classList.add('print-landscape');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeRef.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      document.body.classList.remove('print-preview-open');
      document.body.classList.remove('print-landscape');
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open, landscape]);

  if (!open) return null;
  return createPortal(
    <div className="print-root" role="dialog" aria-modal="true" aria-label={'Предпросмотр: ' + title}>
      <div className="print-toolbar no-print">
        <div className="print-toolbar-title">
          <strong>{title}</strong>
          {subtitle ? <span> · {subtitle}</span> : null}
        </div>
        {toolbar ? <div className="print-toolbar-forms">{toolbar}</div> : null}
        <div className="print-toolbar-actions">
          <button type="button" className="btn-primary" onClick={() => window.print()}>Печать</button>
          <button type="button" className="btn-secondary" onClick={onClose}>Закрыть</button>
        </div>
      </div>
      <div className={'print-stage' + (landscape ? ' is-landscape' : '')}>
        <article className={'pd' + (landscape ? ' pd-landscape' : '')}>{children}</article>
      </div>
    </div>,
    document.body
  );
};

export const PrintHeader: React.FC<{
  settings: CrmSettings;
  title: string;
  number?: string;
  date?: string;
  meta?: string[];
}> = ({ settings, title, number, date, meta = [] }) => {
  const c = companyRequisites(settings);
  return (
    <header className="pd-header">
      <div className="pd-company">
        {c.logo ? <img src={c.logo} alt="" className="pd-logo" /> : null}
        <div className="pd-company-name">{c.name}</div>
        {c.headerNote ? <div className="pd-company-line">{c.headerNote}</div> : null}
        {c.lines.map((line) => <div key={line} className="pd-company-line">{line}</div>)}
      </div>
      <div className="pd-doc">
        <h1 className="pd-title">{title}</h1>
        {(number || date) && (
          <div className="pd-number">
            {number ? '№ ' + number : ''}{number && date ? ' ' : ''}{date ? 'от ' + date : ''}
          </div>
        )}
        {meta.map((m) => <div key={m} className="pd-meta">{m}</div>)}
      </div>
    </header>
  );
};

export const PrintParties: React.FC<{ items: { label: string; lines: React.ReactNode[] }[] }> = ({ items }) => (
  <div className={'pd-parties' + (items.length === 1 ? ' is-single' : '')}>
    {items.map((item) => (
      <div key={item.label} className="pd-party">
        <div className="pd-party-label">{item.label}</div>
        {item.lines.filter((l) => l !== null && l !== undefined && l !== '').map((line, i) => (
          <div key={i} className={i === 0 ? 'pd-party-main' : 'pd-party-line'}>{line}</div>
        ))}
      </div>
    ))}
  </div>
);

export interface PrintColumn<T> {
  key: string;
  title: string;
  align?: 'left' | 'right' | 'center';
  width?: string;
  render: (row: T, index: number) => React.ReactNode;
}

export function PrintTable<T>({ columns, rows, empty = 'Нет позиций', footer }: {
  columns: PrintColumn<T>[];
  rows: T[];
  empty?: string;
  footer?: React.ReactNode;
}) {
  return (
    <table className="pd-table">
      <colgroup>
        {columns.map((c) => <col key={c.key} style={c.width ? { width: c.width } : undefined} />)}
      </colgroup>
      <thead>
        <tr>
          {columns.map((c) => <th key={c.key} className={c.align === 'right' ? 'num' : c.align === 'center' ? 'ctr' : undefined}>{c.title}</th>)}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 && (
          <tr><td colSpan={columns.length} className="pd-empty">{empty}</td></tr>
        )}
        {rows.map((row, i) => (
          <tr key={i}>
            {columns.map((c) => <td key={c.key} className={c.align === 'right' ? 'num' : c.align === 'center' ? 'ctr' : undefined}>{c.render(row, i)}</td>)}
          </tr>
        ))}
      </tbody>
      {footer ? <tfoot>{footer}</tfoot> : null}
    </table>
  );
}

export const PrintSection: React.FC<{ title?: string; children: React.ReactNode; className?: string }> = ({ title, children, className }) => (
  <section className={'pd-section' + (className ? ' ' + className : '')}>
    {title ? <h2 className="pd-section-title">{title}</h2> : null}
    {children}
  </section>
);

export const PrintTotals: React.FC<{
  rows: { label: string; value: number; muted?: boolean }[];
  total: number;
  totalLabel?: string;
  words?: boolean;
  countText?: string;
}> = ({ rows, total, totalLabel = 'Итого', words = true, countText }) => (
  <div className="pd-totals-wrap">
    <div className="pd-totals">
      {rows.map((r) => (
        <div key={r.label} className={'pd-total-row' + (r.muted ? ' is-muted' : '')}>
          <span>{r.label}</span>
          <span className="num">{formatPrintMoney(r.value)}</span>
        </div>
      ))}
      <div className="pd-total-row pd-total-grand">
        <span>{totalLabel}:</span>
        <span className="num">{formatPrintMoney(total)}</span>
      </div>
    </div>
    {(words || countText) && (
      <div className="pd-words">
        {countText ? <div>{countText}</div> : null}
        {words ? <div>Сумма прописью: <strong>{moneyToWords(total)}</strong></div> : null}
      </div>
    )}
  </div>
);

export const PrintNote: React.FC<{ title?: string; text: string }> = ({ title, text }) => (
  <div className="pd-note">
    {title ? <div className="pd-note-title">{title}</div> : null}
    <div className="pd-note-text">{text}</div>
  </div>
);

export const PrintSignatures: React.FC<{ items: { caption: string; name?: string; stamp?: boolean }[] }> = ({ items }) => (
  <div className="pd-signatures" style={{ gridTemplateColumns: 'repeat(' + Math.max(1, items.length) + ', minmax(0, 1fr))' }}>
    {items.map((s) => (
      <div key={s.caption} className="pd-sign">
        <div className="pd-sign-caption">{s.caption}</div>
        <div className="pd-sign-line">
          <span className="pd-sign-mark">______________</span>
          <span className="pd-sign-name">{s.name ? '/ ' + s.name + ' /' : '/ ______________ /'}</span>
        </div>
        {s.stamp ? <div className="pd-stamp">М.П.</div> : null}
      </div>
    ))}
  </div>
);
