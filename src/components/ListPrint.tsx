import React, { useMemo, useState } from 'react';
import type { CrmSettings } from '../types';
import { buildDefaultSettings } from '../types';
import { formatPrintDate } from '../logic/printFormat';
import { PrintHeader, PrintPreview, PrintSignatures } from './PrintDocument';

export interface CapturedTable {
  headers: string[];
  rows: string[][];
}

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

function cellText(cell: HTMLElement): string {
  const clone = cell.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('input, select, button, svg').forEach((el) => {
    if (el instanceof HTMLInputElement) {
      const span = document.createElement('span');
      span.textContent = el.type === 'checkbox' ? (el.checked ? 'да' : '') : el.value;
      el.replaceWith(span);
    } else if (el instanceof HTMLSelectElement) {
      const span = document.createElement('span');
      span.textContent = el.selectedOptions[0]?.textContent ?? '';
      el.replaceWith(span);
    } else if (el.tagName.toLowerCase() === 'button') {
      const span = document.createElement('span');
      span.textContent = el.textContent ?? '';
      el.replaceWith(span);
    } else {
      el.remove();
    }
  });
  return clean(clone.textContent ?? '');
}

/** Reads the tables currently shown in a section so the printout matches the filters on screen. */
export function captureTables(scope: ParentNode): CapturedTable[] {
  const tables = Array.from(scope.querySelectorAll('table')).filter((t) => {
    if (t.closest('.print-root')) return false;
    return t.getClientRects().length > 0;
  });
  const captured: CapturedTable[] = tables.map((table) => {
    const headRow = table.querySelector('thead tr');
    const headers = headRow
      ? Array.from(headRow.querySelectorAll('th, td')).flatMap((c) => Array(Math.max(1, (c as HTMLTableCellElement).colSpan)).fill(clean(c.textContent ?? '')))
      : [];
    const rows = Array.from(table.querySelectorAll('tbody tr'))
      .filter((tr) => !tr.querySelector('.empty-table-cell'))
      .map((tr) => Array.from(tr.children).flatMap((c) => Array(Math.max(1, (c as HTMLTableCellElement).colSpan)).fill(cellText(c as HTMLElement))));
    const width = Math.max(headers.length, ...rows.map((r) => r.length), 0);
    const drop = new Set<number>();
    headers.forEach((h, i) => {
      const action = /^(действия|печать)$/i.test(h);
    if (action && rows.every((r) => !r[i] || /^[✎✕×▾🖨\s]*$/u.test(r[i] ?? ''))) drop.add(i);
    });
    const ruDate = (v: string) => v.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, '$3.$2.$1');
    const keep = (arr: string[]) => Array.from({ length: width }, (_, i) => ruDate(arr[i] ?? '')).filter((_, i) => !drop.has(i));
    return { headers: keep(headers), rows: rows.map(keep) };
  }).filter((t) => t.headers.length > 0 || t.rows.length > 0);
  const visible = (el: Element) => (el as HTMLElement).getClientRects().length > 0 && !el.closest('.print-root');
  const kpis = Array.from(scope.querySelectorAll('.kpi-card')).filter(visible).map((card) => [
    clean(card.querySelector('.kpi-label')?.textContent ?? ''),
    clean(card.querySelector('.kpi-val')?.textContent ?? ''),
    clean(card.querySelector('.kpi-sub')?.textContent ?? ''),
  ]);
  if (kpis.length) captured.unshift({ headers: ['Показатель', 'Значение', 'Пояснение'], rows: kpis });
  Array.from(scope.querySelectorAll('.chart-panel')).filter(visible).forEach((panel) => {
    const rows = Array.from(panel.querySelectorAll('.funnel-row')).map((row) => [
      clean(row.querySelector('.funnel-meta span')?.textContent ?? ''),
      clean(row.querySelector('.funnel-meta strong')?.textContent ?? ''),
    ]);
    if (rows.length) captured.push({ headers: [clean(panel.querySelector('h3')?.textContent ?? 'Показатели'), 'Значение'], rows });
  });
  return captured;
}

export const ListPrintButton: React.FC<{
  settings?: CrmSettings;
  title: string;
  subtitle?: string;
  label?: string;
  className?: string;
  landscape?: boolean;
  signatures?: { caption: string; stamp?: boolean }[];
  period?: () => string;
}> = ({ settings, title, subtitle, label = 'Печать', className = 'btn-outline', landscape, signatures, period }) => {
  const [tables, setTables] = useState<CapturedTable[] | null>(null);
  const [resolvedTitle, setResolvedTitle] = useState(title);
  const eff = settings ?? buildDefaultSettings();

  const open = (e: React.MouseEvent<HTMLButtonElement>) => {
    const scope = e.currentTarget.closest('.tab-page, .modal-card, main') ?? document;
    setTables(captureTables(scope));
    const active = scope.querySelector('.report-tabs-strip .active, .crm-tabs .active, .subtab-btn.active');
    const activeLabel = active ? clean(active.textContent ?? '').replace(/\s*\(\d+\)$/, '') : '';
    setResolvedTitle(title === 'auto' && activeLabel ? activeLabel : title);
  };

  const today = useMemo(() => {
    const d = new Date();
    return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear();
  }, [tables]);

  const wide = landscape ?? Boolean(tables?.some((t) => t.headers.length > 6));

  return (
    <>
      <button type="button" className={className} onClick={open}>{label}</button>
      {tables && (
        <PrintPreview open title={resolvedTitle} subtitle={subtitle} landscape={wide} onClose={() => setTables(null)}>
          <PrintHeader
            settings={eff}
            title={resolvedTitle}
            date={today}
            meta={period ? [period()].filter(Boolean) : []}
          />
          {tables.length === 0 && <p className="pd-empty-block">Нет данных для печати.</p>}
          {tables.map((t, ti) => (
            <table key={ti} className={'pd-table' + (t.headers.length > 12 ? ' pd-table-dense' : '')}>
              <thead>
                <tr>{t.headers.map((h, i) => <th key={i}>{h}</th>)}</tr>
              </thead>
              <tbody>
                {t.rows.length === 0 && <tr><td colSpan={Math.max(1, t.headers.length)} className="pd-empty">Нет записей</td></tr>}
                {t.rows.map((r, ri) => (
                  <tr key={ri}>{r.map((c, ci) => <td key={ci} className={/^[-+−]?[\d\s\u00a0\u202f.,]+(₽|%|шт|л|кг|ч)?$/.test(c) ? 'num' : undefined}>{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          ))}
          {signatures && signatures.length > 0 ? <PrintSignatures items={signatures} /> : null}
        </PrintPreview>
      )}
    </>
  );
};

export { formatPrintDate };
