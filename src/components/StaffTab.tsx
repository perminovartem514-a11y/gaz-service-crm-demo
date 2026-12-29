import React, { useMemo, useState } from 'react';
import { useUnsavedChanges } from './useUnsavedChanges';
import { Tabs } from './Tabs';
import { TimesheetCell, TimesheetLegend } from './TimesheetCell';
import {
  CrmSettings,
  Sale,
  SalaryAccrual,
  ServiceItem,
  StaffExtraPercents,
  SalaryPayout,
  StaffMember,
  StaffSalaryScheme,
  TimesheetCode,
  TimesheetRecord,
  WorkOrder,
  buildDefaultSettings,
  formatMoney,
  formatRuDateTime,
  makeId,
} from '../types';
import { calcCompanySalarySummary, calcOrderSalaryBreakdown, copySalarySettings } from '../logic/salary';
import { calcReconciliation } from '../logic/reports';
import { calcServiceLineSalary } from '../logic/math';
import { DateRangePresets, RuDateInput, RuMonthInput } from './RuDateFields';
import { ListPrintButton } from './ListPrint';

type StaffSubTab = 'staff' | 'accruals' | 'payouts' | 'deleted' | 'timesheet';
type EmpCardTab = 'main' | 'passport' | 'salary' | 'reconcile';

interface StaffTabProps {
  staff: StaffMember[];
  workOrders: WorkOrder[];
  sales?: Sale[];
  services?: ServiceItem[];
  settings?: CrmSettings;
  salaryAccruals: SalaryAccrual[];
  salaryPayouts: SalaryPayout[];
  timesheets: TimesheetRecord[];
  onSaveStaff: (member: StaffMember, isNew: boolean) => void;
  onDeleteStaff: (staffId: string) => void;
  onRestoreStaff: (staffId: string) => void;
  onAddAccrual: (accrual: SalaryAccrual) => void;
  onAddPayout: (payout: SalaryPayout) => void;
  onUpdateTimesheetCell: (staffId: string, month: string, day: number, code: TimesheetCode) => void;
}



const SALARY_SUBTABS: { id: StaffSalaryScheme; label: string }[] = [
  { id: 'percent', label: 'Процент' },
  { id: 'fixed', label: 'Фикс.' },
  { id: 'hourly', label: 'Руб./час' },
  { id: 'base', label: 'Оклад' },
  { id: 'timesheet', label: 'Табель' },
  { id: 'extra', label: 'Дополнительно' },
];

export const StaffTab: React.FC<StaffTabProps> = ({
  staff,
  workOrders,
  sales = [],
  services = [],
  settings,
  salaryAccruals,
  salaryPayouts,
  timesheets,
  onSaveStaff,
  onDeleteStaff,
  onRestoreStaff,
  onAddAccrual,
  onAddPayout,
  onUpdateTimesheetCell,
}) => {
  const [subTab, setSubTab] = useState<StaffSubTab>('staff');
  const [search, setSearch] = useState('');
  const [filterStaffId, setFilterStaffId] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [tsMonth, setTsMonth] = useState(new Date().toISOString().slice(0, 7));

  const [editing, setEditing] = useState<{ data: StaffMember; isNew: boolean } | null>(null);
  const [empTab, setEmpTab] = useState<EmpCardTab>('main');

  const [accrualModal, setAccrualModal] = useState(false);
  const [copyFromStaffId, setCopyFromStaffId] = useState('');
  const effSettings = settings ?? buildDefaultSettings();
  const splusSalarySummary = useMemo(
    () => calcCompanySalarySummary(workOrders, sales, services, staff, timesheets, effSettings),
    [workOrders, sales, services, staff, timesheets, effSettings]
  );
  const [accStaffId, setAccStaffId] = useState(staff[0]?.id ?? '');
  const [accAmount, setAccAmount] = useState('2000');
  const [accComment, setAccComment] = useState('');

  const [payoutModal, setPayoutModal] = useState(false);
  const [payStaffId, setPayStaffId] = useState(staff[0]?.id ?? '');
  const [payType, setPayType] = useState<SalaryPayout['type']>('Выплата');
  const [payAmount, setPayAmount] = useState('15000');
  const [payComment, setPayComment] = useState('');

  const activeStaff = useMemo(() => staff.filter((s) => !s.deleted), [staff]);
  const deletedStaff = useMemo(() => staff.filter((s) => Boolean(s.deleted)), [staff]);

  // Auto-calculated accruals from WorkOrders using exact Splus Salary Engine
  const autoAccruals = useMemo(() => {
    const out: SalaryAccrual[] = [];
    for (const wo of workOrders) {
      const goodsCost = wo.products
        .filter((p) => p.source !== 'consumable' && p.stockGroup !== 'client')
        .reduce((s, p) => s + (p.fifoCostTotal ?? p.qty * p.purchasePrice), 0);
      const consCost = wo.products
        .filter((p) => p.source === 'consumable')
        .reduce((s, p) => s + (p.fifoCostTotal ?? p.qty * p.purchasePrice), 0);
      const br = calcOrderSalaryBreakdown(wo, services, staff, effSettings, goodsCost, consCost);
      for (const el of br.executorLines) {
        if (el.payAmount <= 0) continue;
        out.push({
          id: 'auto-' + wo.id + '-' + el.staffId + '-' + el.serviceName,
          date: wo.startDateTime,
          staffId: el.staffId,
          staffName: el.staffName,
          amount: el.payAmount,
          comment: 'ЗН №' + wo.number + ' · ' + el.serviceName + ' (' + el.comment + ')',
          workOrderNumber: wo.number,
        });
      }
      for (const rl of br.responsibleLines) {
        if (rl.amount <= 0) continue;
        out.push({
          id: 'auto-resp-' + wo.id + '-' + rl.staffId,
          date: wo.startDateTime,
          staffId: rl.staffId,
          staffName: rl.staffName,
          amount: rl.amount,
          comment: 'ЗН №' + wo.number + ' · Ответственный (' + rl.comment + ')',
          workOrderNumber: wo.number,
        });
      }
    }
    return out;
  }, [workOrders, services, staff, effSettings]);

  const allAccruals = useMemo(() => {
    return [...salaryAccruals, ...autoAccruals]
      .filter((a) => {
        if (filterStaffId !== 'all' && a.staffId !== filterStaffId) return false;
        const d = a.date.slice(0, 10);
        if (dateFrom && d < dateFrom) return false;
        if (dateTo && d > dateTo) return false;
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [salaryAccruals, autoAccruals, filterStaffId, dateFrom, dateTo]);

  const filteredPayouts = useMemo(
    () =>
      salaryPayouts.filter((p) => {
        if (filterStaffId !== 'all' && p.staffId !== filterStaffId) return false;
        if (dateFrom && p.docDate < dateFrom) return false;
        if (dateTo && p.docDate > dateTo) return false;
        return true;
      }),
    [salaryPayouts, filterStaffId, dateFrom, dateTo]
  );

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStaff.filter((s) => !q || (s.name + ' ' + s.role + ' ' + s.phone).toLowerCase().includes(q));
  }, [activeStaff, search]);

  const openNew = () => {
    setEmpTab('main');
    setEditing({
      isNew: true,
      data: {
        id: makeId('st'),
        name: '',
        role: effSettings.positions?.[0] || 'Механик',
        phone: '',
        defaultSalaryPercent: effSettings.salaryDefaults?.percent ?? 35,
        systemAccess: 'denied',
        accessRole: 'Механик',
        salaryScheme: effSettings.salaryDefaults?.scheme ?? 'percent',
        fixedSalary: effSettings.salaryDefaults?.fixedSalary ?? 2000,
        hourlyRate: effSettings.salaryDefaults?.hourlyRate ?? 600,
        baseSalary: effSettings.salaryDefaults?.baseSalary ?? 45000,
        passport: { seriesNumber: '', issuedBy: '', issueDate: '', issuePlace: '' },
      },
    });
  };

  const daysInMonth = useMemo(() => {
    const [y, m] = tsMonth.split('-').map(Number);
    return new Date(y || 2026, m || 12, 0).getDate();
  }, [tsMonth]);

    const guard = useUnsavedChanges({
    id: 'staff',
    open: Boolean(editing),
    session: editing?.data.id,
    name: editing ? (editing.isNew ? 'Новый сотрудник' : staff.find((s) => s.id === editing.data.id)?.name || editing.data.name || 'Сотрудник') : '',
    value: editing?.data ?? null,
    errors: editing ? {name: !editing.data.name.trim() && 'Укажите имя сотрудника.',} : {},
    save: () => {
      if (!editing) return false;
      onSaveStaff(editing.data, editing.isNew);
      setEditing(null);
      return true;
    },
    close: () => setEditing(null),
  });

    const accGuard = useUnsavedChanges({
    id: 'staff-accrual',
    open: accrualModal,
    name: 'Новое начисление',
    value: { accStaffId, accAmount, accComment },
    errors: {staff: !activeStaff.some((s) => s.id === accStaffId) && 'Выберите сотрудника.', amount: (!accAmount.trim() || !Number.isFinite(Number(accAmount)) || Number(accAmount) <= 0) && 'Укажите сумму больше 0.',},
    save: () => {
const st = activeStaff.find((s) => s.id === accStaffId);
if (st) {
                      onAddAccrual({
                        id: makeId('sa'),
                        date: new Date().toISOString().slice(0, 16),
                        staffId: st.id,
                        staffName: st.name,
                        amount: Number(accAmount) || 0,
                        comment: accComment.trim() || 'Ручное начисление',
                      });
                    }
setAccrualModal(false);
      return true;
    },
    close: () => setAccrualModal(false),
  });

    const payGuard = useUnsavedChanges({
    id: 'staff-payout',
    open: payoutModal,
    name: 'Запись в реестр выплат',
    value: { payStaffId, payType, payAmount, payComment },
    errors: {staff: !activeStaff.some((s) => s.id === payStaffId) && 'Выберите сотрудника.', amount: (!payAmount.trim() || !Number.isFinite(Number(payAmount)) || Number(payAmount) <= 0) && 'Укажите сумму больше 0.',},
    save: () => {
const st = activeStaff.find((s) => s.id === payStaffId);
if (st) {
                      onAddPayout({
                        id: makeId('sp'),
                        number: 'В-' + (101 + salaryPayouts.length),
                        createdAt: new Date().toISOString().slice(0, 16),
                        docDate: new Date().toISOString().slice(0, 10),
                        type: payType,
                        staffId: st.id,
                        staffName: st.name,
                        article: 'Зарплата (' + payType.toLowerCase() + ')',
                        amount: Number(payAmount) || 0,
                        comment: payComment.trim() || 'Реестр начислений',
                      });
                    }
setPayoutModal(false);
      return true;
    },
    close: () => setPayoutModal(false),
  });

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Сотрудники</h1>
          <p>Штат, схемы зарплаты, начисления по заказ-нарядам, реестр выплат и табель</p>
        </div>
        <div className="header-actions-inline">
          {subTab === 'staff' && (
            <button type="button" className="btn-primary" onClick={openNew}>
              + Добавить сотрудника
            </button>
          )}
          {subTab === 'accruals' && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setAccStaffId(activeStaff[0]?.id ?? '');
                setAccrualModal(true);
              }}
            >
              + Добавить начисление
            </button>
          )}
          {subTab === 'payouts' && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setPayStaffId(activeStaff[0]?.id ?? '');
                setPayoutModal(true);
              }}
            >
              + Добавить запись
            </button>
          )}
        </div>
      </div>

      {/* 5 Splus Staff Tabs */}
      <Tabs<StaffSubTab>
        ariaLabel="Разделы сотрудников"
        className="crm-tabs-section"
        value={subTab}
        onChange={setSubTab}
        items={[
          { id: 'staff', label: 'Сотрудники', count: activeStaff.length },
          { id: 'accruals', label: 'Начисления зарплаты', count: allAccruals.length },
          { id: 'payouts', label: 'Выплаты зарплаты', count: salaryPayouts.length },
          { id: 'deleted', label: 'Удаленные', count: deletedStaff.length },
          { id: 'timesheet', label: 'Табель' },
        ]}
      />

      {/* TAB 1: СОТРУДНИКИ */}
      {subTab === 'staff' && (
        <div>
          <div className="filter-bar">
            <input
              type="text"
              className="filter-search"
              placeholder="Поиск: введите имя сотрудника или должность..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Сотрудник</th>
                  <th>Должность</th>
                  <th>Телефон</th>
                  <th>Схема ЗП</th>
                  <th>Доступ в систему</th>
                  <th className="num">Начислено (ЗН)</th>
                  <th className="num">Действия</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaff.map((s) => {
                  const earned = autoAccruals
                    .filter((a) => a.staffId === s.id)
                    .reduce((sum, a) => sum + a.amount, 0);
                  return (
                    <tr key={s.id}>
                      <td className="font-medium">
                        <button
                          type="button"
                          className="link-cell-btn"
                          onClick={() => {
                            setEmpTab('main');
                            setEditing({ isNew: false, data: { ...s } });
                          }}
                        >
                          {s.name}
                        </button>
                      </td>
                      <td>{s.role}</td>
                      <td className="mono">{s.phone}</td>
                      <td>
                        {s.salaryScheme === 'hourly'
                          ? (s.hourlyRate ?? 600) + ' ₽/ч'
                          : s.salaryScheme === 'base'
                          ? formatMoney(s.baseSalary ?? 45000)
                          : s.defaultSalaryPercent + '%'}
                      </td>
                      <td>
                        <span
                          className={
                            'badge-pill ' +
                            (s.systemAccess === 'allowed' ? 'badge-sale-shipped' : 'badge-sale-draft')
                          }
                        >
                          {s.systemAccess === 'allowed' ? 'Разрешён' : 'Запрещён'}
                        </span>
                      </td>
                      <td className="num mono font-medium">{formatMoney(earned)}</td>
                      <td className="num row-actions-cell">
                        <button
                          type="button"
                          className="icon-btn-sm"
                          title="Карточка сотрудника (4 вкладки)"
                          onClick={() => {
                            setEmpTab('main');
                            setEditing({ isNew: false, data: { ...s } });
                          }}
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          className="icon-btn-sm danger"
                          title="В архив удалённых"
                          onClick={() => onDeleteStaff(s.id)}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="table-footer-bar">
              <span>Всего: {filteredStaff.length} сотрудников</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: НАЧИСЛЕНИЯ ЗАРПЛАТЫ */}
      {subTab === 'accruals' && (
        <div>
          <div className="filter-bar">
            <select
              className="post-select"
              value={filterStaffId}
              onChange={(e) => setFilterStaffId(e.target.value)}
            >
              <option value="all">Все сотрудники</option>
              {activeStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <RuDateInput  className="date-input-sm" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <RuDateInput  className="date-input-sm" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          <DateRangePresets from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
          </div>
          <div className="data-table-wrap" style={{ marginBottom: 16 }}>
            <div style={{ padding: '10px 14px', fontWeight: 600, fontSize: 13, borderBottom: '1px solid var(--border)', background: '#f8fafc' }}>
              Сводный расчёт ЗП (движок Splus: приоритет ставок, расходники, скидки, 10 доп. %)
            </div>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Сотрудник</th>
                  <th className="num">Выработка</th>
                  <th className="num">Ответств.</th>
                  <th className="num">Оклад</th>
                  <th className="num">Табель</th>
                  <th className="num">Доп. % комп.</th>
                  <th className="num">Итого ЗП</th>
                </tr>
              </thead>
              <tbody>
                {splusSalarySummary
                  .filter((r) => filterStaffId === 'all' || r.staffId === filterStaffId)
                  .map((r) => (
                    <tr key={r.staffId}>
                      <td>
                        <strong>{r.staffName}</strong>
                        <div className="td-muted" style={{ fontSize: 11 }}>{r.role}</div>
                      </td>
                      <td className="num mono">{formatMoney(r.outputPay)}</td>
                      <td className="num mono">{formatMoney(r.responsiblePay)}</td>
                      <td className="num mono">{formatMoney(r.baseSalaryPay)}</td>
                      <td className="num mono">{formatMoney(r.timesheetPay)}</td>
                      <td className="num mono">{formatMoney(r.extraCompanyPay)}</td>
                      <td className="num mono font-medium">{formatMoney(r.totalPay)}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Дата создания</th>
                  <th>Сотрудник</th>
                  <th className="num">Сумма</th>
                  <th>Комментарий / Основание</th>
                </tr>
              </thead>
              <tbody>
                {allAccruals.map((a) => (
                  <tr key={a.id}>
                    <td className="mono">{formatRuDateTime(a.date)}</td>
                    <td className="font-medium">{a.staffName}</td>
                    <td className="num mono font-medium">{formatMoney(a.amount)}</td>
                    <td className="muted-cell">{a.comment}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="table-footer-bar">
              <span>Записей: {allAccruals.length}</span>
              <strong className="mono">
                Итого начислено: {formatMoney(allAccruals.reduce((s, a) => s + a.amount, 0))}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ВЫПЛАТЫ ЗАРПЛАТЫ (РЕЕСТР БЕЗ КАССЫ) */}
      {subTab === 'payouts' && (
        <div>
          <div className="filter-bar">
            <select
              className="post-select"
              value={filterStaffId}
              onChange={(e) => setFilterStaffId(e.target.value)}
            >
              <option value="all">Все сотрудники</option>
              {activeStaff.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <RuDateInput  className="date-input-sm" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
            <RuDateInput  className="date-input-sm" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
          <DateRangePresets from={dateFrom} to={dateTo} onChange={(f, t) => { setDateFrom(f); setDateTo(t); }} />
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>№</th>
                  <th>Дата документа</th>
                  <th>Тип</th>
                  <th>Сотрудник</th>
                  <th>Статья</th>
                  <th className="num">Сумма</th>
                  <th>Комментарий</th>
                </tr>
              </thead>
              <tbody>
                {filteredPayouts.map((p) => (
                  <tr key={p.id}>
                    <td className="mono">{p.number}</td>
                    <td className="mono">{p.docDate}</td>
                    <td>{p.type}</td>
                    <td className="font-medium">{p.staffName}</td>
                    <td>{p.article}</td>
                    <td className="num mono font-medium">{formatMoney(p.amount)}</td>
                    <td className="muted-cell">{p.comment}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="table-footer-bar">
              <span>Записей в реестре: {filteredPayouts.length}</span>
              <strong className="mono">
                Итого: {formatMoney(filteredPayouts.reduce((s, p) => s + p.amount, 0))}
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: УДАЛЕННЫЕ */}
      {subTab === 'deleted' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Сотрудник</th>
                <th>Должность</th>
                <th>Телефон</th>
                <th className="num">Действия</th>
              </tr>
            </thead>
            <tbody>
              {deletedStaff.map((s) => (
                <tr key={s.id}>
                  <td className="font-medium">{s.name}</td>
                  <td>{s.role}</td>
                  <td className="mono">{s.phone}</td>
                  <td className="num">
                    <button
                      type="button"
                      className="btn-xs-outline"
                      onClick={() => onRestoreStaff(s.id)}
                    >
                      Восстановить
                    </button>
                  </td>
                </tr>
              ))}
              {deletedStaff.length === 0 && (
                <tr>
                  <td colSpan={4} className="empty-table-cell">
                    Архив удалённых сотрудников пуст
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* TAB 5: ТАБЕЛЬ (ИНТЕРАКТИВНАЯ СЕТКА) */}
      {subTab === 'timesheet' && (
        <div>
          <div className="filter-bar">
            <label className="inline-label">
              Месяц:
              <RuMonthInput

                className="date-input-sm"
                value={tsMonth}
                onChange={(e) => setTsMonth(e.target.value)}
              />
            </label>
            <span className="muted-cell">
              Нажмите на ячейку, чтобы выбрать отметку. Shift + клик переключает на следующую.
            </span>
            <ListPrintButton settings={settings} title="Табель учёта рабочего времени" landscape signatures={[{ caption: 'Ответственное лицо', stamp: true }]} />
          </div>
          <TimesheetLegend />
          <div className="data-table-wrap timesheet-scroll">
            <table className="data-table timesheet-table">
              <thead>
                <tr>
                  <th className="ts-sticky-col">Сотрудник</th>
                  {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
                    <th key={d} className="num ts-day-th">
                      {d}
                    </th>
                  ))}
                  <th className="num">Дней</th>
                  <th className="num">Часов</th>
                </tr>
              </thead>
              <tbody>
                {activeStaff.map((s) => {
                  const rec = timesheets.find((t) => t.staffId === s.id && t.month === tsMonth);
                  const days = rec?.days ?? {};
                  let workedDays = 0;
                  let workedHours = 0;
                  for (let d = 1; d <= daysInMonth; d++) {
                    const code = days[d] ?? '';
                    if (code === '8') {
                      workedDays++;
                      workedHours += 8;
                    } else if (code === '12') {
                      workedDays++;
                      workedHours += 12;
                    }
                  }
                  return (
                    <tr key={s.id}>
                      <td className="ts-sticky-col font-medium">{s.name}</td>
                      {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
                        const code: TimesheetCode = days[d] ?? '';
                        return (
                          <td key={d} className="ts-day-cell">
                            <TimesheetCell
                              staffName={s.name}
                              month={tsMonth}
                              day={d}
                              code={code}
                              onChange={(next) => onUpdateTimesheetCell(s.id, tsMonth, d, next)}
                            />
                          </td>
                        );
                      })}
                      <td className="num mono font-medium">{workedDays}</td>
                      <td className="num mono font-medium">{workedHours}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Full 4-tab Splus Employee Card Modal */}
      {editing && (
        <div className="modal-backdrop" {...guard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) guard.close(); }}>
          <div className="modal-card modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {editing.isNew ? 'Новый сотрудник' : 'Сотрудник: ' + editing.data.name}
              </h2>
              <button type="button" className="modal-close" onClick={guard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <Tabs<EmpCardTab>
                ariaLabel="Разделы карточки сотрудника"
                className="crm-tabs-compact"
                value={empTab}
                onChange={setEmpTab}
                items={[
                  { id: 'main', label: 'Основная' },
                  { id: 'passport', label: 'Паспорт' },
                  { id: 'salary', label: 'Зарплата' },
                  { id: 'reconcile', label: 'Сверка' },
                ]}
              />

              {empTab === 'main' && (
                <div>
                  <div className="form-grid-3">
                    <label className="field-label">
                      ФИО
                      <input data-field="name"
                        type="text"
                        value={editing.data.name}
                        onChange={(e) =>
                          setEditing({ ...editing, data: { ...editing.data, name: e.target.value } })
                        }
                      />
                    </label>
                    <label className="field-label">
                      Должность
                      <input
                        type="text"
                        list="staff-positions"
                        value={editing.data.role}
                        onChange={(e) =>
                          setEditing({ ...editing, data: { ...editing.data, role: e.target.value } })
                        }
                      />
                      <datalist id="staff-positions">
                        {(effSettings.positions ?? []).map((pos) => (
                          <option key={pos} value={pos} />
                        ))}
                      </datalist>
                    </label>
                    <label className="field-label">
                      Телефон
                      <input
                        type="text"
                        value={editing.data.phone}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, phone: e.target.value },
                          })
                        }
                      />
                    </label>
                  </div>
                  <div className="form-grid-3">
                    <label className="field-label">
                      Дата трудоустройства
                      <RuDateInput

                        value={editing.data.hiredAt ?? ''}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, hiredAt: e.target.value },
                          })
                        }
                      />
                    </label>
                    <label className="field-label">
                      Дата рождения
                      <RuDateInput

                        value={editing.data.birthDate ?? ''}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, birthDate: e.target.value },
                          })
                        }
                      />
                    </label>
                    <label className="field-label">
                      Доступ в систему
                      <select
                        value={editing.data.systemAccess ?? 'denied'}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: {
                              ...editing.data,
                              systemAccess: e.target.value as 'allowed' | 'denied',
                            },
                          })
                        }
                      >
                        <option value="denied">Запрещён</option>
                        <option value="allowed">Разрешён</option>
                      </select>
                    </label>
                  </div>
                  <div className="form-grid-2">
                    <label className="field-label">
                      Адрес проживания
                      <input
                        type="text"
                        value={editing.data.address ?? ''}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, address: e.target.value },
                          })
                        }
                      />
                    </label>
                    <label className="field-label">
                      E-mail
                      <input
                        type="email"
                        value={editing.data.email ?? ''}
                        onChange={(e) =>
                          setEditing({
                            ...editing,
                            data: { ...editing.data, email: e.target.value },
                          })
                        }
                      />
                    </label>
                  </div>
                  <label className="field-label">
                    Комментарий
                    <textarea
                      rows={2}
                      value={editing.data.comment ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          data: { ...editing.data, comment: e.target.value },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {empTab === 'passport' && (
                <div className="form-grid-2">
                  <label className="field-label">
                    Серия и номер
                    <input
                      type="text"
                      value={editing.data.passport?.seriesNumber ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          data: {
                            ...editing.data,
                            passport: {
                              seriesNumber: e.target.value,
                              issuedBy: editing.data.passport?.issuedBy ?? '',
                              issueDate: editing.data.passport?.issueDate ?? '',
                              issuePlace: editing.data.passport?.issuePlace ?? '',
                            },
                          },
                        })
                      }
                    />
                  </label>
                  <label className="field-label">
                    Дата выдачи
                    <RuDateInput

                      value={editing.data.passport?.issueDate ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          data: {
                            ...editing.data,
                            passport: {
                              seriesNumber: editing.data.passport?.seriesNumber ?? '',
                              issuedBy: editing.data.passport?.issuedBy ?? '',
                              issueDate: e.target.value,
                              issuePlace: editing.data.passport?.issuePlace ?? '',
                            },
                          },
                        })
                      }
                    />
                  </label>
                  <label className="field-label">
                    Кем выдан
                    <input
                      type="text"
                      value={editing.data.passport?.issuedBy ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          data: {
                            ...editing.data,
                            passport: {
                              seriesNumber: editing.data.passport?.seriesNumber ?? '',
                              issuedBy: e.target.value,
                              issueDate: editing.data.passport?.issueDate ?? '',
                              issuePlace: editing.data.passport?.issuePlace ?? '',
                            },
                          },
                        })
                      }
                    />
                  </label>
                  <label className="field-label">
                    Место выдачи
                    <input
                      type="text"
                      value={editing.data.passport?.issuePlace ?? ''}
                      onChange={(e) =>
                        setEditing({
                          ...editing,
                          data: {
                            ...editing.data,
                            passport: {
                              seriesNumber: editing.data.passport?.seriesNumber ?? '',
                              issuedBy: editing.data.passport?.issuedBy ?? '',
                              issueDate: editing.data.passport?.issueDate ?? '',
                              issuePlace: e.target.value,
                            },
                          },
                        })
                      }
                    />
                  </label>
                </div>
              )}

              {empTab === 'salary' && (() => {
                const activeScheme = editing.data.salaryScheme ?? 'percent';
                const ep: StaffExtraPercents = editing.data.extraPercents ?? {};
                const updateEp = (key: keyof StaffExtraPercents, val: number) =>
                  setEditing({
                    ...editing,
                    data: {
                      ...editing.data,
                      extraPercents: { ...ep, [key]: Math.max(0, Math.min(100, val || 0)) },
                    },
                  });
                const liveRow = splusSalarySummary.find((r) => r.staffId === editing.data.id);
                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', padding: '8px 10px', background: '#f8fafc', borderRadius: 8, border: '1px solid var(--border)' }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12, fontWeight: 600 }}>Скопировать з/п из:</span>
                        <select
                          value={copyFromStaffId}
                          onChange={(e) => setCopyFromStaffId(e.target.value)}
                          style={{ maxWidth: 220 }}
                        >
                          <option value="">Выберите сотрудника...</option>
                          {staff
                            .filter((m) => !m.deleted && m.id !== editing.data.id)
                            .map((m) => (
                              <option key={m.id} value={m.id}>{m.name} ({m.role})</option>
                            ))}
                        </select>
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          disabled={!copyFromStaffId}
                          onClick={() => {
                            const src = staff.find((m) => m.id === copyFromStaffId);
                            if (!src) return;
                            setEditing({ ...editing, data: copySalarySettings(src, editing.data) });
                          }}
                        >
                          Скопировать з/п
                        </button>
                      </div>
                      {liveRow && (
                        <span className="badge-soft tabular-nums">
                          Текущий расчёт: <strong>{formatMoney(liveRow.totalPay)}</strong>
                        </span>
                      )}
                    </div>

                    <div className="subtabs-bar compact-subtabs scrollable-subtabs">
                      {SALARY_SUBTABS.map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          className={'subtab-btn ' + (activeScheme === st.id ? 'active' : '')}
                          onClick={() =>
                            setEditing({ ...editing, data: { ...editing.data, salaryScheme: st.id } })
                          }
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>

                    {activeScheme === 'percent' && (
                      <label className="field-label">
                        Процент по умолчанию от услуг (%)
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={editing.data.defaultSalaryPercent}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              data: { ...editing.data, defaultSalaryPercent: Number(e.target.value) },
                            })
                          }
                        />
                      </label>
                    )}

                    {activeScheme === 'fixed' && (
                      <label className="field-label">
                        Фиксированная ставка за услугу (₽)
                        <input
                          type="number"
                          min={0}
                          value={editing.data.fixedSalary ?? 0}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              data: { ...editing.data, fixedSalary: Number(e.target.value) },
                            })
                          }
                        />
                      </label>
                    )}

                    {activeScheme === 'hourly' && (
                      <label className="field-label">
                        От выработки (₽/час × нормо-часы)
                        <input
                          type="number"
                          min={0}
                          value={editing.data.hourlyRate ?? 0}
                          onChange={(e) =>
                            setEditing({
                              ...editing,
                              data: { ...editing.data, hourlyRate: Number(e.target.value) },
                            })
                          }
                        />
                      </label>
                    )}

                    {activeScheme === 'base' && (
                      <div className="form-grid-2">
                        <label className="field-label">
                          Оклад (₽/мес.)
                          <input
                            type="number"
                            min={0}
                            value={editing.data.baseSalary ?? 0}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, baseSalary: Number(e.target.value) },
                              })
                            }
                          />
                        </label>
                        <label className="field-label">
                          День начисления (число месяца)
                          <input
                            type="number"
                            min={1}
                            max={31}
                            value={editing.data.baseSalaryPayoutDay ?? 10}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, baseSalaryPayoutDay: Number(e.target.value) },
                              })
                            }
                          />
                        </label>
                      </div>
                    )}

                    {activeScheme === 'timesheet' && (
                      <div className="form-grid-2">
                        <label className="field-label">
                          Дневная ставка по табелю (₽/день)
                          <input
                            type="number"
                            min={0}
                            value={editing.data.timesheetDayRate ?? 0}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, timesheetDayRate: Number(e.target.value) },
                              })
                            }
                          />
                        </label>
                        <label className="field-label">
                          Почасовая ставка по табелю (₽/час)
                          <input
                            type="number"
                            min={0}
                            value={editing.data.timesheetHourRate ?? 0}
                            onChange={(e) =>
                              setEditing({
                                ...editing,
                                data: { ...editing.data, timesheetHourRate: Number(e.target.value) },
                              })
                            }
                          />
                        </label>
                      </div>
                    )}

                    {activeScheme === 'extra' && (
                      <div className="form-grid-2">
                        {(
                          [
                            ['totalRevenuePct', '% от общей выручки компании'],
                            ['responsibleRevenuePct', '% от выручки ответственного'],
                            ['totalServicesPct', '% от общей суммы услуг'],
                            ['responsibleServicesPct', '% от суммы услуг ответственного'],
                            ['totalGoodsRevenuePct', '% от выручки компании по товарам'],
                            ['responsibleGoodsRevenuePct', '% от выручки по товарам ответственного'],
                            ['totalGoodsProfitPct', '% от общей прибыли по товарам'],
                            ['responsibleGoodsProfitPct', '% от прибыли по товарам ответственного'],
                            ['totalGrossProfitPct', '% от общей валовой прибыли'],
                            ['responsibleGrossProfitPct', '% от валовой прибыли ответственного'],
                          ] as [keyof StaffExtraPercents, string][]
                        ).map(([k, lbl]) => (
                          <label key={k} className="field-label">
                            {lbl}
                            <input
                              type="number"
                              min={0}
                              max={100}
                              step="0.5"
                              value={ep[k] ?? 0}
                              onChange={(e) => updateEp(k, Number(e.target.value))}
                            />
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {empTab === 'reconcile' && (() => {
                const entries = [
                  ...allAccruals
                    .filter((a) => a.staffId === editing.data.id)
                    .map((a) => ({ date: a.date.slice(0, 10), doc: a.comment, debit: a.amount, credit: 0 })),
                  ...salaryPayouts
                    .filter((p) => p.staffId === editing.data.id)
                    .map((p) => ({ date: p.docDate.slice(0, 10), doc: `${p.type} №${p.number} · ${p.comment}`, debit: 0, credit: p.amount })),
                ];
                const rec = calcReconciliation(entries);
                return (
                  <div>
                    <div className="kpi-strip" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 8, marginBottom: 12 }}>
                      <div className="mini-stat"><span className="td-muted">Сальдо нач.</span><strong className="tabular-nums">{formatMoney(rec.openingBalance)}</strong></div>
                      <div className="mini-stat"><span className="td-muted">Начислено (Дебет)</span><strong className="tabular-nums">{formatMoney(rec.debitTurnover)}</strong></div>
                      <div className="mini-stat"><span className="td-muted">Реестр выплат (Кредит)</span><strong className="tabular-nums">{formatMoney(rec.creditTurnover)}</strong></div>
                      <div className="mini-stat"><span className="td-muted">Сальдо кон.</span><strong className="tabular-nums">{formatMoney(rec.closingBalance)}</strong></div>
                    </div>
                    <table className="data-table">
                      <thead>
                        <tr>
                          <th>Дата</th>
                          <th>Документ / Событие</th>
                          <th className="num">Дебет</th>
                          <th className="num">Кредит</th>
                          <th className="num">Сальдо</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rec.rows.map((r, i) => (
                          <tr key={i}>
                            <td className="mono">{r.date}</td>
                            <td>{r.doc}</td>
                            <td className="num mono">{r.debit > 0 ? formatMoney(r.debit) : '—'}</td>
                            <td className="num mono">{r.credit > 0 ? formatMoney(r.credit) : '—'}</td>
                            <td className="num mono font-medium">{formatMoney(r.runningBalance)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={guard.close}>
                  Закрыть
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!guard.canSave}
                  onClick={() => void guard.save()}
                  data-save-action="true"
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Accrual Modal */}
      {accrualModal && (
        <div className="modal-backdrop" {...accGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) accGuard.close(); }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Новое начисление зарплаты</h2>
              <button type="button" className="modal-close" onClick={accGuard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <label className="field-label">
                Сотрудник
                <select data-field="staff" value={accStaffId} onChange={(e) => setAccStaffId(e.target.value)}>
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field-label">
                Сумма (₽)
                <input data-field="amount" type="number" value={accAmount} onChange={(e) => setAccAmount(e.target.value)} />
              </label>
              <label className="field-label">
                Комментарий
                <input type="text" value={accComment} onChange={(e) => setAccComment(e.target.value)} />
              </label>
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={accGuard.close}>
                  Закрыть
                </button>
                <button disabled={!accGuard.canSave}
                  type="button"
                  className="btn-primary"
                  onClick={() => void accGuard.save()}
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Payout Registry Modal (NO cashbox) */}
      {payoutModal && (
        <div className="modal-backdrop" {...payGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) payGuard.close(); }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Запись в реестр выплат</h2>
              <button type="button" className="modal-close" onClick={payGuard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <label className="field-label">
                Сотрудник
                <select data-field="staff" value={payStaffId} onChange={(e) => setPayStaffId(e.target.value)}>
                  {activeStaff.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-grid-2">
                <label className="field-label">
                  Тип
                  <select
                    value={payType}
                    onChange={(e) => setPayType(e.target.value as SalaryPayout['type'])}
                  >
                    <option value="Выплата">Выплата</option>
                    <option value="Аванс">Аванс</option>
                    <option value="Премия">Премия</option>
                  </select>
                </label>
                <label className="field-label">
                  Сумма (₽)
                  <input data-field="amount" type="number" value={payAmount} onChange={(e) => setPayAmount(e.target.value)} />
                </label>
              </div>
              <label className="field-label">
                Комментарий
                <input type="text" value={payComment} onChange={(e) => setPayComment(e.target.value)} />
              </label>
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={payGuard.close}>
                  Закрыть
                </button>
                <button disabled={!payGuard.canSave}
                  type="button"
                  className="btn-primary"
                  onClick={() => void payGuard.save()}
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
