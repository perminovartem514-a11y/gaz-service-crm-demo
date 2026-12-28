import React from 'react';
import {
  CrmSettings,
  WorkOrder,
  formatMoneyExact,
  formatQty,
  formatRuDateTime,
  getStatusMeta,
} from '../types';
import { calcLineTotal, calcWorkOrderTotals } from '../logic/math';

export const PRINT_FORMS = [
  'Заказ-наряд',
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

export const PrintPreviewModal: React.FC<PrintPreviewModalProps> = ({
  open,
  formType,
  order,
  settings,
  onClose,
}) => {
  if (!open || !formType || !order) return null;

  const totals = calcWorkOrderTotals(order);
  const statusMeta = getStatusMeta(settings.statuses, order.status);
  const postName = settings.posts.find((p) => p.id === order.postId)?.name ?? `Пост №${order.postId}`;
  const docDate = formatRuDateTime(order.startDateTime);

  const isConsent = formType === 'Согласие на обработку персональных данных';
  const isInspection = formType === 'Акт осмотра' || formType === 'Акт приемки' || formType === 'Диагностика';

  return (
    <div className="modal-backdrop print-modal-backdrop" onClick={onClose}>
      <div className="print-modal" onClick={(e) => e.stopPropagation()}>
        <div className="print-modal-bar no-print">
          <div>
            <strong>{formType}</strong> · Заказ-наряд № {order.number}
          </div>
          <div className="print-modal-actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => window.print()}
            >
              Печать / Сохранить PDF
            </button>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Закрыть
            </button>
          </div>
        </div>

        <div className="print-sheet">
          <div className="print-sheet-header">
            <div>
              {settings.printSettings?.showLogo !== false && settings.companyLogo ? (
                <img src={settings.companyLogo} alt="" className="print-logo" />
              ) : null}
              <div className="print-company-name">{settings.companyName}</div>
              {settings.printSettings?.headerNote ? <div className="print-company-meta">{settings.printSettings.headerNote}</div> : null}
              {settings.printSettings?.showRequisites !== false && (
                <div className="print-company-meta">ИНН {settings.companyInn}{settings.companyKpp ? ' / КПП ' + settings.companyKpp : ''}</div>
              )}
              <div className="print-company-meta">{settings.companyAddress}</div>
              <div className="print-company-meta">Тел.: {settings.companyPhone}</div>
            </div>
            <div className="print-doc-badge">
              <div className="print-doc-title">{formType}</div>
              <div className="print-doc-num">№ {order.number} от {docDate}</div>
              <div className="print-doc-status">Статус: {statusMeta.label}</div>
            </div>
          </div>

          <div className="print-info-grid">
            <div className="print-info-box">
              <div className="print-info-label">Заказчик (Контрагент)</div>
              <div><strong>{order.clientName || 'Не указан'}</strong></div>
              <div>Тел.: {order.clientPhone || '—'}</div>
              {order.discountCard && <div>Карта: {order.discountCard}</div>}
            </div>
            <div className="print-info-box">
              <div className="print-info-label">Автомобиль</div>
              <div>
                <strong>{order.vehicleModel || '—'}</strong>
                {order.vehicleYear ? ` (${order.vehicleYear} г.)` : ''}
              </div>
              <div>Гос. номер: <strong>{order.vehiclePlate || '—'}</strong> · Пост: {postName}</div>
              <div>VIN: {order.vehicleVin || '—'} · Пробег: {order.mileage > 0 ? `${order.mileage.toLocaleString('ru-RU')} км` : '—'}</div>
            </div>
          </div>

          {isConsent ? (
            <div className="print-consent-body">
              <p>
                Я, <strong>{order.clientName || '______________________________'}</strong> (тел. {order.clientPhone || '________________'}),
                действуя свободно, своей волей и в своём интересе, в соответствии с требованиями Федерального закона от 27.07.2006 № 152-ФЗ
                «О персональных данных», даю согласие <strong>{settings.companyName}</strong> ({settings.companyAddress}) на обработку моих
                персональных данных (ФИО, номер телефона, сведения о транспортном средстве: марка, модель, гос. номер, VIN, история обслуживания)
                в целях оформления и исполнения заказ-наряда № {order.number}, гарантийного обслуживания и информирования о готовности автомобиля.
              </p>
              <p>
                Настоящее согласие действует до момента его отзыва путём направления письменного заявления по адресу исполнителя.
              </p>
            </div>
          ) : (
            <>
              {(order.appealReason || order.comment) && (
                <div className="print-note-box">
                  {order.appealReason && (
                    <div><strong>Причина обращения:</strong> {order.appealReason}</div>
                  )}
                  {order.comment && (
                    <div><strong>Комментарий:</strong> {order.comment}</div>
                  )}
                </div>
              )}

              {isInspection && (
                <div className="print-inspection-box">
                  <div className="print-section-title">Ведомость осмотра / приёмки ТС</div>
                  <div className="print-inspection-grid" style={{ whiteSpace: 'pre-line' }}>
                    {settings.printSettings?.inspectionText || 'Уровень топлива: [ ] 1/4  [ ] 1/2  [ ] 3/4  [ ] Полный'}
                  </div>
                </div>
              )}

              {order.services.length > 0 && (
                <div className="print-section">
                  <div className="print-section-title">Выполненные работы и услуги</div>
                  <table className="print-table">
                    <thead>
                      <tr>
                        <th style={{ width: 32 }}>№</th>
                        <th>Наименование услуги</th>
                        {settings.printSettings?.showExecutorColumn !== false && <th>Исполнитель</th>}
                        {settings.printSettings?.showQtyColumn !== false && <th className="num">Кол-во</th>}
                        {settings.printSettings?.showPriceColumn !== false && <th className="num">Цена</th>}
                        {settings.printSettings?.showSumColumn !== false && <th className="num">Сумма</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {order.services.map((s, idx) => (
                        <tr key={s.id}>
                          <td>{idx + 1}</td>
                          <td>{s.name}</td>
                          {settings.printSettings?.showExecutorColumn !== false && <td>{s.executorName || '—'}</td>}
                          {settings.printSettings?.showQtyColumn !== false && <td className="num">{formatQty(s.qty)}</td>}
                          {settings.printSettings?.showPriceColumn !== false && <td className="num">{formatMoneyExact(s.price)}</td>}
                          {settings.printSettings?.showSumColumn !== false && <td className="num">{formatMoneyExact(calcLineTotal(s.qty, s.price, s.discountPct))}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {order.products.length > 0 && (
                <div className="print-section">
                  <div className="print-section-title">Запасные части и расходные материалы</div>
                  <table className="print-table">
                    <thead>
                      <tr>
                        <th style={{ width: 32 }}>№</th>
                        <th>Наименование</th>
                        {settings.printSettings?.showOemColumn !== false && <th>Артикул</th>}
                        {settings.printSettings?.showQtyColumn !== false && <th className="num">Кол-во</th>}
                        {settings.printSettings?.showPriceColumn !== false && <th className="num">Цена</th>}
                        {settings.printSettings?.showSumColumn !== false && <th className="num">Сумма</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {order.products.map((p, idx) => (
                        <tr key={p.id}>
                          <td>{idx + 1}</td>
                          <td>
                            {p.name}
                            {p.stockGroup === 'client' ? ' (товар клиента)' : ''}
                          </td>
                          {settings.printSettings?.showOemColumn !== false && <td>{p.oem || '—'}</td>}
                          {settings.printSettings?.showQtyColumn !== false && <td className="num">{formatQty(p.qty)} {p.unit}</td>}
                          {settings.printSettings?.showPriceColumn !== false && <td className="num">{formatMoneyExact(p.price)}</td>}
                          {settings.printSettings?.showSumColumn !== false && <td className="num">{formatMoneyExact(calcLineTotal(p.qty, p.price, p.discountPct))}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="print-totals">
                <div><span>Услуги:</span> <strong>{formatMoneyExact(totals.servicesTotal)}</strong></div>
                <div><span>Товары и запчасти:</span> <strong>{formatMoneyExact(totals.productsTotal)}</strong></div>
                <div className="print-totals-grand">
                  <span>Итого:</span> <strong>{formatMoneyExact(totals.grandTotal)}</strong>
                </div>
              </div>

              {(order.recommendationsText || order.recommendations.length > 0) && (
                <div className="print-note-box">
                  <strong>Рекомендации сервиса:</strong>{' '}
                  {[
                    order.recommendationsText,
                    ...order.recommendations.map((r) => r.text),
                  ]
                    .filter(Boolean)
                    .join('; ')}
                </div>
              )}
            </>
          )}

          {settings.printSettings?.actText ? <div className="print-note-box" style={{ whiteSpace: 'pre-line' }}>{settings.printSettings.actText}</div> : null}
          {!isConsent && settings.printSettings?.showWarranty !== false && settings.warrantyText && (
            <div className="print-note-box" style={{ whiteSpace: 'pre-line', marginTop: 12 }}>
              <strong>Условия гарантии:</strong>
              <div>{settings.warrantyText}</div>
            </div>
          )}

          <div className="print-signatures">
            <div>
              <div className="print-sign-line"></div>
              <div className="print-sign-caption">{settings.printSettings?.executorSignature || 'Исполнитель (мастер-приёмщик) / М.П.'}</div>
            </div>
            <div>
              <div className="print-sign-line"></div>
              <div className="print-sign-caption">{settings.printSettings?.clientSignature || 'Заказчик'}{order.clientName ? ' (' + order.clientName + ')' : ''} </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
