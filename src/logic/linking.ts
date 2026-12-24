import {
  LinkedItemRef,
  ServiceItem,
  StaffMember,
  WarehouseItem,
  WorkOrder,
  WorkOrderProductLine,
  WorkOrderServiceLine,
  makeId,
} from '../types';
import { clampNonNegative, roundQty } from './math';

export interface AddServiceResult {
  order: WorkOrder;
  addedProductsCount: number;
  addedServicesCount: number;
  message: string;
}

/**
 * Adds a service to a work order along with its linked products, consumables,
 * and linked services (cycle-safe). Deduplicates by incrementing qty when
 * the same service or product line already exists.
 */
export function addServiceWithLinks(
  order: WorkOrder,
  service: ServiceItem,
  allServices: ServiceItem[],
  warehouse: WarehouseItem[],
  defaultExecutor?: StaffMember
): AddServiceResult {
  const servicesList: WorkOrderServiceLine[] = order.services.map((s) => ({ ...s }));
  const productsList: WorkOrderProductLine[] = order.products.map((p) => ({ ...p }));

  const serviceById = new Map(allServices.map((s) => [s.id, s]));
  const itemById = new Map(warehouse.map((w) => [w.id, w]));

  const visited = new Set<string>();
  let addedServicesCount = 0;
  let addedProductsCount = 0;

  const execId = defaultExecutor?.id ?? '';
  const execName = defaultExecutor?.name ?? 'Не назначен';

  const upsertProduct = (
    ref: LinkedItemRef,
    source: 'service' | 'consumable',
    sourceLabel: string
  ) => {
    const item = itemById.get(ref.itemId);
    const qty = roundQty(clampNonNegative(ref.qty));
    if (!item || qty <= 0) return;

    const existing = productsList.find((p) => p.itemId === item.id);
    if (existing) {
      existing.qty = roundQty(existing.qty + qty);
    } else {
      productsList.push({
        id: makeId('wop'),
        itemId: item.id,
        name: item.name,
        oem: item.oem,
        warehouse: item.warehouse,
        unit: item.unit,
        qty,
        price: item.salePrice,
        purchasePrice: item.purchasePrice,
        discountPct: 0,
        source,
        sourceLabel,
      });
    }
    addedProductsCount += 1;
  };

  const applyService = (svc: ServiceItem) => {
    if (visited.has(svc.id)) return;
    visited.add(svc.id);

    const existingSvc = servicesList.find((line) => line.serviceId === svc.id);
    if (existingSvc) {
      existingSvc.qty = roundQty(existingSvc.qty + 1);
    } else {
      servicesList.push({
        id: makeId('wos'),
        serviceId: svc.id,
        name: svc.name,
        executorId: execId,
        executorName: execName,
        qty: 1,
        price: svc.price,
        discountPct: 0,
        salaryType: svc.salaryType,
        salaryValue: svc.salaryValue,
      });
    }
    addedServicesCount += 1;

    const shortLabel = svc.name.length > 26 ? svc.name.slice(0, 26) + '…' : svc.name;

    for (const ref of svc.linkedProducts) {
      upsertProduct(ref, 'service', `из «${shortLabel}»`);
    }
    for (const ref of svc.consumables) {
      upsertProduct(ref, 'consumable', `расх. «${shortLabel}»`);
    }
    for (const linkedId of svc.linkedServiceIds) {
      const child = serviceById.get(linkedId);
      if (child) applyService(child);
    }
  };

  applyService(service);

  const parts: string[] = [`Услуга «${service.name}» добавлена`];
  if (addedProductsCount > 0) {
    parts.push(`подтянуто товаров/расходников: ${addedProductsCount}`);
  }
  if (addedServicesCount > 1) {
    parts.push(`связанных услуг: ${addedServicesCount - 1}`);
  }

  return {
    order: {
      ...order,
      services: servicesList,
      products: productsList,
    },
    addedProductsCount,
    addedServicesCount,
    message: parts.join(' · '),
  };
}

function mergeLinkedRefs(base: LinkedItemRef[], incoming: LinkedItemRef[]): LinkedItemRef[] {
  const map = new Map<string, number>();
  for (const r of base) {
    if (!r.itemId || r.qty <= 0) continue;
    map.set(r.itemId, roundQty(r.qty));
  }
  for (const r of incoming) {
    if (!r.itemId || r.qty <= 0) continue;
    if (!map.has(r.itemId)) {
      map.set(r.itemId, roundQty(r.qty));
    }
  }
  return Array.from(map.entries()).map(([itemId, qty]) => ({ itemId, qty }));
}

/**
 * Merges duplicate service `sourceId` into `targetId`:
 * - Transfers unique consumables, linkedProducts, and linkedServiceIds to target.
 * - Removes sourceId from services list.
 * - Rewrites any linkedServiceIds and workOrder service references from sourceId -> targetId.
 */
export function mergeServices(
  services: ServiceItem[],
  workOrders: WorkOrder[],
  sourceId: string,
  targetId: string
): { services: ServiceItem[]; workOrders: WorkOrder[] } {
  if (!sourceId || !targetId || sourceId === targetId) {
    return { services, workOrders };
  }
  const source = services.find((s) => s.id === sourceId);
  const target = services.find((s) => s.id === targetId);
  if (!source || !target) {
    return { services, workOrders };
  }

  const mergedLinkedIds = Array.from(
    new Set([...target.linkedServiceIds, ...source.linkedServiceIds])
  ).filter((id) => id !== targetId && id !== sourceId);

  const nextServices = services
    .filter((s) => s.id !== sourceId)
    .map((s) => {
      if (s.id === targetId) {
        return {
          ...s,
          consumables: mergeLinkedRefs(s.consumables, source.consumables),
          linkedProducts: mergeLinkedRefs(s.linkedProducts, source.linkedProducts),
          linkedServiceIds: mergedLinkedIds,
        };
      }
      if (s.linkedServiceIds.includes(sourceId)) {
        const updated = Array.from(
          new Set(s.linkedServiceIds.map((id) => (id === sourceId ? targetId : id)))
        ).filter((id) => id !== s.id);
        return { ...s, linkedServiceIds: updated };
      }
      return s;
    });

  const nextWorkOrders = workOrders.map((wo) => {
    const hasRef = wo.services.some((line) => line.serviceId === sourceId);
    if (!hasRef) return wo;
    return {
      ...wo,
      services: wo.services.map((line) =>
        line.serviceId === sourceId
          ? { ...line, serviceId: targetId, name: target.name }
          : line
      ),
    };
  });

  return { services: nextServices, workOrders: nextWorkOrders };
}
