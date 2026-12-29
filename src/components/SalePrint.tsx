import React from 'react';
import type { CrmSettings, Sale, SaleLine } from '../types';
import { calcSaleLineTotal, calcSaleTotals } from '../logic/sales';
import { formatPrintDate, formatPrintMoney, formatPrintQty } from '../logic/printFormat';
import { PrintHeader, PrintNote, PrintParties, PrintPreview, PrintSection, PrintSignatures, PrintTable, PrintTotals, type PrintColumn } from './PrintDocument';

export type SalePrintType = 'torg12' | 'upd' | 'invoice' | 'receipt';

export const SALE_PRINT_FORMS: { id: SalePrintType; label: string }[] = [
  { id: 'torg12', label: 'ТОРГ-12' },
  { id: 'upd', label: 'УПД' },
  { id: 'invoice', label: 'Счёт' },
  { id: 'receipt', label: 'Товарный чек' },
];

const TITLES: Record<SalePrintType, string> = {
  torg12: 'Товарная накладная (ТОРГ-12)',
  upd: 'Универсальный передаточный документ',
  invoice: 'Счёт на оплату',
  receipt: 'Товарный чек',
};

export const SalePrint: React.FC<{
  sale: Sale;
  form: SalePrintType;
  settings: CrmSettings;
  onForm: (form: SalePrintType) => void;
  onClose: () => void;
}> = ({ sale, form, settings, onForm, onClose }) => {
  const pr = settings.printSettings;
  const totals = calcSaleTotals(sale);
  const lineDiscount = sale.lines.some((l) => l.discountPct > 0);
  const showOem = pr?.showOemColumn !== false;
  const showQty = pr?.showQtyColumn !== false;
  const showPrice = pr?.showPriceColumn !== false;
  const showSum = pr?.showSumColumn !== false;
  const money = (n: number) => formatPrintMoney(n).replace(' ₽', '');

  const columns: PrintColumn<SaleLine>[] = [
    { key: 'n', title: '№', width: '32px', align: 'center', render: (_r, i) => i + 1 },
    { key: 'name', title: 'Наименование товара', render: (l) => l.name },
    ...(showOem ? [{ key: 'oem', title: 'Артикул', width: '130px', render: (l: SaleLine) => l.oem || '—' }] : []),
    ...(showQty ? [{ key: 'qty', title: 'Кол-во', width: '70px', align: 'right' as const, render: (l: SaleLine) => formatPrintQty(l.qty) }] : []),
    ...(showQty ? [{ key: 'unit', title: 'Ед.', width: '46px', align: 'center' as const, render: (l: SaleLine) => l.unit }] : []),
    ...(showPrice ? [{ key: 'price', title: 'Цена, ₽', width: '90px', align: 'right' as const, render: (l: SaleLine) => money(l.price) }] : []),
    ...(showPrice && lineDiscount ? [{ key: 'disc', title: 'Скидка', width: '64px', align: 'right' as const, render: (l: SaleLine) => (l.discountPct ? formatPrintQty(l.discountPct) + ' %' : '—') }] : []),
    ...(showSum ? [{ key: 'sum', title: 'Сумма, ₽', width: '100px', align: 'right' as const, render: (l: SaleLine) => money(calcSaleLineTotal(l)) }] : []),
  ];

  const rows: { label: string; value: number; muted?: boolean }[] = [];
  const gross = sale.lines.reduce((s, l) => s + l.qty * l.price, 0);
  const lineDiscountRub = Math.round((gross - totals.subtotal) * 100) / 100;
  if (lineDiscountRub > 0 || totals.discountRub > 0) rows.push({ label: 'Сумма без скидки:', value: gross });
  if (lineDiscountRub > 0) rows.push({ label: 'Скидка по строкам:', value: -lineDiscountRub, muted: true });
  if (totals.discountRub > 0) rows.push({ label: 'Скидка (' + formatPrintQty(sale.discountPct) + ' %):', value: -totals.discountRub, muted: true });

  const seller = [
    <strong key="s">{settings.companyName}</strong>,
    pr?.showRequisites !== false && settings.companyInn ? 'ИНН ' + settings.companyInn + (settings.companyKpp && !/кпп/i.test(settings.companyInn) ? ', КПП ' + settings.companyKpp : '') : '',
    settings.companyAddress || '',
    settings.companyPhone ? 'Тел.: ' + settings.companyPhone : '',
  ];
  const bank = form === 'invoice'
    ? [settings.companyBank ? 'Банк: ' + settings.companyBank : '', settings.companyBik ? 'БИК: ' + settings.companyBik : '', settings.companyAccount ? 'р/с: ' + settings.companyAccount : ''].filter(Boolean)
    : [];

  return (
    <PrintPreview
      open
      title={TITLES[form]}
      subtitle={'Продажа № ' + sale.number}
      onClose={onClose}
      toolbar={
        <div className="print-form-switch" role="tablist" aria-label="Печатная форма">
          {SALE_PRINT_FORMS.map((f) => (
            <button key={f.id} type="button" role="tab" aria-selected={form === f.id} className={'print-form-btn' + (form === f.id ? ' active' : '')} onClick={() => onForm(f.id)}>
              {f.label}
            </button>
          ))}
        </div>
      }
    >
      <PrintHeader settings={settings} title={TITLES[form]} number={sale.number} date={formatPrintDate(sale.date)} />
      {bank.length > 0 && pr?.showRequisites !== false && (
        <PrintSection title="Реквизиты для оплаты"><div className="pd-bank">{bank.map((b) => <div key={b}>{b}</div>)}</div></PrintSection>
      )}
      <PrintParties
        items={[
          { label: 'Поставщик', lines: seller },
          { label: form === 'invoice' ? 'Плательщик' : 'Покупатель', lines: [<strong key="b">{sale.clientName || 'Розничный покупатель'}</strong>, sale.discountCard ? 'Дисконтная карта: ' + sale.discountCard : ''] },
        ]}
      />
      <PrintSection>
        <PrintTable columns={columns} rows={sale.lines} empty="В продаже нет товаров" />
      </PrintSection>
      <PrintTotals rows={rows} total={totals.total} countText={'Всего наименований: ' + totals.positions + ', количество: ' + formatPrintQty(totals.qty)} />
      {sale.comment ? <PrintNote title="Комментарий" text={sale.comment} /> : null}
      <PrintSignatures
        items={
          form === 'receipt'
            ? [{ caption: 'Продавец', stamp: true }, { caption: 'Покупатель' }]
            : [{ caption: 'Отпустил', stamp: true }, { caption: 'Получил', name: sale.clientName || undefined }]
        }
      />
    </PrintPreview>
  );
};
