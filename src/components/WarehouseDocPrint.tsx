import React, { useState } from 'react';
import type { CrmSettings, StockAdjustment, StockReceipt, StockTransfer, WarehouseItem } from '../types';
import { buildDefaultSettings } from '../types';
import { formatPrintDate, formatPrintMoney, formatPrintQty } from '../logic/printFormat';
import { PrintHeader, PrintNote, PrintParties, PrintPreview, PrintSection, PrintSignatures, PrintTable, PrintTotals, type PrintColumn } from './PrintDocument';

type Doc =
  | { kind: 'receipt'; doc: StockReceipt; index: number }
  | { kind: 'transfer'; doc: StockTransfer }
  | { kind: 'adjustment'; doc: StockAdjustment; index: number };

const money = (n: number) => formatPrintMoney(n).replace(' ₽', '');

export const WarehouseDocPrintButton: React.FC<{ doc: Doc; settings?: CrmSettings }> = ({ doc, settings }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="icon-btn-sm" title="Печать документа" aria-label="Печать документа" onClick={() => setOpen(true)}>🖨</button>
      {open && <WarehouseDocPrint doc={doc} settings={settings ?? buildDefaultSettings()} onClose={() => setOpen(false)} />}
    </>
  );
};

const WarehouseDocPrint: React.FC<{ doc: Doc; settings: CrmSettings; onClose: () => void }> = ({ doc, settings, onClose }) => {
  const pr = settings.printSettings;
  const showOem = pr?.showOemColumn !== false;
  const showPrice = pr?.showPriceColumn !== false;
  const showSum = pr?.showSumColumn !== false;

  if (doc.kind === 'receipt') {
    const r = doc.doc;
    const total = r.qty * r.purchasePrice;
    type Row = { name: string; qty: number; price: number };
    const cols: PrintColumn<Row>[] = [
      { key: 'n', title: '№', width: '32px', align: 'center', render: () => 1 },
      { key: 'name', title: 'Наименование товара', render: (x) => x.name },
      { key: 'qty', title: 'Кол-во', width: '90px', align: 'right', render: (x) => formatPrintQty(x.qty) },
      ...(showPrice ? [{ key: 'price', title: 'Цена, ₽', width: '100px', align: 'right' as const, render: (x: Row) => money(x.price) }] : []),
      ...(showSum ? [{ key: 'sum', title: 'Сумма, ₽', width: '110px', align: 'right' as const, render: (x: Row) => money(x.qty * x.price) }] : []),
    ];
    const number = r.number ?? String(doc.index);
    return (
      <PrintPreview open title="Приходная накладная" subtitle={'№ ' + number} onClose={onClose}>
        <PrintHeader settings={settings} title="Приходная накладная" number={number} date={formatPrintDate(r.date)} meta={r.invoiceNumber ? ['Накладная поставщика № ' + r.invoiceNumber + (r.invoiceDate ? ' от ' + formatPrintDate(r.invoiceDate) : '')] : []} />
        <PrintParties items={[
          { label: 'Поставщик', lines: [<strong key="s">{r.supplier || '—'}</strong>] },
          { label: 'Получатель', lines: [<strong key="c">{settings.companyName}</strong>, 'Склад: ' + (r.warehouse || 'Основной склад')] },
        ]} />
        <PrintSection><PrintTable columns={cols} rows={[{ name: r.itemName, qty: r.qty, price: r.purchasePrice }]} /></PrintSection>
        <PrintTotals rows={[]} total={total} countText="Всего наименований: 1" />
        {r.comment ? <PrintNote title="Комментарий" text={r.comment} /> : null}
        <PrintSignatures items={[{ caption: 'Сдал (поставщик)' }, { caption: 'Принял', name: r.createdBy || undefined, stamp: true }]} />
      </PrintPreview>
    );
  }

  if (doc.kind === 'transfer') {
    const t = doc.doc;
    type Row = StockTransfer['lines'][number];
    const cols: PrintColumn<Row>[] = [
      { key: 'n', title: '№', width: '32px', align: 'center', render: (_x, i) => i + 1 },
      { key: 'name', title: 'Наименование товара', render: (x) => x.name },
      ...(showOem ? [{ key: 'oem', title: 'Артикул', width: '140px', render: (x: Row) => x.oem || '—' }] : []),
      { key: 'qty', title: 'Кол-во', width: '80px', align: 'right', render: (x) => formatPrintQty(x.qty) },
      { key: 'unit', title: 'Ед.', width: '50px', align: 'center', render: (x) => x.unit },
    ];
    const qty = t.lines.reduce((s, l) => s + l.qty, 0);
    return (
      <PrintPreview open title="Накладная на перемещение" subtitle={'№ ' + t.number} onClose={onClose}>
        <PrintHeader settings={settings} title="Накладная на перемещение" number={t.number} date={formatPrintDate(t.date)} />
        <PrintParties items={[
          { label: 'Склад-отправитель', lines: [<strong key="f">{t.fromWarehouse}</strong>] },
          { label: 'Склад-получатель', lines: [<strong key="t">{t.toWarehouse}</strong>] },
        ]} />
        <PrintSection><PrintTable columns={cols} rows={t.lines} /></PrintSection>
        <div className="pd-words"><div>Всего наименований: {t.lines.length}, количество: {formatPrintQty(qty)}</div></div>
        {t.comment ? <PrintNote title="Комментарий" text={t.comment} /> : null}
        <PrintSignatures items={[{ caption: 'Отпустил' }, { caption: 'Получил' }]} />
      </PrintPreview>
    );
  }

  const a = doc.doc;
  type Row = { name: string; oem: string; accounting: number; fact: number; deviation: number; price: number; total: number };
  const rows: Row[] = a.lines && a.lines.length
    ? a.lines.map((l) => ({ name: l.name, oem: l.oem, accounting: l.accountingQty, fact: l.factQty, deviation: l.deviation, price: l.price, total: l.total }))
    : [{ name: a.itemName, oem: '', accounting: a.prevQty, fact: a.newQty, deviation: a.delta, price: a.delta !== 0 && a.totalAmount !== undefined ? Math.abs(a.totalAmount / a.delta) : 0, total: a.totalAmount ?? 0 }];
  const cols: PrintColumn<Row>[] = [
    { key: 'n', title: '№', width: '32px', align: 'center', render: (_x, i) => i + 1 },
    { key: 'name', title: 'Наименование товара', render: (x) => x.name },
    ...(showOem ? [{ key: 'oem', title: 'Артикул', width: '120px', render: (x: Row) => x.oem || '—' }] : []),
    { key: 'acc', title: 'По учёту', width: '76px', align: 'right', render: (x) => formatPrintQty(x.accounting) },
    { key: 'fact', title: 'Факт', width: '70px', align: 'right', render: (x) => formatPrintQty(x.fact) },
    { key: 'dev', title: 'Отклонение', width: '90px', align: 'right', render: (x) => (x.deviation > 0 ? '+' : '') + formatPrintQty(x.deviation) },
    ...(showPrice ? [{ key: 'price', title: 'Цена, ₽', width: '90px', align: 'right' as const, render: (x: Row) => (x.price ? money(x.price) : '—') }] : []),
    ...(showSum ? [{ key: 'sum', title: 'Сумма, ₽', width: '100px', align: 'right' as const, render: (x: Row) => money(x.total) }] : []),
  ];
  const total = rows.reduce((s, r) => s + r.total, 0);
  const writeOff = rows.every((r) => r.deviation <= 0);
  const number = a.number ?? String(doc.index);
  const title = writeOff ? 'Акт списания товара' : 'Акт корректировки остатков';
  return (
    <PrintPreview open title={title} subtitle={'№ ' + number} onClose={onClose}>
      <PrintHeader settings={settings} title={title} number={number} date={formatPrintDate(a.date)} />
      <PrintParties items={[
        { label: 'Организация', lines: [<strong key="c">{settings.companyName}</strong>, 'Склад: ' + (a.warehouse || 'Основной склад')] },
        { label: 'Основание', lines: [<strong key="o">{a.counterparty || 'Инвентаризация'}</strong>, a.reason || ''] },
      ]} />
      <PrintSection><PrintTable columns={cols} rows={rows} /></PrintSection>
      <PrintTotals rows={[]} total={Math.abs(total)} totalLabel={writeOff ? 'Итого списано на сумму' : 'Итого по акту'} countText={'Всего наименований: ' + rows.length} />
      <PrintSignatures items={[{ caption: 'Ответственное лицо', name: a.createdBy || undefined, stamp: true }, { caption: 'Руководитель', name: settings.companyDirector || undefined }]} />
    </PrintPreview>
  );
};

export const PriceTagsPrint: React.FC<{ items: WarehouseItem[]; settings?: CrmSettings }> = ({ items, settings }) => {
  const [open, setOpen] = useState(false);
  const eff = settings ?? buildDefaultSettings();
  const today = new Date();
  const date = String(today.getDate()).padStart(2, '0') + '.' + String(today.getMonth() + 1).padStart(2, '0') + '.' + today.getFullYear();
  return (
    <>
      <button type="button" className="btn-outline" onClick={() => setOpen(true)}>Ценники</button>
      {open && (
        <PrintPreview open title="Ценники" subtitle={'Товаров: ' + items.length} onClose={() => setOpen(false)}>
          <div className="pd-tags-head">
            <strong>{eff.companyName}</strong>
            <span>Ценники на {date}</span>
          </div>
          {items.length === 0 && <p className="pd-empty-block">Нет товаров для печати.</p>}
          <div className="pd-tags">
            {items.map((item) => (
              <div key={item.id} className="pd-tag">
                <div className="pd-tag-company">{eff.companyName}</div>
                <div className="pd-tag-name">{item.name}</div>
                <div className="pd-tag-meta">{item.oem ? 'Арт. ' + item.oem : ''}{item.manufacturer ? (item.oem ? ' · ' : '') + item.manufacturer : ''}</div>
                <div className="pd-tag-price">{formatPrintMoney(item.salePrice)}<span> / {item.unit}</span></div>
                <div className="pd-tag-date">{date}</div>
              </div>
            ))}
          </div>
        </PrintPreview>
      )}
    </>
  );
};
