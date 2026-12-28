import { WorkOrder, WorkOrderServiceLine } from '../types';

export function roundQty(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n * 1000) / 1000;
  return Object.is(r, -0) ? 0 : r;
}

export function roundMoney(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const r = Math.round(n * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

export function clampNonNegative(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n;
}

export function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 100) return 100;
  return n;
}

export function calcLineTotal(qty: number, price: number, discountPct = 0): number {
  const q = clampNonNegative(qty);
  const p = clampNonNegative(price);
  const d = clampPct(discountPct);
  return roundMoney(q * p * (1 - d / 100));
}

export interface WorkOrderTotals {
  servicesSubtotal: number;
  productsSubtotal: number;
  servicesDiscountRub: number;
  productsDiscountRub: number;
  servicesTotal: number;
  productsTotal: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  totalProductCost: number;
  totalLaborFot: number;
  grossProfit: number;
}

export function calcWorkOrderTotals(order: WorkOrder): WorkOrderTotals {
  const servicesSubtotal = roundMoney(
    order.services.reduce((sum, s) => sum + calcLineTotal(s.qty, s.price, s.discountPct), 0)
  );
  const productsSubtotal = roundMoney(
    order.products.reduce((sum, p) => sum + calcLineTotal(p.qty, p.price, p.discountPct), 0)
  );

  const svcType = order.serviceDiscountType ?? 'pct';
  const svcVal =
    order.serviceDiscountValue !== undefined
      ? clampNonNegative(order.serviceDiscountValue)
      : clampPct(order.serviceDiscountPct);
  const servicesDiscountRub =
    svcType === 'rub'
      ? roundMoney(Math.min(servicesSubtotal, svcVal))
      : roundMoney(servicesSubtotal * (clampPct(svcVal) / 100));

  const prodType = order.productDiscountType ?? 'pct';
  const prodVal =
    order.productDiscountValue !== undefined
      ? clampNonNegative(order.productDiscountValue)
      : clampPct(order.productDiscountPct);
  const productsDiscountRub =
    prodType === 'rub'
      ? roundMoney(Math.min(productsSubtotal, prodVal))
      : roundMoney(productsSubtotal * (clampPct(prodVal) / 100));

  const servicesTotal = roundMoney(Math.max(0, servicesSubtotal - servicesDiscountRub));
  const productsTotal = roundMoney(Math.max(0, productsSubtotal - productsDiscountRub));
  const grandTotal = roundMoney(servicesTotal + productsTotal);
  const paidAmount = roundMoney(clampNonNegative(order.paidAmount));
  const balanceDue = roundMoney(grandTotal - paidAmount);

  const totalProductCost = roundMoney(
    order.products.reduce(
      (sum, p) =>
        p.stockGroup === 'client'
          ? sum
          : sum + clampNonNegative(p.qty) * clampNonNegative(p.purchasePrice),
      0
    )
  );

  const svcRatio = servicesSubtotal > 0 ? servicesTotal / servicesSubtotal : 1;
  const totalLaborFot = roundMoney(
    order.services.reduce((sum, s) => {
      const lineRev = calcLineTotal(s.qty, s.price, s.discountPct) * svcRatio;
      if (s.salaryType === 'fixed') {
        return sum + clampNonNegative(s.salaryValue) * clampNonNegative(s.qty);
      }
      return sum + lineRev * (clampPct(s.salaryValue) / 100);
    }, 0)
  );

  const grossProfit = roundMoney(grandTotal - totalProductCost - totalLaborFot);

  return {
    servicesSubtotal,
    productsSubtotal,
    servicesDiscountRub,
    productsDiscountRub,
    servicesTotal,
    productsTotal,
    grandTotal,
    paidAmount,
    balanceDue,
    totalProductCost,
    totalLaborFot,
    grossProfit,
  };
}

export function calcServiceLineSalary(
  line: Pick<WorkOrderServiceLine, 'qty' | 'price' | 'discountPct' | 'salaryType' | 'salaryValue'>
): number {
  const lineTotal = calcLineTotal(line.qty, line.price, line.discountPct);
  if (line.salaryType === 'fixed') {
    return roundMoney(clampNonNegative(line.salaryValue) * clampNonNegative(line.qty));
  }
  return roundMoney(lineTotal * (clampPct(line.salaryValue) / 100));
}
