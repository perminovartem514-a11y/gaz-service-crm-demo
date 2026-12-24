import { WorkOrder } from '../types';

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

  const svcDisc = clampPct(order.serviceDiscountPct);
  const prodDisc = clampPct(order.productDiscountPct);

  const servicesTotal = roundMoney(servicesSubtotal * (1 - svcDisc / 100));
  const productsTotal = roundMoney(productsSubtotal * (1 - prodDisc / 100));
  const grandTotal = roundMoney(servicesTotal + productsTotal);
  const paidAmount = roundMoney(clampNonNegative(order.paidAmount));
  const balanceDue = roundMoney(grandTotal - paidAmount);

  const totalProductCost = roundMoney(
    order.products.reduce((sum, p) => sum + clampNonNegative(p.qty) * clampNonNegative(p.purchasePrice), 0)
  );

  const totalLaborFot = roundMoney(
    order.services.reduce((sum, s) => {
      const lineRev = calcLineTotal(s.qty, s.price, s.discountPct) * (1 - svcDisc / 100);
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
