import {
  CrmSettings,
  Sale,
  ServiceItem,
  StaffExtraPercents,
  StaffMember,
  TimesheetRecord,
  WorkOrder,
  WorkOrderServiceLine,
} from '../types';
import { calcLineTotal, calcWorkOrderTotals, clampNonNegative, clampPct, roundMoney } from './math';

export interface ExecutorLinePay {
  workOrderId: string;
  workOrderNumber: string;
  date: string;
  vehicle: string;
  serviceName: string;
  staffId: string;
  staffName: string;
  baseAmount: number;
  consumablesDeducted: number;
  payAmount: number;
  ruleSource: 'service_staff_override' | 'staff_service_override' | 'service_default' | 'staff_default' | 'hourly';
  comment: string;
}

export interface OrderSalaryBreakdown {
  executorsPayTotal: number;
  responsiblesPayTotal: number;
  executorLines: ExecutorLinePay[];
  responsibleLines: {
    staffId: string;
    staffName: string;
    amount: number;
    comment: string;
  }[];
}

export interface StaffSalarySummaryRow {
  staffId: string;
  staffName: string;
  role: string;
  outputPay: number;
  responsiblePay: number;
  baseSalaryPay: number;
  timesheetPay: number;
  extraCompanyPay: number;
  totalPay: number;
  ordersCount: number;
  worksCount: number;
  lines: ExecutorLinePay[];
}

/**
 * Рассчитать оплату исполнителя за одну строку услуги в заказ-наряде по приоритету Splus:
 * 1) Индивидуальное переопределение на карточке Услуги (service.salaryOverridesByStaff[staff.id])
 * 2) Индивидуальное переопределение на карточке Сотрудника (staff.serviceFixedOverrides / servicePercentOverrides)
 * 3) Значение по умолчанию на карточке Услуги (service.salaryType / service.salaryValue)
 * 4) Значение по умолчанию на карточке Сотрудника (hourlyRate * normHours / fixedSalary / defaultSalaryPercent)
 *
 * Учитывает глобальные переключатели Splus:
 * - applyDiscountToOutputPay: учитывать скидку при ЗП от выработки %
 * - deductConsumablesFromExecutorPay: вычитать себестоимость расходников при расчёте ЗП исполнителей
 */
export function resolveExecutorServicePay(
  line: WorkOrderServiceLine,
  service: ServiceItem | undefined,
  member: StaffMember | undefined,
  settings: CrmSettings,
  orderServiceDiscountPct: number,
  lineConsumablesCost = 0
): {
  payAmount: number;
  baseAmount: number;
  consumablesDeducted: number;
  ruleSource: ExecutorLinePay['ruleSource'];
  comment: string;
} {
  const applyDiscount = settings.applyDiscountToOutputPay !== false;
  const deductConsumables = settings.deductConsumablesFromExecutorPay === true;

  const grossBeforeOrderDiscount = calcLineTotal(line.qty, line.price, line.discountPct);
  const netAfterOrderDiscount = roundMoney(grossBeforeOrderDiscount * (1 - clampPct(orderServiceDiscountPct) / 100));
  const revenueBase = applyDiscount ? netAfterOrderDiscount : grossBeforeOrderDiscount;
  const consumablesDeducted = deductConsumables ? roundMoney(clampNonNegative(lineConsumablesCost)) : 0;
  const effectiveBase = roundMoney(Math.max(0, revenueBase - consumablesDeducted));

  // Priority 1: per-employee override on Service card
  if (service && member && service.salaryOverridesByStaff?.[member.id]) {
    const ov = service.salaryOverridesByStaff[member.id];
    const payAmount =
      ov.type === 'fixed'
        ? roundMoney(Math.max(0, ov.value * clampNonNegative(line.qty) - consumablesDeducted))
        : roundMoney(effectiveBase * (clampPct(ov.value) / 100));
    return {
      payAmount,
      baseAmount: effectiveBase,
      consumablesDeducted,
      ruleSource: 'service_staff_override',
      comment:
        ov.type === 'fixed'
          ? `Услуга (перс. фикс ${ov.value} ₽ × ${line.qty})`
          : `Услуга (перс. ${ov.value}%)`,
    };
  }

  // Priority 2: per-service override on Employee card
  if (service && member) {
    if (member.serviceFixedOverrides && Number.isFinite(member.serviceFixedOverrides[service.id])) {
      const fixedVal = member.serviceFixedOverrides[service.id];
      const payAmount = roundMoney(Math.max(0, fixedVal * clampNonNegative(line.qty) - consumablesDeducted));
      return {
        payAmount,
        baseAmount: effectiveBase,
        consumablesDeducted,
        ruleSource: 'staff_service_override',
        comment: `Сотрудник (фикс ${fixedVal} ₽ × ${line.qty})`,
      };
    }
    if (member.servicePercentOverrides && Number.isFinite(member.servicePercentOverrides[service.id])) {
      const pctVal = clampPct(member.servicePercentOverrides[service.id]);
      return {
        payAmount: roundMoney(effectiveBase * (pctVal / 100)),
        baseAmount: effectiveBase,
        consumablesDeducted,
        ruleSource: 'staff_service_override',
        comment: `Сотрудник (перс. ${pctVal}%)`,
      };
    }
  }

  // Priority 3: Service card default (or line-level salary override if explicitly set)
  if (service && service.salaryValue > 0) {
    const payAmount =
      service.salaryType === 'fixed'
        ? roundMoney(Math.max(0, service.salaryValue * clampNonNegative(line.qty) - consumablesDeducted))
        : roundMoney(effectiveBase * (clampPct(service.salaryValue) / 100));
    return {
      payAmount,
      baseAmount: effectiveBase,
      consumablesDeducted,
      ruleSource: 'service_default',
      comment:
        service.salaryType === 'fixed'
          ? `По услуге (фикс ${service.salaryValue} ₽ × ${line.qty})`
          : `По услуге (${service.salaryValue}%)`,
    };
  }

  // Priority 4: Employee card default (hourly × normHours, fixed, or percent)
  if (member) {
    if (member.salaryScheme === 'hourly' && (member.hourlyRate ?? 0) > 0) {
      const nh = line.normHours ?? service?.normHours ?? 1;
      const payAmount = roundMoney(Math.max(0, (member.hourlyRate ?? 0) * nh * clampNonNegative(line.qty) - consumablesDeducted));
      return {
        payAmount,
        baseAmount: effectiveBase,
        consumablesDeducted,
        ruleSource: 'hourly',
        comment: `По н/ч (${member.hourlyRate} ₽/ч × ${nh} н/ч)`,
      };
    }
    if (member.salaryScheme === 'fixed' && (member.fixedSalary ?? 0) > 0) {
      const payAmount = roundMoney(Math.max(0, (member.fixedSalary ?? 0) * clampNonNegative(line.qty) - consumablesDeducted));
      return {
        payAmount,
        baseAmount: effectiveBase,
        consumablesDeducted,
        ruleSource: 'staff_default',
        comment: `Ставка сотрудника (фикс ${member.fixedSalary} ₽)`,
      };
    }
    const pct = clampPct(member.defaultSalaryPercent ?? line.salaryValue ?? 0);
    return {
      payAmount: roundMoney(effectiveBase * (pct / 100)),
      baseAmount: effectiveBase,
      consumablesDeducted,
      ruleSource: 'staff_default',
      comment: `По сотруднику (${pct}%)`,
    };
  }

  // Fallback to line salaryValue
  const payAmount =
    line.salaryType === 'fixed'
      ? roundMoney(Math.max(0, line.salaryValue * clampNonNegative(line.qty) - consumablesDeducted))
      : roundMoney(effectiveBase * (clampPct(line.salaryValue) / 100));
  return {
    payAmount,
    baseAmount: effectiveBase,
    consumablesDeducted,
    ruleSource: 'service_default',
    comment: line.salaryType === 'fixed' ? `Фикс ${line.salaryValue} ₽` : `${line.salaryValue}%`,
  };
}

/**
 * Рассчитать разбивку зарплаты по одному заказ-наряду:
 * - Зарплата исполнителей (по каждой услуге)
 * - Зарплата приёмщиков / ответственных (по 5 «ответственным» процентам из Дополнительно)
 */
export function calcOrderSalaryBreakdown(
  order: WorkOrder,
  services: ServiceItem[],
  staff: StaffMember[],
  settings: CrmSettings,
  orderFifoGoodsCost: number,
  orderConsumablesCost: number
): OrderSalaryBreakdown {
  const serviceMap = new Map(services.map((s) => [s.id, s]));
  const staffMap = new Map(staff.map((m) => [m.id, m]));
  const totals = calcWorkOrderTotals(order);

  // Distribute consumables cost proportionally across service lines if deductConsumablesFromExecutorPay is ON
  const totalServiceLines = order.services.length || 1;
  const executorLines: ExecutorLinePay[] = [];
  let executorsPayTotal = 0;

  // Та же скидка, что используется для итога заказ-наряда: и в процентах, и в рублях.
  const effectiveServiceDiscountPct =
    order.serviceDiscountType === 'rub'
      ? (totals.servicesSubtotal > 0 ? (totals.servicesDiscountRub / totals.servicesSubtotal) * 100 : 0)
      : order.serviceDiscountValue !== undefined
        ? clampPct(order.serviceDiscountValue)
        : order.serviceDiscountPct;

  for (const line of order.services) {
    const svc = line.serviceId ? serviceMap.get(line.serviceId) : undefined;
    const member = line.executorId ? staffMap.get(line.executorId) : undefined;
    const perLineConsumables = roundMoney(orderConsumablesCost / totalServiceLines);
    const res = resolveExecutorServicePay(
      line,
      svc,
      member,
      settings,
      effectiveServiceDiscountPct,
      perLineConsumables
    );
    executorsPayTotal = roundMoney(executorsPayTotal + res.payAmount);
    executorLines.push({
      workOrderId: order.id,
      workOrderNumber: order.number,
      date: order.startDateTime.slice(0, 10),
      vehicle: `${order.vehicleModel} (${order.vehiclePlate})`,
      serviceName: line.name,
      staffId: line.executorId || 'unassigned',
      staffName: member?.name || line.executorName || 'Не назначен',
      baseAmount: res.baseAmount,
      consumablesDeducted: res.consumablesDeducted,
      payAmount: res.payAmount,
      ruleSource: res.ruleSource,
      comment: res.comment,
    });
  }

  // Responsible staff (приёмщики / ответственные) pay from the 5 responsible % in extraPercents
  const applyRespDiscount = settings.applyDiscountToResponsiblePay !== false;
  const orderRevenue = applyRespDiscount
    ? totals.grandTotal
    : roundMoney(totals.servicesSubtotal + totals.productsSubtotal);
  const orderServicesRev = applyRespDiscount ? totals.servicesTotal : totals.servicesSubtotal;
  const orderGoodsRev = applyRespDiscount ? totals.productsTotal : totals.productsSubtotal;
  const orderGoodsProfit = roundMoney(Math.max(0, orderGoodsRev - orderFifoGoodsCost));
  const preliminaryGrossProfit = roundMoney(
    Math.max(0, orderRevenue - orderFifoGoodsCost - orderConsumablesCost - executorsPayTotal)
  );

  const responsibleIds = order.responsibleIds ?? [];
  const responsibleLines: OrderSalaryBreakdown['responsibleLines'] = [];
  let responsiblesPayTotal = 0;

  for (const respId of responsibleIds) {
    const member = staffMap.get(respId);
    if (!member || !member.extraPercents) continue;
    const ep: StaffExtraPercents = member.extraPercents;
    let amt = 0;
    const parts: string[] = [];

    if ((ep.responsibleRevenuePct ?? 0) > 0) {
      const a = roundMoney(orderRevenue * (clampPct(ep.responsibleRevenuePct!) / 100));
      amt = roundMoney(amt + a);
      parts.push(`${ep.responsibleRevenuePct}% выручки отв.`);
    }
    if ((ep.responsibleServicesPct ?? 0) > 0) {
      const a = roundMoney(orderServicesRev * (clampPct(ep.responsibleServicesPct!) / 100));
      amt = roundMoney(amt + a);
      parts.push(`${ep.responsibleServicesPct}% услуг отв.`);
    }
    if ((ep.responsibleGoodsRevenuePct ?? 0) > 0) {
      const a = roundMoney(orderGoodsRev * (clampPct(ep.responsibleGoodsRevenuePct!) / 100));
      amt = roundMoney(amt + a);
      parts.push(`${ep.responsibleGoodsRevenuePct}% товаров отв.`);
    }
    if ((ep.responsibleGoodsProfitPct ?? 0) > 0) {
      const a = roundMoney(orderGoodsProfit * (clampPct(ep.responsibleGoodsProfitPct!) / 100));
      amt = roundMoney(amt + a);
      parts.push(`${ep.responsibleGoodsProfitPct}% прибыли по товарам отв.`);
    }
    if ((ep.responsibleGrossProfitPct ?? 0) > 0) {
      const a = roundMoney(preliminaryGrossProfit * (clampPct(ep.responsibleGrossProfitPct!) / 100));
      amt = roundMoney(amt + a);
      parts.push(`${ep.responsibleGrossProfitPct}% валовой прибыли отв.`);
    }

    if (amt > 0) {
      responsiblesPayTotal = roundMoney(responsiblesPayTotal + amt);
      responsibleLines.push({
        staffId: member.id,
        staffName: member.name,
        amount: amt,
        comment: parts.join(' + '),
      });
    }
  }

  return {
    executorsPayTotal,
    responsiblesPayTotal,
    executorLines,
    responsibleLines,
  };
}

/**
 * Рассчитать табельную оплату сотрудника за месяц (по дням и/или часам из Табеля).
 */
export function calcTimesheetPay(
  member: StaffMember,
  timesheets: TimesheetRecord[],
  month?: string
): number {
  const dayRate = clampNonNegative(member.timesheetDayRate ?? 0);
  const hourRate = clampNonNegative(member.timesheetHourRate ?? 0);
  if (dayRate <= 0 && hourRate <= 0) return 0;

  const matching = timesheets.filter(
    (t) => t.staffId === member.id && (!month || t.month === month)
  );
  let daysWorked = 0;
  let hoursWorked = 0;
  for (const rec of matching) {
    for (const code of Object.values(rec.days)) {
      if (code === '8') {
        daysWorked += 1;
        hoursWorked += 8;
      } else if (code === '12') {
        daysWorked += 1;
        hoursWorked += 12;
      }
    }
  }
  return roundMoney(daysWorked * dayRate + hoursWorked * hourRate);
}

/**
 * Сводный расчёт зарплаты по компании (для «Сотрудники → Начисления зарплаты» и «Отчеты → Начисления зарплат»).
 */
export function calcCompanySalarySummary(
  workOrders: WorkOrder[],
  sales: Sale[],
  services: ServiceItem[],
  staff: StaffMember[],
  timesheets: TimesheetRecord[],
  settings: CrmSettings,
  month?: string
): StaffSalarySummaryRow[] {
  const activeStaff = staff.filter((m) => !m.deleted);
  const byStaff = new Map<string, StaffSalarySummaryRow>();
  for (const m of activeStaff) {
    byStaff.set(m.id, {
      staffId: m.id,
      staffName: m.name,
      role: m.role,
      outputPay: 0,
      responsiblePay: 0,
      baseSalaryPay: roundMoney(clampNonNegative(m.baseSalary ?? 0)),
      timesheetPay: calcTimesheetPay(m, timesheets, month),
      extraCompanyPay: 0,
      totalPay: 0,
      ordersCount: 0,
      worksCount: 0,
      lines: [],
    });
  }

  const orderIdsByStaff = new Map<string, Set<string>>();

  let companyRevenue = 0;
  let companyServices = 0;
  let companyGoodsRev = 0;
  let companyGoodsCost = 0;
  let companyConsumablesCost = 0;
  let companyExecutorsPay = 0;
  let companyResponsiblesPay = 0;

  for (const wo of workOrders) {
    if (month && !wo.startDateTime.startsWith(month)) continue;
    const totals = calcWorkOrderTotals(wo);
    const goodsLines = wo.products.filter((p) => p.source !== 'consumable' && p.stockGroup !== 'client');
    const consLines = wo.products.filter((p) => p.source === 'consumable');

    const goodsCost = roundMoney(
      goodsLines.reduce((s, p) => s + (p.fifoCostTotal ?? roundMoney(p.qty * p.purchasePrice)), 0)
    );
    const consCost = roundMoney(
      consLines.reduce((s, p) => s + (p.fifoCostTotal ?? roundMoney(p.qty * p.purchasePrice)), 0)
    );

    const breakdown = calcOrderSalaryBreakdown(wo, services, activeStaff, settings, goodsCost, consCost);

    companyRevenue = roundMoney(companyRevenue + totals.grandTotal);
    companyServices = roundMoney(companyServices + totals.servicesTotal);
    companyGoodsRev = roundMoney(companyGoodsRev + totals.productsTotal);
    companyGoodsCost = roundMoney(companyGoodsCost + goodsCost);
    companyConsumablesCost = roundMoney(companyConsumablesCost + consCost);
    companyExecutorsPay = roundMoney(companyExecutorsPay + breakdown.executorsPayTotal);
    companyResponsiblesPay = roundMoney(companyResponsiblesPay + breakdown.responsiblesPayTotal);

    for (const line of breakdown.executorLines) {
      const row = byStaff.get(line.staffId);
      if (!row) continue;
      row.outputPay = roundMoney(row.outputPay + line.payAmount);
      row.worksCount += 1;
      row.lines.push(line);
      if (!orderIdsByStaff.has(line.staffId)) orderIdsByStaff.set(line.staffId, new Set());
      orderIdsByStaff.get(line.staffId)!.add(wo.id);
    }

    for (const rl of breakdown.responsibleLines) {
      const row = byStaff.get(rl.staffId);
      if (!row) continue;
      row.responsiblePay = roundMoney(row.responsiblePay + rl.amount);
      if (!orderIdsByStaff.has(rl.staffId)) orderIdsByStaff.set(rl.staffId, new Set());
      orderIdsByStaff.get(rl.staffId)!.add(wo.id);
    }
  }

  // Include shipped sales in company-wide goods revenue
  for (const sale of sales) {
    if (sale.status !== 'shipped') continue;
    if (month && !sale.date.startsWith(month)) continue;
    const saleSub = sale.lines.reduce((s, l) => s + calcLineTotal(l.qty, l.price, l.discountPct), 0);
    const saleNet = roundMoney(saleSub * (1 - clampPct(sale.discountPct) / 100));
    const saleCost = sale.fifoCogsByItem
      ? Object.values(sale.fifoCogsByItem).reduce((a, b) => a + b, 0)
      : 0;
    companyRevenue = roundMoney(companyRevenue + saleNet);
    companyGoodsRev = roundMoney(companyGoodsRev + saleNet);
    companyGoodsCost = roundMoney(companyGoodsCost + saleCost);
  }

  const companyGoodsProfit = roundMoney(Math.max(0, companyGoodsRev - companyGoodsCost));
  const companyGrossProfit = roundMoney(
    Math.max(
      0,
      companyRevenue -
        companyGoodsCost -
        companyConsumablesCost -
        companyExecutorsPay -
        companyResponsiblesPay
    )
  );

  // Add the 5 company-wide percentages from extraPercents
  for (const m of activeStaff) {
    const row = byStaff.get(m.id)!;
    const ep = m.extraPercents;
    let extra = 0;
    if (ep) {
      if ((ep.totalRevenuePct ?? 0) > 0) extra += companyRevenue * (clampPct(ep.totalRevenuePct!) / 100);
      if ((ep.totalServicesPct ?? 0) > 0) extra += companyServices * (clampPct(ep.totalServicesPct!) / 100);
      if ((ep.totalGoodsRevenuePct ?? 0) > 0) extra += companyGoodsRev * (clampPct(ep.totalGoodsRevenuePct!) / 100);
      if ((ep.totalGoodsProfitPct ?? 0) > 0) extra += companyGoodsProfit * (clampPct(ep.totalGoodsProfitPct!) / 100);
      if ((ep.totalGrossProfitPct ?? 0) > 0) extra += companyGrossProfit * (clampPct(ep.totalGrossProfitPct!) / 100);
    }
    row.extraCompanyPay = roundMoney(extra);
    row.ordersCount = orderIdsByStaff.get(m.id)?.size ?? 0;
    row.totalPay = roundMoney(
      row.outputPay + row.responsiblePay + row.baseSalaryPay + row.timesheetPay + row.extraCompanyPay
    );
  }

  return Array.from(byStaff.values());
}

/**
 * Кнопка Splus «Скопировать з/п из» другого сотрудника.
 */
export function copySalarySettings(source: StaffMember, target: StaffMember): StaffMember {
  return {
    ...target,
    salaryScheme: source.salaryScheme,
    defaultSalaryPercent: source.defaultSalaryPercent,
    fixedSalary: source.fixedSalary,
    hourlyRate: source.hourlyRate,
    baseSalary: source.baseSalary,
    baseSalaryPayoutDay: source.baseSalaryPayoutDay,
    timesheetDayRate: source.timesheetDayRate,
    timesheetHourRate: source.timesheetHourRate,
    servicePercentOverrides: source.servicePercentOverrides
      ? { ...source.servicePercentOverrides }
      : undefined,
    serviceFixedOverrides: source.serviceFixedOverrides
      ? { ...source.serviceFixedOverrides }
      : undefined,
    extraPercents: source.extraPercents ? { ...source.extraPercents } : undefined,
  };
}
