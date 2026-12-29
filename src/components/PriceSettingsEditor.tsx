import React from 'react';
import { makeId } from '../types';
import type { CrmSettings } from '../types';
import { useConfirm } from './ConfirmDialog';
import { moveItem } from './DirectoryEditor';
import { formatPriceNumber, validateMarkupRules } from '../logic/markupRanges';
import { SettingsAddButton, SettingsDecimalInput, SettingsDefaultChoice, SettingsIconButton, SettingsInput, SettingsSelect } from './SettingsControls';

interface Props {
  draft: CrmSettings;
  update: (patch: Partial<CrmSettings>) => void;
  current: () => CrmSettings;
}

export const PriceSettingsEditor: React.FC<Props> = ({ draft, update, current }) => {
  const { ask, confirm } = useConfirm();
  const priceTypes = draft.priceTypes ?? [];
  const rules = draft.markupRules ?? [];
  const cards = draft.discountCards ?? [];
  const issues = validateMarkupRules(rules);

  const addRange = () => {
    const gap = validateMarkupRules(rules).find((issue) => issue.kind === 'gap');
    if (gap) {
      const sorted = [...rules].sort((a, b) => a.priceFrom - b.priceFrom);
      let end = -0.01;
      for (const rule of sorted) {
        const from = Math.round((end + 0.01) * 100) / 100;
        if (rule.priceFrom > from + 0.001 && (end >= 0 || rule.priceFrom > 0.01)) {
          update({ markupRules: [...rules, {
            id: makeId('mr'),
            priceFrom: Math.max(0, from),
            priceTo: Math.round((rule.priceFrom - 0.01) * 100) / 100,
            markupPct: 30,
          }] });
          return;
        }
        end = Math.max(end, rule.priceTo);
      }
    }
    const validEnds = rules.map((r) => r.priceTo).filter(Number.isFinite);
    const last = rules.length ? [...rules].sort((a, b) => b.priceTo - a.priceTo)[0] : undefined;
    const from = validEnds.length ? Math.round((Math.max(...validEnds) + 0.01) * 100) / 100 : 0;
    update({
      markupRules: [...rules, {
        id: makeId('mr'),
        priceFrom: from,
        priceTo: Math.round((from + 1000) * 100) / 100,
        markupPct: last && Number.isFinite(last.markupPct) ? last.markupPct : 30,
      }],
    });
  };

  return (
    <div className="settings-stack">
      <div className="settings-card sf-editor">
        <div className="sf-editor-head">
          <h3>Типы цен</h3>
          <p>Выбранный по умолчанию тип цены подставляется в новые документы.</p>
        </div>
        <table className="sf-table sf-price-types" role="table" aria-label="Типы цен">
          <thead role="rowgroup"><tr role="row">
            <th role="columnheader" scope="col">Название</th>
            <th role="columnheader" scope="col">Наценка</th>
            <th role="columnheader" scope="col" className="sf-center">По умолчанию</th>
            <th role="columnheader" scope="col" className="sf-center">Порядок</th>
            <th role="columnheader" scope="col" className="sf-center"><span className="sr-only">Действия</span><span aria-hidden="true">Действия</span></th>
          </tr></thead>
          <tbody role="rowgroup">
            {priceTypes.map((pt, index) => (
              <tr role="row" key={pt.id}>
                <td role="cell" className="sf-cell-name">
                  <SettingsInput className="sf-full" value={pt.name} aria-label="Название типа цены" aria-invalid={!pt.name.trim() || undefined}
                    onChange={(e) => update({ priceTypes: priceTypes.map((x) => x.id === pt.id ? { ...x, name: e.target.value } : x) })} />
                </td>
                <td role="cell" className="sf-cell-markup">
                  <span className="sf-mobile-label">Наценка</span>
                  <SettingsDecimalInput label={'Наценка %: ' + pt.name} value={pt.markupPct} suffix="%" invalid={!Number.isFinite(pt.markupPct)}
                    onValueChange={(markupPct) => update({ priceTypes: priceTypes.map((x) => x.id === pt.id ? { ...x, markupPct } : x) })} />
                </td>
                <td role="cell" className="sf-cell-default">
                  <span className="sf-mobile-label">По умолчанию</span>
                  <SettingsDefaultChoice checked={Boolean(pt.isDefault)} name="defaultPrice" label={pt.name}
                    onSelect={() => update({ priceTypes: priceTypes.map((x) => ({ ...x, isDefault: x.id === pt.id })) })} />
                </td>
                <td role="cell" className="sf-cell-order">
                  <div className="sf-actions">
                    <SettingsIconButton icon="up" label={'Поднять тип цены ' + pt.name} disabled={index === 0} onClick={() => update({ priceTypes: moveItem(priceTypes, pt.id, -1) })} />
                    <SettingsIconButton icon="down" label={'Опустить тип цены ' + pt.name} disabled={index === priceTypes.length - 1} onClick={() => update({ priceTypes: moveItem(priceTypes, pt.id, 1) })} />
                  </div>
                </td>
                <td role="cell" className="sf-cell-delete">
                  <SettingsIconButton icon="delete" label={'Удалить тип цены ' + pt.name} onClick={() => void (async () => {
                    if (pt.isDefault) {
                      await ask({ kind: 'blocked', title: 'Нельзя удалить «' + pt.name + '»', description: 'Это тип цены по умолчанию. Сначала выберите другой тип по умолчанию.' });
                      return;
                    }
                    const ok = await confirm({ title: 'Удалить тип цены «' + pt.name + '»?', description: 'Тип цены пропадёт из списков. Уже сохранённые цены в документах останутся.' });
                    if (ok) update({ priceTypes: (current().priceTypes ?? []).filter((x) => x.id !== pt.id || Boolean(x.isDefault)) });
                  })()} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <SettingsAddButton onClick={() => update({ priceTypes: [...priceTypes, { id: makeId('pt'), name: 'Новый тип цены', markupPct: 25 }] })}>Добавить тип цены</SettingsAddButton>
      </div>

      <div className="settings-card sf-editor">
        <div className="sf-editor-head">
          <h3>Наценки по диапазонам закупки</h3>
          <p>Границы входят в диапазон. Следующий диапазон начинайте на 0,01 ₽ выше предыдущего конца.</p>
        </div>
        {rules.length > 0 ? (
          <table className="sf-table sf-ranges" role="table" aria-label="Наценки по диапазонам закупки">
            <thead role="rowgroup"><tr role="row">
              <th role="columnheader" scope="col">Закупочная цена</th>
              <th role="columnheader" scope="col">Наценка</th>
              <th role="columnheader" scope="col" className="sf-center">Действия</th>
            </tr></thead>
            <tbody role="rowgroup">
              {rules.map((r, i) => {
                const own = issues.filter((issue) => issue.ids.includes(r.id));
                const serious = own.some((issue) => issue.kind !== 'gap');
                const set = (patch: Partial<typeof r>) => update({ markupRules: rules.map((x) => x.id === r.id ? { ...x, ...patch } : x) });
                return (
                  <tr role="row" key={r.id} className={own.length ? (serious ? 'sf-row-error' : 'sf-row-warning') : undefined}>
                    <td role="cell" className="sf-range-bounds">
                      <div className="sf-range-line">
                        <span className="sf-word">от</span>
                        <SettingsDecimalInput kind="money" label={'Закупка от, диапазон ' + (i + 1)} value={r.priceFrom} invalid={serious} onValueChange={(priceFrom) => set({ priceFrom })} />
                        <span className="sf-word">до</span>
                        <SettingsDecimalInput kind="money" label={'Закупка до, диапазон ' + (i + 1)} value={r.priceTo} suffix="₽" invalid={serious} onValueChange={(priceTo) => set({ priceTo })} />
                      </div>
                    </td>
                    <td role="cell" className="sf-range-markup">
                      <div className="sf-range-line">
                        <span className="sf-word" aria-hidden="true">→</span>
                        <span className="sf-word">{r.markupPct < 0 ? '' : '+'}</span>
                        <SettingsDecimalInput label={'Наценка %, диапазон ' + (i + 1)} value={r.markupPct} suffix="%" onValueChange={(markupPct) => set({ markupPct })} />
                      </div>
                    </td>
                    <td role="cell" className="sf-cell-delete">
                      <SettingsIconButton icon="delete" label={'Удалить диапазон ' + (i + 1)} onClick={() => void (async () => {
                        const ok = await confirm({
                          title: 'Удалить правило наценки?',
                          description: 'Диапазон от ' + formatPriceNumber(r.priceFrom) + ' до ' + formatPriceNumber(r.priceTo) + ' ₽ перестанет участвовать в проценке.',
                        });
                        if (ok) update({ markupRules: (current().markupRules ?? []).filter((x) => x.id !== r.id) });
                      })()} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="sf-notice">Диапазонов нет. После сохранения будут использованы диапазоны по умолчанию.</p>
        )}
        {issues.length > 0 ? (
          <ul className="sf-issues" aria-live="polite">
            {issues.map((issue, i) => <li key={i} className={'sf-issue sf-issue-' + issue.kind}>{issue.message}</li>)}
          </ul>
        ) : rules.length > 0 && (
          <p className="sf-valid">Пересечений и разрывов между диапазонами нет.</p>
        )}
        <SettingsAddButton onClick={addRange}>Добавить диапазон</SettingsAddButton>
      </div>

      <div className="settings-card sf-editor">
        <div className="sf-editor-head"><h3>Дисконтные карты</h3></div>
        {cards.length > 0 && (
          <table className="sf-table sf-discounts" role="table" aria-label="Дисконтные карты">
            <thead role="rowgroup"><tr role="row">
              <th role="columnheader" scope="col">Название</th>
              <th role="columnheader" scope="col">Скидка на услуги</th>
              <th role="columnheader" scope="col">Скидка на товары</th>
              <th role="columnheader" scope="col" className="sf-center">Действия</th>
            </tr></thead>
            <tbody role="rowgroup">
              {cards.map((c) => (
                <tr role="row" key={c.id}>
                  <td role="cell" className="sf-cell-name">
                    <SettingsInput className="sf-full" value={c.name} aria-label="Название дисконтной карты" onChange={(e) => update({ discountCards: cards.map((x) => x.id === c.id ? { ...x, name: e.target.value } : x) })} />
                  </td>
                  <td role="cell">
                    <span className="sf-mobile-label">Скидка на услуги</span>
                    <SettingsDecimalInput label={'Скидка на услуги %: ' + c.name} value={c.serviceDiscountPct ?? c.discountPct} suffix="%"
                      onValueChange={(serviceDiscountPct) => update({ discountCards: cards.map((x) => x.id === c.id ? { ...x, serviceDiscountPct } : x) })} />
                  </td>
                  <td role="cell">
                    <span className="sf-mobile-label">Скидка на товары</span>
                    <SettingsDecimalInput label={'Скидка на товары %: ' + c.name} value={c.productDiscountPct ?? c.discountPct} suffix="%"
                      onValueChange={(productDiscountPct) => update({ discountCards: cards.map((x) => x.id === c.id ? { ...x, productDiscountPct } : x) })} />
                  </td>
                  <td role="cell" className="sf-cell-delete">
                    <SettingsIconButton icon="delete" label={'Удалить карту ' + c.name} onClick={() => void (async () => {
                      const ok = await confirm({ title: 'Удалить карту «' + c.name + '»?', description: 'Карта пропадёт из выбора. Уже применённые скидки в документах останутся.' });
                      if (ok) update({ discountCards: (current().discountCards ?? []).filter((x) => x.id !== c.id) });
                    })()} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!cards.length && <p className="sf-empty">Дисконтных карт пока нет.</p>}
        <SettingsAddButton onClick={() => update({ discountCards: [...cards, { id: makeId('dc'), name: 'Новая карта', discountPct: 5, serviceDiscountPct: 5, productDiscountPct: 5 }] })}>Добавить карту</SettingsAddButton>
      </div>

      <label className="form-field sf-rounding"><span>Округление цен</span>
        <SettingsSelect value={draft.priceRounding ?? 'none'} onChange={(e) => update({ priceRounding: e.target.value as CrmSettings['priceRounding'] })}>
          <option value="none">До копеек</option>
          <option value="ruble">До рубля</option>
          <option value="ten">До 10 рублей</option>
          <option value="hundred">До 100 рублей</option>
        </SettingsSelect>
      </label>
    </div>
  );
};
