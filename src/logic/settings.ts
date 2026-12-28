import {
  AutoRecommendationRule,
  ClientRecord,
  CrmSettings,
  DiscountCardItem,
  MarkupRule,
  PermissionLevel,
  PermissionSection,
  RequiredDocType,
  RoleId,
  ServiceItem,
  StatusId,
  WarehouseItem,
  WorkOrder,
  buildDefaultRequiredFieldsMatrix,
  buildDefaultRolePermissions,
  buildDefaultSettings,
} from '../types';
import { clampNonNegative, clampPct, roundMoney } from './math';
import { applyPriceRounding } from './appSettings';

export const COMPLETED_STATUS_IDS: ReadonlySet<StatusId> = new Set<StatusId>([
  'completed_paid',
  'completed_table',
  'completed_debt',
  'closed',
  'ready_unpaid',
  'ready_cashless_hold',
  'shipped',
]);

export function isCompletedStatus(status: StatusId): boolean {
  return COMPLETED_STATUS_IDS.has(status);
}

/**
 * Splus «Проценка»: рассчитывает розничную цену по диапазонам закупочной цены.
 */
export function calcMarkupPrice(purchasePrice: number, rules: MarkupRule[] | undefined, rounding?: CrmSettings['priceRounding']): number {
  const base = clampNonNegative(purchasePrice);
  if (base <= 0) return 0;
  const list = rules && rules.length > 0 ? rules : buildDefaultSettings().markupRules ?? [];
  const matched = list.find((r) => base >= r.priceFrom && base <= r.priceTo);
  const markupPct = matched ? matched.markupPct : 35;
  return applyPriceRounding(base * (1 + markupPct / 100), rounding);
}

/**
 * Получить цену товара по выбранному типу цен (Розничная, Оптовая, Корпоративная, Закупочная и др.).
 */
export function resolveItemPriceByType(
  item: WarehouseItem,
  priceTypeId: string | undefined,
  settings: CrmSettings
): number {
  const priceTypes = settings.priceTypes ?? buildDefaultSettings().priceTypes ?? [];
  const targetId = priceTypeId || priceTypes.find((p) => p.isDefault)?.id || 'pt-retail';
  if (item.pricesByType && Number.isFinite(item.pricesByType[targetId])) {
    return applyPriceRounding(clampNonNegative(item.pricesByType[targetId]), settings.priceRounding);
  }
  const pt = priceTypes.find((p) => p.id === targetId);
  if (!pt) return applyPriceRounding(item.salePrice, settings.priceRounding);
  if (pt.id === 'pt-purchase' || pt.markupPct === 0) {
    return applyPriceRounding(item.purchasePrice, settings.priceRounding);
  }
  if (pt.isDefault) {
    return applyPriceRounding(item.salePrice > 0 ? item.salePrice : calcMarkupPrice(item.purchasePrice, settings.markupRules, settings.priceRounding), settings.priceRounding);
  }
  return applyPriceRounding(clampNonNegative(item.purchasePrice) * (1 + pt.markupPct / 100), settings.priceRounding);
}

/**
 * Сгенерировать матрицу цен товара по всем типам цен из настроек.
 */
export function generateItemPricesByType(
  item: WarehouseItem,
  settings: CrmSettings
): Record<string, number> {
  const priceTypes = settings.priceTypes ?? buildDefaultSettings().priceTypes ?? [];
  const result: Record<string, number> = {};
  for (const pt of priceTypes) {
    if (pt.id === 'pt-purchase' || pt.markupPct === 0) {
      result[pt.id] = applyPriceRounding(item.purchasePrice, settings.priceRounding);
    } else if (pt.isDefault) {
      result[pt.id] = calcMarkupPrice(item.purchasePrice, settings.markupRules, settings.priceRounding);
    } else {
      result[pt.id] = applyPriceRounding(clampNonNegative(item.purchasePrice) * (1 + pt.markupPct / 100), settings.priceRounding);
    }
  }
  return result;
}

/**
 * Найти тип цены из договора контрагента по умолчанию (или первого договора).
 */
export function resolveContractorPriceType(
  client: ClientRecord | undefined,
  mode: 'sale' | 'purchase',
  settings: CrmSettings
): string | undefined {
  if (!client || !client.contracts || client.contracts.length === 0) {
    const def = (settings.priceTypes ?? []).find((p) => p.isDefault);
    return mode === 'purchase' ? 'pt-purchase' : def?.id;
  }
  const defContract = client.contracts.find((c) => c.isDefault) ?? client.contracts[0];
  const chosen = mode === 'sale' ? defContract.salePriceTypeId : defContract.purchasePriceTypeId;
  if (chosen) return chosen;
  const def = (settings.priceTypes ?? []).find((p) => p.isDefault);
  return mode === 'purchase' ? 'pt-purchase' : def?.id;
}

/**
 * Рассчитать цену услуги по правилам Splus:
 * 1) Если задана цена для конкретного класса авто (сложности) -> берём её.
 * 2) Если в глобальных настройках fixedServicePrice === false -> normHours * normHourRate.
 * 3) Иначе базовая фиксированная цена service.price.
 */
export function resolveServicePrice(
  service: ServiceItem,
  complexity: string | undefined,
  settings: CrmSettings
): number {
  if (complexity && service.priceByComplexity && Number.isFinite(service.priceByComplexity[complexity])) {
    const override = service.priceByComplexity[complexity];
    if (override > 0) return applyPriceRounding(override, settings.priceRounding);
  }
  const fixed = settings.fixedServicePrice !== false;
  if (!fixed && service.normHours > 0) {
    const rate = settings.normHourRate ?? 2200;
    return applyPriceRounding(service.normHours * rate, settings.priceRounding);
  }
  return applyPriceRounding(clampNonNegative(service.price), settings.priceRounding);
}

/**
 * Вернуть раздельные проценты скидок дисконтной карты (на услуги и на товары).
 */
export function getDiscountCardRates(
  cardIdOrName: string | undefined,
  settings: CrmSettings
): { card: DiscountCardItem | null; servicePct: number; productPct: number } {
  if (!cardIdOrName) return { card: null, servicePct: 0, productPct: 0 };
  const q = cardIdOrName.trim().toLowerCase();
  const card =
    (settings.discountCards ?? []).find(
      (c) => c.id === cardIdOrName || c.name.trim().toLowerCase() === q
    ) ?? null;
  if (!card) return { card: null, servicePct: 0, productPct: 0 };
  const servicePct = clampPct(card.serviceDiscountPct ?? card.discountPct ?? 0);
  const productPct = clampPct(card.productDiscountPct ?? card.discountPct ?? 0);
  return { card, servicePct, productPct };
}

export const REQUIRED_FIELD_LABELS: Record<string, string> = {
  clientName: 'Клиент (ФИО / организация)',
  clientPhone: 'Телефон клиента',
  vehicleModel: 'Автомобиль (марка и модель)',
  vehiclePlate: 'Госномер автомобиля',
  postId: 'Пост / бокс',
  mileage: 'Пробег (км)',
  appealReason: 'Причина обращения',
  responsible: 'Ответственный сотрудник',
  deliveryDate: 'Срок поставки',
  supplier: 'Поставщик',
  invoiceNumber: 'Номер накладной',
  warehouse: 'Склад',
};

/**
 * Валидация документа по матрице обязательных полей Splus (Любой статус / Статус «Выполнен»).
 */
export function validateDocumentRequiredFields(
  docType: RequiredDocType,
  doc: Record<string, unknown>,
  status: StatusId,
  settings: CrmSettings
): string[] {
  const matrix = settings.requiredFieldsMatrix ?? buildDefaultRequiredFieldsMatrix();
  const ruleSet = matrix[docType];
  const errors: string[] = [];
  if (!ruleSet) return errors;

  const isCompleted = isCompletedStatus(status);
  const fieldsToCheck = new Set<string>();

  for (const [field, req] of Object.entries(ruleSet.anyStatus ?? {})) {
    if (req) fieldsToCheck.add(field);
  }
  if (isCompleted) {
    for (const [field, req] of Object.entries(ruleSet.completedStatus ?? {})) {
      if (req) fieldsToCheck.add(field);
    }
  }
  // Backward compatibility with legacy settings.requiredFields for workOrder
  if (docType === 'workOrder' && settings.requiredFields) {
    for (const [field, req] of Object.entries(settings.requiredFields)) {
      if (req) fieldsToCheck.add(field);
    }
  }

  const checkEmpty = (field: string): boolean => {
    const val = doc[field];
    if (field === 'postId' || field === 'mileage') {
      return typeof val !== 'number' || !Number.isFinite(val) || val <= 0;
    }
    if (field === 'responsible') {
      const arr = doc['responsibleIds'];
      return !Array.isArray(arr) || arr.length === 0;
    }
    return typeof val !== 'string' || val.trim().length === 0;
  };

  for (const field of fieldsToCheck) {
    if (checkEmpty(field)) {
      const label = REQUIRED_FIELD_LABELS[field] ?? field;
      const scope = isCompleted && !ruleSet.anyStatus?.[field] ? ' (для завершённого статуса)' : '';
      errors.push(`Заполните обязательное поле «${label}»${scope}.`);
    }
  }

  // Mileage control check: warn/block if new mileage is lower than previous known mileage for the same plate
  if (docType === 'workOrder' && settings.mileageControl && typeof doc['mileage'] === 'number' && doc['mileage'] < 0) {
    errors.push('Пробег не может быть отрицательным.');
  }

  return errors;
}

export interface AutoRecSuggestion {
  ruleId: string;
  name: string;
  recType: 'service' | 'product';
  estimatedPrice: number;
  reason: string;
  urgency: 'Средняя' | 'Срочно';
}

/**
 * Расчёт авторекомендаций Splus по правилам пробега / времени (что наступит ранее).
 */
export function calcAutoRecommendations(
  currentMileage: number,
  vehiclePlate: string,
  previousOrders: WorkOrder[],
  settings: CrmSettings,
  todayIso: string
): AutoRecSuggestion[] {
  const rules: AutoRecommendationRule[] =
    settings.autoRecommendationRules ?? buildDefaultSettings().autoRecommendationRules ?? [];
  if (rules.length === 0) return [];

  const mode = settings.autoRecommendationMode ?? 'mileage_or_time';
  const avgDailyKm = Math.max(1, settings.avgDailyMileageKm ?? 120);
  const plateNorm = vehiclePlate.trim().toLowerCase();

  // Find last service order for this vehicle
  const matching = previousOrders
    .filter((wo) => plateNorm && wo.vehiclePlate.trim().toLowerCase() === plateNorm)
    .sort((a, b) => (b.startDateTime || '').localeCompare(a.startDateTime || ''));

  const lastOrder = matching[0];
  const lastMileage = lastOrder ? lastOrder.mileage : 0;
  const lastDateStr = lastOrder ? lastOrder.startDateTime.slice(0, 10) : '';

  const daysBetween = (fromIso: string, toIso: string): number => {
    if (!fromIso || !toIso) return 0;
    const a = new Date(fromIso + 'T00:00:00').getTime();
    const b = new Date(toIso + 'T00:00:00').getTime();
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    return Math.max(0, Math.floor((b - a) / 86400000));
  };

  const elapsedDays = lastDateStr ? daysBetween(lastDateStr, todayIso) : 0;
  const projectedKm =
    currentMileage > lastMileage
      ? currentMileage - lastMileage
      : elapsedDays * avgDailyKm;

  const suggestions: AutoRecSuggestion[] = [];
  for (const rule of rules) {
    // Check either interval since last visit OR milestone multiple on current mileage
    const mileageHit =
      (lastOrder && projectedKm >= rule.intervalKm) ||
      (!lastOrder && currentMileage > 0 && currentMileage % rule.intervalKm >= rule.intervalKm * 0.85) ||
      (!lastOrder && currentMileage >= rule.intervalKm);
    const timeHit = lastOrder ? elapsedDays >= rule.intervalDays : false;

    const triggered =
      mode === 'mileage_only'
        ? mileageHit
        : mode === 'time_only'
        ? timeHit
        : mileageHit || timeHit;

    if (triggered) {
      const reasons: string[] = [];
      if (mileageHit) {
        reasons.push(
          lastOrder
            ? `пройдено ~${Math.round(projectedKm).toLocaleString('ru-RU')} км (порог ${rule.intervalKm.toLocaleString('ru-RU')} км)`
            : `пробег ${currentMileage.toLocaleString('ru-RU')} км (регламент каждые ${rule.intervalKm.toLocaleString('ru-RU')} км)`
        );
      }
      if (timeHit) {
        reasons.push(`прошло ${elapsedDays} дн. (порог ${rule.intervalDays} дн.)`);
      }
      suggestions.push({
        ruleId: rule.id,
        name: rule.name,
        recType: rule.recType,
        estimatedPrice: rule.estimatedPrice ?? 0,
        reason: reasons.join('; '),
        urgency: (lastOrder && projectedKm >= rule.intervalKm * 1.15) || elapsedDays >= rule.intervalDays * 1.15 ? 'Срочно' : 'Средняя',
      });
    }
  }
  return suggestions;
}

export const ROLE_LABELS: Record<RoleId, string> = {
  admin: 'Администратор',
  advisor: 'Приёмщик',
  mechanic: 'Механик',
  storekeeper: 'Кладовщик',
};

export const SECTION_LABELS: Record<PermissionSection, string> = {
  calendar: 'Календарь',
  orders: 'Заказ-наряды',
  sales: 'Продажи',
  warehouse: 'Склад',
  services: 'Услуги',
  clients: 'Контрагенты',
  staff: 'Сотрудники',
  tasks: 'Задачник',
  reports: 'Отчёты',
  settings: 'Настройки',
};

export function getSectionPermission(
  roleId: RoleId | undefined,
  section: PermissionSection,
  settings: CrmSettings
): PermissionLevel {
  const role: RoleId = roleId ?? settings.activeRoleId ?? 'admin';
  const matrix = settings.rolePermissions ?? buildDefaultRolePermissions();
  return matrix[role]?.[section] ?? 'full';
}

export function canAccessSection(
  roleId: RoleId | undefined,
  section: PermissionSection,
  settings: CrmSettings
): boolean {
  return getSectionPermission(roleId, section, settings) !== 'none';
}

export function canEditSection(
  roleId: RoleId | undefined,
  section: PermissionSection,
  settings: CrmSettings
): boolean {
  return getSectionPermission(roleId, section, settings) === 'full';
}
