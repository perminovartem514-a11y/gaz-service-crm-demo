import React from 'react';
import type { CrmSettings, WorkOrder, WorkOrderProductLine, WorkOrderServiceLine } from '../types';
import { calcLineTotal, calcWorkOrderTotals } from '../logic/math';
import { formatPrintDate, formatPrintMoney, formatPrintQty } from '../logic/printFormat';
import {
  PrintHeader,
  PrintNote,
  PrintParties,
  PrintPreview,
  PrintSection,
  PrintSignatures,
  PrintTable,
  PrintTotals,
  type PrintColumn,
} from './PrintDocument';

export const PRINT_FORMS = [
  'Заказ-наряд',
  'Заказ-наряд (механику)',
  'Предварительный заказ-наряд',
  'Акт приемки',
  'ТОРГ-12',
  'Акт выполненных работ',
  'Акт осмотра',
  'Счет на оплату',
  'Счет фактура',
  'УПД',
  'Согласие на обработку персональных данных',
  'Диагностика',
  'Калькуляция',
] as const;

export type PrintFormType = (typeof PRINT_FORMS)[number];

interface PrintPreviewModalProps {
  open: boolean;
  formType: PrintFormType | null;
  order: WorkOrder | null;
  settings: CrmSettings;
  onClose: () => void;
}

const TITLES: Record<PrintFormType, string> = {
  'Заказ-наряд': 'Заказ-наряд',
  'Заказ-наряд (механику)': 'Заказ-наряд в работу',
  'Предварительный заказ-наряд': 'Предварительный заказ-наряд',
  'Акт приемки': 'Акт приёмки автомобиля',
  'ТОРГ-12': 'Товарная накладная (ТОРГ-12)',
  'Акт выполненных работ': 'Акт выполненных работ',
  'Акт осмотра': 'Акт осмотра автомобиля',
  'Счет на оплату': 'Счёт на оплату',
  'Счет фактура': 'Счёт-фактура',
  'УПД': 'Универсальный передаточный документ',
  'Согласие на обработку персональных данных': 'Согласие на обработку персональных данных',
  'Диагностика': 'Диагностическая карта',
  'Калькуляция': 'Калькуляция стоимости ремонта',
};

function discountLabel(type: string | undefined, value: number | undefined, pct: number): string {
  if (type === 'rub') return formatPrintMoney(value ?? 0);
  const v = value !== undefined ? value : pct;
  return formatPrintQty(v) + ' %';
}

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({ open, formType, order, settings, onClose }) => {
  if (!open || !formType || !order) return null;

  const pr = settings.printSettings;
  const totals = calcWorkOrderTotals(order);
  const postName = settings.posts.find((p) => p.id === order.postId)?.name ?? 'Пост №' + order.postId;
  const docDate = formatPrintDate(order.startDateTime || order.createdAt);
  const mechanic = formType === 'Заказ-наряд (механику)';
  const preliminary = formType === 'Предварительный заказ-наряд';
  const consent = formType === 'Согласие на обработку персональных данных';
  const inspection = formType === 'Акт осмотра' || formType === 'Акт приемки' || formType === 'Диагностика';
  const goodsOnly = formType === 'ТОРГ-12';
  const invoice = formType === 'Счет на оплату';
  const act = formType === 'Акт выполненных работ';

  const showExecutor = pr?.showExecutorColumn !== false && !goodsOnly;
  const showOem = pr?.showOemColumn !== false;
  const showQty = pr?.showQtyColumn !== false;
  const showPrice = pr?.showPriceColumn !== false && !mechanic;
  const showSum = pr?.showSumColumn !== false && !mechanic;
  const showWarranty = pr?.showWarranty !== false && !consent && !mechanic;

  const services = goodsOnly ? [] : order.services;
  const products = order.products;
  const svcLineDiscount = services.some((s) => s.discountPct > 0);
  const prodLineDiscount = products.some((p) => p.discountPct > 0);

  const serviceColumns: PrintColumn<WorkOrderServiceLine>[] = [
    { key: 'n', title: '№', width: '32px', align: 'center', render: (_r, i) => i + 1 },
    { key: 'name', title: 'Наименование работ (услуг)', render: (s) => s.name },
    ...(showExecutor ? [{ key: 'exec', title: 'Исполнитель', width: '150px', render: (s: WorkOrderServiceLine) => s.executorName || '—' }] : []),
    ...(showQty ? [{ key: 'qty', title: 'Кол-во', width: '64px', align: 'right' as const, render: (s: WorkOrderServiceLine) => formatPrintQty(s.qty) }] : []),
    ...(showPrice ? [{ key: 'price', title: 'Цена, ₽', width: '90px', align: 'right' as const, render: (s: WorkOrderServiceLine) => formatPrintMoney(s.price).replace(' ₽', '') }] : []),
    ...(showPrice && svcLineDiscount ? [{ key: 'disc', title: 'Скидка', width: '64px', align: 'right' as const, render: (s: WorkOrderServiceLine) => (s.discountPct ? formatPrintQty(s.discountPct) + ' %' : '—') }] : []),
    ...(showSum ? [{ key: 'sum', title: 'Сумма, ₽', width: '100px', align: 'right' as const, render: (s: WorkOrderServiceLine) => formatPrintMoney(calcLineTotal(s.qty, s.price, s.discountPct)).replace(' ₽', '') }] : []),
  ];

  const productColumns: PrintColumn<WorkOrderProductLine>[] = [
    { key: 'n', title: '№', width: '32px', align: 'center', render: (_r, i) => i + 1 },
    { key: 'name', title: 'Наименование', render: (p) => p.name + (p.stockGroup === 'client' ? ' (материал заказчика)' : '') },
    ...(showOem ? [{ key: 'oem', title: 'Артикул', width: '130px', render: (p: WorkOrderProductLine) => p.oem || '—' }] : []),
    ...(showQty ? [{ key: 'qty', title: 'Кол-во', width: '80px', align: 'right' as const, render: (p: WorkOrderProductLine) => formatPrintQty(p.qty) + ' ' + p.unit }] : []),
    ...(showPrice ? [{ key: 'price', title: 'Цена, ₽', width: '90px', align: 'right' as const, render: (p: WorkOrderProductLine) => formatPrintMoney(p.price).replace(' ₽', '') }] : []),
    ...(showPrice && prodLineDiscount ? [{ key: 'disc', title: 'Скидка', width: '64px', align: 'right' as const, render: (p: WorkOrderProductLine) => (p.discountPct ? formatPrintQty(p.discountPct) + ' %' : '—') }] : []),
    ...(showSum ? [{ key: 'sum', title: 'Сумма, ₽', width: '100px', align: 'right' as const, render: (p: WorkOrderProductLine) => formatPrintMoney(calcLineTotal(p.qty, p.price, p.discountPct)).replace(' ₽', '') }] : []),
  ];

  const totalRows: { label: string; value: number; muted?: boolean }[] = [];
  if (!goodsOnly) {
    totalRows.push({ label: 'Работы и услуги:', value: totals.servicesSubtotal });
    if (totals.servicesDiscountRub > 0) {
      totalRows.push({ label: 'Скидка на услуги (' + discountLabel(order.serviceDiscountType, order.serviceDiscountValue, order.serviceDiscountPct) + '):', value: -totals.servicesDiscountRub, muted: true });
    }
  }
  totalRows.push({ label: 'Запасные части и материалы:', value: totals.productsSubtotal });
  if (totals.productsDiscountRub > 0) {
    totalRows.push({ label: 'Скидка на товары (' + discountLabel(order.productDiscountType, order.productDiscountValue, order.productDiscountPct) + '):', value: -totals.productsDiscountRub, muted: true });
  }
  const grand = goodsOnly ? totals.productsTotal : totals.grandTotal;
  const positions = services.length + products.length;

  const clientLines: React.ReactNode[] = [
    <strong key="n">{order.clientName || 'Не указан'}</strong>,
    order.clientPhone ? 'Тел.: ' + order.clientPhone : '',
    order.discountCard ? 'Дисконтная карта: ' + order.discountCard : '',
  ];
  const vehicleLines: React.ReactNode[] = [
    <strong key="v">{(order.vehicleModel || '—') + (order.vehicleYear ? ' (' + order.vehicleYear + ' г.)' : '')}</strong>,
    'Гос. номер: ' + (order.vehiclePlate || '—'),
    'VIN: ' + (order.vehicleVin || '—') + (order.vehicleBody ? ' · Кузов: ' + order.vehicleBody : ''),
    'Пробег: ' + (order.mileage > 0 ? formatPrintQty(order.mileage) + ' км' : '—'),
  ];

  const bankLines = invoice
    ? [
        settings.companyBank ? 'Банк: ' + settings.companyBank : '',
        settings.companyBik ? 'БИК: ' + settings.companyBik : '',
        settings.companyAccount ? 'Расчётный счёт: ' + settings.companyAccount : '',
      ].filter(Boolean)
    : [];

  const recommendations = [order.recommendationsText, ...order.recommendations.map((r) => r.text)].filter(Boolean).join('; ');

  return (
    <PrintPreview open={open} title={TITLES[formType]} subtitle={'Заказ-наряд № ' + order.number} onClose={onClose}>
      <PrintHeader
        settings={settings}
        title={TITLES[formType]}
        number={order.number}
        date={docDate}
        meta={mechanic ? ['Для механика · ' + postName] : preliminary ? ['Предварительный расчёт'] : []}
      />

      {invoice && bankLines.length > 0 && settings.printSettings?.showRequisites !== false && (
        <PrintSection title="Реквизиты для оплаты">
          <div className="pd-bank">{bankLines.map((l) => <div key={l}>{l}</div>)}</div>
        </PrintSection>
      )}

      <PrintParties
        items={[
          { label: invoice ? 'Плательщик' : goodsOnly ? 'Покупатель' : 'Заказчик', lines: clientLines },
          { label: 'Автомобиль', lines: [...vehicleLines, mechanic ? 'Пост: ' + postName : ''] },
        ]}
      />

      {(order.appealReason || (order.comment && !mechanic)) && (
        <PrintNote
          text={[order.appealReason ? 'Причина обращения: ' + order.appealReason : '', order.comment && !mechanic ? 'Комментарий: ' + order.comment : ''].filter(Boolean).join('\n')}
        />
      )}
      {mechanic && order.comment ? <PrintNote title="Комментарий для механика" text={order.comment} /> : null}

      {consent ? (
        <PrintSection>
          <div className="pd-consent">
            <p>
              Я, <strong>{order.clientName || '______________________________'}</strong>
              {order.clientPhone ? ' (тел. ' + order.clientPhone + ')' : ''}, действуя свободно, своей волей и в своём интересе,
              в соответствии с требованиями Федерального закона от 27.07.2006 № 152-ФЗ «О персональных данных», даю согласие{' '}
              <strong>{settings.companyName}</strong>
              {settings.companyAddress ? ' (' + settings.companyAddress + ')' : ''} на обработку моих персональных данных
              (ФИО, номер телефона, сведения о транспортном средстве: марка, модель, государственный номер, VIN, история обслуживания)
              в целях оформления и исполнения заказ-наряда № {order.number}, гарантийного обслуживания и информирования о готовности автомобиля.
            </p>
            <p>Настоящее согласие действует до момента его отзыва путём направления письменного заявления по адресу исполнителя.</p>
          </div>
        </PrintSection>
      ) : (
        <>
          {inspection && (
            <PrintSection title={formType === 'Диагностика' ? 'Результаты диагностики' : 'Состояние автомобиля при приёмке'}>
              <div className="pd-inspection">
                {pr?.inspectionText || 'Уровень топлива: [ ] 1/4  [ ] 1/2  [ ] 3/4  [ ] Полный\nВнешние повреждения: ______________________________\nКомплектность: ____________________________________'}
              </div>
            </PrintSection>
          )}

          {services.length > 0 && (
            <PrintSection title={preliminary || formType === 'Калькуляция' ? 'Работы и услуги (предварительно)' : 'Выполненные работы и услуги'}>
              <PrintTable columns={serviceColumns} rows={services} />
            </PrintSection>
          )}

          {products.length > 0 && (
            <PrintSection title="Запасные части и расходные материалы">
              <PrintTable columns={productColumns} rows={products} />
            </PrintSection>
          )}

          {services.length === 0 && products.length === 0 && (
            <PrintSection><p className="pd-empty-block">В заказ-наряде нет работ и товаров.</p></PrintSection>
          )}

          {!mechanic && (
            <PrintTotals
              rows={totalRows}
              total={grand}
              countText={'Всего наименований: ' + positions}
            />
          )}

          {preliminary && (
            <PrintNote text="Предварительный заказ-наряд. Стоимость и перечень работ могут быть уточнены после диагностики и согласования с заказчиком." />
          )}
          {mechanic && (
            <PrintNote text="Экземпляр для механика. Отметки о выполнении: _______________________________________________" />
          )}

          {recommendations && (
            <PrintNote title="Рекомендации сервиса" text={recommendations} />
          )}
        </>
      )}

      {pr?.actText && (act || formType === 'Акт приемки') ? <PrintNote text={pr.actText} /> : null}
      {showWarranty && settings.warrantyText ? <PrintNote title="Условия гарантии" text={settings.warrantyText} /> : null}

      <PrintSignatures
        items={
          mechanic
            ? [
                { caption: 'Мастер-приёмщик', stamp: true },
                { caption: 'Механик (работы выполнил)' },
              ]
            : consent
              ? [{ caption: 'Субъект персональных данных (заказчик)', name: order.clientName || undefined }]
              : [
                  { caption: pr?.executorSignature || 'Исполнитель', stamp: true },
                  { caption: pr?.clientSignature || 'Заказчик', name: order.clientName || undefined },
                ]
        }
      />
    </PrintPreview>
  );
};
