import {
  StatusId,
  StockAdjustment,
  StockAdjustmentLine,
  StockLot,
  StockReceipt,
  StockTransfer,
  StockTransferLine,
  TransferLotSlice,
  WarehouseItem,
  WorkOrder,
  makeId,
} from '../types';
import { clampNonNegative, roundMoney, roundQty } from './math';

export const NON_DEDUCTING_STATUSES: ReadonlySet<StatusId> = new Set<StatusId>([
  'preliminary',
  'engine_prelim',
  'booked',
]);

export function shouldDeductStock(
  status: StatusId,
  statuses?: { id: string; deductsStock?: boolean }[]
): boolean {
  const meta = statuses?.find((s) => s.id === status);
  if (meta && typeof meta.deductsStock === 'boolean') return meta.deductsStock;
  return !NON_DEDUCTING_STATUSES.has(status);
}

export function getTargetDeductionMap(
  order: WorkOrder,
  statuses?: { id: string; deductsStock?: boolean }[]
): Record<string, number> {
  if (!shouldDeductStock(order.status, statuses)) {
    return {};
  }
  const map: Record<string, number> = {};
  for (const line of order.products) {
    if (line.stockGroup === 'order' || line.stockGroup === 'client') continue;
    const qty = roundQty(clampNonNegative(line.qty));
    if (!line.itemId || qty <= 0) continue;
    map[line.itemId] = roundQty((map[line.itemId] ?? 0) + qty);
  }
  return map;
}

export interface StockDeltaResult {
  warehouse: WarehouseItem[];
  deductedItems: Record<string, number>;
  changes: { itemId: string; delta: number }[];
}

export function applyWorkOrderStockDelta(
  warehouse: WarehouseItem[],
  prevDeducted: Record<string, number>,
  nextOrder: WorkOrder,
  options?: { allowNegativeStock?: boolean; statuses?: { id: string; deductsStock?: boolean }[] }
): StockDeltaResult {
  const target = getTargetDeductionMap(nextOrder, options?.statuses);
  const allIds = new Set<string>([...Object.keys(prevDeducted), ...Object.keys(target)]);

  const nextDeducted: Record<string, number> = {};
  const changes: { itemId: string; delta: number }[] = [];

  const warehouseMap = new Map(warehouse.map((w) => [w.id, { ...w }]));

  for (const itemId of allIds) {
    const prevQty = roundQty(clampNonNegative(prevDeducted[itemId] ?? 0));
    const targetQty = roundQty(clampNonNegative(target[itemId] ?? 0));
    const rawDelta = roundQty(targetQty - prevQty);

    const item = warehouseMap.get(itemId);
    if (!item) {
      continue;
    }

    if (rawDelta === 0) {
      if (prevQty > 0) nextDeducted[itemId] = prevQty;
      continue;
    }

    let actualDelta = rawDelta;
    if (rawDelta > 0 && !options?.allowNegativeStock) {
      const available = roundQty(clampNonNegative(item.stockQty));
      actualDelta = roundQty(Math.min(rawDelta, available));
    }

    const nextQty = roundQty(item.stockQty - actualDelta);
    item.stockQty = options?.allowNegativeStock ? nextQty : roundQty(clampNonNegative(nextQty));
    const recordedDeducted = roundQty(clampNonNegative(prevQty + actualDelta));
    if (recordedDeducted > 0) {
      nextDeducted[itemId] = recordedDeducted;
    }
    if (actualDelta !== 0) {
      changes.push({ itemId, delta: actualDelta });
    }
  }

  return {
    warehouse: warehouse.map((w) => warehouseMap.get(w.id) ?? w),
    deductedItems: nextDeducted,
    changes,
  };
}

export function revertWorkOrderStock(
  warehouse: WarehouseItem[],
  order: WorkOrder
): WarehouseItem[] {
  const deducted = order.deductedItems ?? {};
  const keys = Object.keys(deducted);
  if (keys.length === 0) return warehouse;

  return warehouse.map((w) => {
    const qty = roundQty(clampNonNegative(deducted[w.id] ?? 0));
    if (qty <= 0) return w;
    return {
      ...w,
      stockQty: roundQty(clampNonNegative(w.stockQty) + qty),
    };
  });
}

export interface ReceiptInput {
  itemId: string;
  qty: number;
  purchasePrice: number;
  supplier: string;
  comment: string;
  date?: string;
}

export function applyStockReceipt(
  warehouse: WarehouseItem[],
  receipts: StockReceipt[],
  input: ReceiptInput
): { warehouse: WarehouseItem[]; receipts: StockReceipt[]; receipt: StockReceipt | null } {
  const qty = roundQty(clampNonNegative(input.qty));
  const target = warehouse.find((w) => w.id === input.itemId);
  if (!target || qty <= 0) {
    return { warehouse, receipts, receipt: null };
  }

  const price = roundMoney(clampNonNegative(input.purchasePrice));
  const nextWarehouse = warehouse.map((w) =>
    w.id === input.itemId
      ? {
          ...w,
          stockQty: roundQty(clampNonNegative(w.stockQty) + qty),
          purchasePrice: price > 0 ? price : w.purchasePrice,
        }
      : w
  );

  const receipt: StockReceipt = {
    id: makeId('rcpt'),
    date: input.date ?? new Date().toISOString().slice(0, 16).replace('T', ' '),
    itemId: target.id,
    itemName: target.name,
    qty,
    purchasePrice: price > 0 ? price : target.purchasePrice,
    supplier: input.supplier.trim() || 'Поставщик',
    comment: input.comment.trim(),
  };

  return {
    warehouse: nextWarehouse,
    receipts: [receipt, ...receipts],
    receipt,
  };
}

export interface AdjustmentInput {
  itemId: string;
  newQty: number;
  reason: string;
  date?: string;
}

export function applyStockAdjustment(
  warehouse: WarehouseItem[],
  adjustments: StockAdjustment[],
  input: AdjustmentInput
): { warehouse: WarehouseItem[]; adjustments: StockAdjustment[]; adjustment: StockAdjustment | null } {
  const target = warehouse.find((w) => w.id === input.itemId);
  if (!target) return { warehouse, adjustments, adjustment: null };

  const prevQty = roundQty(clampNonNegative(target.stockQty));
  const newQty = roundQty(clampNonNegative(input.newQty));
  const delta = roundQty(newQty - prevQty);

  const nextWarehouse = warehouse.map((w) =>
    w.id === input.itemId ? { ...w, stockQty: newQty } : w
  );

  const adjustment: StockAdjustment = {
    id: makeId('adj'),
    date: input.date ?? new Date().toISOString().slice(0, 16).replace('T', ' '),
    itemId: target.id,
    itemName: target.name,
    prevQty,
    newQty,
    delta,
    reason: input.reason.trim() || 'Инвентаризация',
  };

  return {
    warehouse: nextWarehouse,
    adjustments: [adjustment, ...adjustments],
    adjustment,
  };
}

export type StockStatus = 'ok' | 'low' | 'critical';

export function getStockStatus(item: WarehouseItem): StockStatus {
  const qty = roundQty(clampNonNegative(item.stockQty));
  const min = roundQty(clampNonNegative(item.minStock));
  if (qty <= 0) return 'critical';
  if (min > 0 && qty < min * 0.5) return 'critical';
  if (min > 0 && qty < min) return 'low';
  return 'ok';
}

export function calcAdjustmentLine(
  item: Pick<WarehouseItem, 'id' | 'name' | 'oem' | 'stockQty' | 'purchasePrice'>,
  factQty: number,
  price: number,
  withVat: boolean,
  vatPct = 20
): StockAdjustmentLine {
  const accountingQty = roundQty(clampNonNegative(item.stockQty));
  const safeFact = roundQty(clampNonNegative(factQty));
  const deviation = roundQty(safeFact - accountingQty);
  const safePrice = roundMoney(clampNonNegative(price));
  const baseTotal = roundMoney(deviation * safePrice);
  const safeVatPct = withVat ? clampNonNegative(vatPct) : 0;
  const vatAmount = withVat ? roundMoney((baseTotal * safeVatPct) / 100) : 0;
  const total = roundMoney(baseTotal + vatAmount);
  return {
    id: makeId('adjl'),
    itemId: item.id,
    name: item.name,
    oem: item.oem,
    accountingQty,
    factQty: safeFact,
    deviation,
    price: safePrice,
    vatPct: safeVatPct,
    vatAmount,
    total,
  };
}

export interface MultiAdjustmentInput {
  warehouseName: string;
  withVat: boolean;
  counterparty: string;
  reason: string;
  createdBy?: string;
  lines: { itemId: string; factQty: number; price: number; vatPct: number }[];
  date?: string;
}

export function applyMultiLineAdjustment(
  warehouse: WarehouseItem[],
  adjustments: StockAdjustment[],
  input: MultiAdjustmentInput
): { warehouse: WarehouseItem[]; adjustments: StockAdjustment[]; adjustment: StockAdjustment | null } {
  if (input.lines.length === 0) return { warehouse, adjustments, adjustment: null };
  const map = new Map(warehouse.map((w) => [w.id, { ...w }]));
  const computedLines: StockAdjustmentLine[] = [];

  for (const row of input.lines) {
    const item = map.get(row.itemId);
    if (!item) continue;
    const line = calcAdjustmentLine(item, row.factQty, row.price, input.withVat, row.vatPct);
    item.stockQty = line.factQty;
    computedLines.push(line);
  }
  if (computedLines.length === 0) return { warehouse, adjustments, adjustment: null };

  const first = computedLines[0]!;
  const totalAmount = roundMoney(computedLines.reduce((s, l) => s + l.total, 0));
  const nextNum = adjustments.length + 1;
  const adjustment: StockAdjustment = {
    id: makeId('adj'),
    number: String(nextNum),
    date: input.date ?? new Date().toISOString().slice(0, 16).replace('T', ' '),
    warehouse: input.warehouseName,
    withVat: input.withVat,
    counterparty: input.counterparty.trim() || 'Инвентаризация',
    createdBy: input.createdBy || 'Администратор',
    itemId: first.itemId,
    itemName:
      computedLines.length === 1
        ? first.name
        : `${first.name} (+ ещё ${computedLines.length - 1})`,
    prevQty: first.accountingQty,
    newQty: first.factQty,
    delta: roundQty(computedLines.reduce((s, l) => s + l.deviation, 0)),
    reason: input.reason.trim() || 'Инвентаризация',
    totalAmount,
    lines: computedLines,
  };

  return {
    warehouse: Array.from(map.values()),
    adjustments: [adjustment, ...adjustments],
    adjustment,
  };
}

export interface TransferInput {
  fromWarehouse: string;
  toWarehouse: string;
  lines: { itemId: string; qty: number }[];
  comment: string;
  date?: string;
}

/**
 * Moves stock from fromWarehouse to toWarehouse.
 * Deducts qty from source item and adds qty to matching item (same OEM & name) in destination warehouse,
 * creating a destination WarehouseItem record if one doesn't exist yet.
 */
export function applyStockTransfer(
  warehouse: WarehouseItem[],
  transfers: StockTransfer[],
  input: TransferInput
): { warehouse: WarehouseItem[]; transfers: StockTransfer[]; transfer: StockTransfer | null } {
  if (!input.fromWarehouse || !input.toWarehouse || input.fromWarehouse === input.toWarehouse) {
    return { warehouse, transfers, transfer: null };
  }
  const nextWarehouse = warehouse.map((w) => ({ ...w }));
  const transferLines: StockTransferLine[] = [];

  for (const row of input.lines) {
    const src = nextWarehouse.find((w) => w.id === row.itemId && !w.deleted);
    if (!src) continue;
    const reqQty = roundQty(clampNonNegative(row.qty));
    const moved = roundQty(Math.min(reqQty, clampNonNegative(src.stockQty)));
    if (moved <= 0) continue;
    src.stockQty = roundQty(src.stockQty - moved);

    let dest = nextWarehouse.find(
      (w) =>
        !w.deleted &&
        w.warehouse === input.toWarehouse &&
        ((src.oem && w.oem === src.oem) || w.name === src.name)
    );
    if (dest) {
      dest.stockQty = roundQty(dest.stockQty + moved);
    } else {
      dest = {
        ...src,
        id: makeId('wh'),
        warehouse: input.toWarehouse,
        stockQty: moved,
      };
      nextWarehouse.push(dest);
    }

    transferLines.push({
      id: makeId('trl'),
      itemId: src.id,
      destItemId: dest.id,
      name: src.name,
      oem: src.oem,
      unit: src.unit,
      qty: moved,
    });
  }

  if (transferLines.length === 0) return { warehouse, transfers, transfer: null };

  const transfer: StockTransfer = {
    id: makeId('tr'),
    number: String(transfers.length + 1),
    date: input.date ?? new Date().toISOString().slice(0, 16).replace('T', ' '),
    fromWarehouse: input.fromWarehouse,
    toWarehouse: input.toWarehouse,
    lines: transferLines,
    comment: input.comment.trim(),
  };

  return {
    warehouse: nextWarehouse,
    transfers: [transfer, ...transfers],
    transfer,
  };
}


/* ============================================================================
 * Splus FIFO Stock Lots Engine + Negative Stock Guard + УПД XML Import
 * ========================================================================== */

/**
 * Построить начальные FIFO-партии на основе истории поступлений и текущих остатков склада.
 */
export function buildInitialStockLots(
  warehouse: WarehouseItem[],
  receipts: StockReceipt[]
): StockLot[] {
  const lots: StockLot[] = [];
  const receiptsByItem = new Map<string, StockReceipt[]>();

  for (const r of receipts) {
    if (!receiptsByItem.has(r.itemId)) receiptsByItem.set(r.itemId, []);
    receiptsByItem.get(r.itemId)!.push(r);
  }

  for (const item of warehouse) {
    const itemReceipts = (receiptsByItem.get(item.id) ?? [])
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date));

    let remainingToCover = roundQty(clampNonNegative(item.stockQty));
    // Allocate current stock backwards from newest receipts, or create opening lot
    const allocated: StockLot[] = [];
    for (let i = itemReceipts.length - 1; i >= 0; i--) {
      const r = itemReceipts[i];
      const lotQty = roundQty(clampNonNegative(r.qty));
      const rem = roundQty(Math.min(lotQty, remainingToCover));
      remainingToCover = roundQty(Math.max(0, remainingToCover - rem));
      allocated.unshift({
        id: `lot-${r.id}`,
        itemId: item.id,
        receiptId: r.id,
        receiptNumber: r.number || r.invoiceNumber || r.id,
        date: r.date,
        warehouse: r.warehouse || item.warehouse || 'Основной склад',
        initialQty: lotQty,
        remainingQty: rem,
        purchasePrice: roundMoney(clampNonNegative(r.purchasePrice)),
        supplier: r.supplier || 'Поставщик',
        withVat: r.withVat,
      });
    }

    if (remainingToCover > 0) {
      allocated.unshift({
        id: `lot-open-${item.id}`,
        itemId: item.id,
        receiptNumber: 'Начальный остаток',
        date: '2026-12-01',
        warehouse: item.warehouse || 'Основной склад',
        initialQty: remainingToCover,
        remainingQty: remainingToCover,
        purchasePrice: roundMoney(clampNonNegative(item.purchasePrice)),
        supplier: 'Ввод остатков',
      });
    }

    lots.push(...allocated);
  }

  return lots;
}

/**
 * Добавить новую FIFO-партию при поступлении или оприходовании заказа поставщику.
 */
export function addReceiptLot(lots: StockLot[], receipt: StockReceipt, defaultWarehouse = 'Основной склад'): StockLot[] {
  const newLot: StockLot = {
    id: makeId('lot'),
    itemId: receipt.itemId,
    receiptId: receipt.id,
    receiptNumber: receipt.number || receipt.invoiceNumber || receipt.id,
    date: receipt.date,
    warehouse: receipt.warehouse || defaultWarehouse,
    initialQty: roundQty(clampNonNegative(receipt.qty)),
    remainingQty: roundQty(clampNonNegative(receipt.qty)),
    purchasePrice: roundMoney(clampNonNegative(receipt.purchasePrice)),
    supplier: receipt.supplier || 'Поставщик',
    withVat: receipt.withVat,
  };
  return [...lots, newLot];
}

export interface FifoConsumeResult {
  lots: StockLot[];
  consumedCost: number;
  avgUnitCost: number;
  shortageQty: number;
}

/**
 * Списать количество товара по методу FIFO (сначала самые ранние партии).
 * Если остатка в партиях не хватает (например, разрешены минусовые остатки),
 * дефицит оценивается по fallbackUnitCost.
 */
export function consumeFifoLots(
  lots: StockLot[],
  itemId: string,
  qty: number,
  fallbackUnitCost: number,
  warehouseName?: string
): FifoConsumeResult {
  let need = roundQty(clampNonNegative(qty));
  if (need <= 0) {
    return { lots, consumedCost: 0, avgUnitCost: roundMoney(fallbackUnitCost), shortageQty: 0 };
  }

  // Sort candidate lot indices by date ascending (FIFO)
  const nextLots = lots.map((l) => ({ ...l }));
  const candidates = nextLots
    .filter(
      (l) =>
        l.itemId === itemId &&
        l.remainingQty > 0 &&
        (!warehouseName || l.warehouse === warehouseName)
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  // If warehouse-specific lots don't cover all, also allow fallback to other warehouses for same item
  const fallbackCandidates = warehouseName
    ? nextLots
        .filter((l) => l.itemId === itemId && l.remainingQty > 0 && l.warehouse !== warehouseName)
        .sort((a, b) => a.date.localeCompare(b.date))
    : [];

  let consumedCost = 0;
  for (const lot of [...candidates, ...fallbackCandidates]) {
    if (need <= 0) break;
    const take = roundQty(Math.min(lot.remainingQty, need));
    if (take <= 0) continue;
    lot.remainingQty = roundQty(lot.remainingQty - take);
    consumedCost = roundMoney(consumedCost + take * lot.purchasePrice);
    need = roundQty(need - take);
  }

  const shortageQty = need;
  if (shortageQty > 0) {
    consumedCost = roundMoney(consumedCost + shortageQty * clampNonNegative(fallbackUnitCost));
  }

  const avgUnitCost = qty > 0 ? roundMoney(consumedCost / qty) : roundMoney(fallbackUnitCost);
  return { lots: nextLots, consumedCost, avgUnitCost, shortageQty };
}

/**
 * Вернуть списанное количество обратно в FIFO-партии (при возврате/отмене/уменьшении qty).
 */
export function restoreFifoLots(
  lots: StockLot[],
  itemId: string,
  qty: number,
  unitCost: number,
  warehouseName = 'Основной склад',
  dateIso = new Date().toISOString().slice(0, 10)
): StockLot[] {
  let toRestore = roundQty(clampNonNegative(qty));
  if (toRestore <= 0) return lots;

  const nextLots = lots.map((l) => ({ ...l }));
  // Restore into newest depleted lots first (LIFO reversal of FIFO)
  const depleted = nextLots
    .filter((l) => l.itemId === itemId && l.remainingQty < l.initialQty)
    .sort((a, b) => b.date.localeCompare(a.date));

  for (const lot of depleted) {
    if (toRestore <= 0) break;
    const room = roundQty(lot.initialQty - lot.remainingQty);
    const put = roundQty(Math.min(room, toRestore));
    lot.remainingQty = roundQty(lot.remainingQty + put);
    toRestore = roundQty(toRestore - put);
  }

  if (toRestore > 0) {
    nextLots.push({
      id: makeId('lot-ret'),
      itemId,
      receiptNumber: 'Возврат на склад',
      date: dateIso,
      warehouse: warehouseName,
      initialQty: toRestore,
      remainingQty: toRestore,
      purchasePrice: roundMoney(clampNonNegative(unitCost)),
      supplier: 'Возврат',
    });
  }
  return nextLots;
}

/**
 * Проверить правило «Разрешить отрицательные остатки» перед списанием.
 */
export function checkNegativeStock(
  warehouse: WarehouseItem[],
  demands: Record<string, number>,
  allowNegativeStock: boolean
): { ok: boolean; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const map = new Map(warehouse.map((w) => [w.id, w]));

  for (const [itemId, needDelta] of Object.entries(demands)) {
    if (needDelta <= 0) continue;
    const item = map.get(itemId);
    if (!item) continue;
    const after = roundQty(item.stockQty - needDelta);
    if (after < 0) {
      const msg = `Позиция «${item.name}» (${item.oem || 'без OEM'}): на складе ${item.stockQty} ${item.unit}, требуется списать ${needDelta} ${item.unit} (остаток станет ${after}).`;
      if (allowNegativeStock) {
        warnings.push(msg);
      } else {
        errors.push(`Недостаточно на складе (минусовые остатки запрещены). ${msg}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export interface UpdParsedLine {
  name: string;
  oem: string;
  qty: number;
  price: number;
  vatPct: number;
  total: number;
  unit: string;
}

export interface UpdParsedDocument {
  invoiceNumber: string;
  invoiceDate: string; // YYYY-MM-DD
  supplierName: string;
  supplierInn: string;
  withVat: boolean;
  lines: UpdParsedLine[];
}

export const DEMO_UPD_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Файл ИдФайл="ON_NSCHFDOPPR_DEMO_20261228" ВерсФорм="5.01">
  <Документ КНД="1115131" Функция="СЧФДОП">
    <СвСчФакт НомерСчФ="УПД-004812" ДатаСчФ="28.12.2026">
      <СвПрод>
        <ИдСв>
          <СвЮЛУч НаимОрг="ООО «ГАЗ-Детали Северо-Запад» (демо)" ИННЮЛ="7810000123" КПП="781001001" />
        </ИдСв>
      </СвПрод>
    </СвСчФакт>
    <ТаблСчФакт>
      <СведТов НомСтр="1" НаимТов="Масло моторное 10W-40 п/синт (канистра 4л)" ОКЕИ_Тов="796" КолТов="10" ЦенаТов="1580.00" СтТовБезНДС="15800.00" НалСт="20%" СтТовУчНал="18960.00">
        <ДопСведТов НаимЕдИзм="шт" КодТов="GAZ-10W40-4L" />
      </СведТов>
      <СведТов НомСтр="2" НаимТов="Фильтр масляный Cummins ISF 2.8" ОКЕИ_Тов="796" КолТов="8" ЦенаТов="510.00" СтТовБезНДС="4080.00" НалСт="20%" СтТовУчНал="4896.00">
        <ДопСведТов НаимЕдИзм="шт" КодТов="LF17356" />
      </СведТов>
      <СведТов НомСтр="3" НаимТов="Колодки тормозные передние ГАЗель NEXT (к-т)" ОКЕИ_Тов="839" КолТов="4" ЦенаТов="1850.00" СтТовБезНДС="7400.00" НалСт="20%" СтТовУчНал="8880.00">
        <ДопСведТов НаимЕдИзм="компл" КодТов="A21R23-3501090" />
      </СведТов>
    </ТаблСчФакт>
  </Документ>
</Файл>`;

function normalizeRuDateToIso(raw: string): string {
  const m = raw.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw.trim())) return raw.trim();
  return new Date().toISOString().slice(0, 10);
}

function parseVatPct(raw: string): number {
  const m = raw.match(/(\d+)/);
  return m ? Number(m[1]) : 0;
}

/**
 * Парсер российского УПД XML (формат ФНС 5.01 / 5.03):
 * в браузере использует DOMParser, в Node/Vitest — безопасный парсер атрибутов тегов.
 */
export function parseUpdXml(xmlText: string): UpdParsedDocument {
  const text = (xmlText || '').trim();
  if (!text || !text.includes('<')) {
    throw new Error('Файл не является корректным XML-документом УПД.');
  }

  // Browser DOMParser path
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(text, 'application/xml');
    const parseErr = doc.querySelector('parsererror');
    if (parseErr) {
      throw new Error('Ошибка разбора XML УПД: проверьте формат файла.');
    }

    const sf = doc.getElementsByTagName('СвСчФакт')[0];
    const invoiceNumber = sf?.getAttribute('НомерСчФ') || sf?.getAttribute('НомерДок') || 'УПД-б/н';
    const invoiceDate = normalizeRuDateToIso(sf?.getAttribute('ДатаСчФ') || sf?.getAttribute('ДатаДок') || '');

    const prod = doc.getElementsByTagName('СвПрод')[0];
    const sellerNode =
      prod?.getElementsByTagName('СвЮЛУч')[0] ||
      prod?.getElementsByTagName('СвИП')[0] ||
      doc.getElementsByTagName('СвЮЛУч')[0];
    const supplierName =
      sellerNode?.getAttribute('НаимОрг') ||
      sellerNode?.getAttribute('ФИО') ||
      'Поставщик из УПД';
    const supplierInn = sellerNode?.getAttribute('ИННЮЛ') || sellerNode?.getAttribute('ИННФЛ') || '';

    const nodes = Array.from(doc.getElementsByTagName('СведТов'));
    const lines: UpdParsedLine[] = [];
    let anyVat = false;

    for (const node of nodes) {
      const name = node.getAttribute('НаимТов') || 'Позиция без названия';
      const qty = roundQty(clampNonNegative(Number(node.getAttribute('КолТов') || '0')));
      const price = roundMoney(clampNonNegative(Number(node.getAttribute('ЦенаТов') || '0')));
      const vatPct = parseVatPct(node.getAttribute('НалСт') || '0');
      if (vatPct > 0) anyVat = true;
      const totalAttr = Number(node.getAttribute('СтТовУчНал') || node.getAttribute('СтТовБезНДС') || '0');
      const total = totalAttr > 0 ? roundMoney(totalAttr) : roundMoney(qty * price);
      const dop = node.getElementsByTagName('ДопСведТов')[0];
      const oem = dop?.getAttribute('КодТов') || node.getAttribute('КодТов') || '';
      const unit = dop?.getAttribute('НаимЕдИзм') || 'шт';
      if (qty > 0) {
        lines.push({ name, oem, qty, price, vatPct, total, unit });
      }
    }

    if (lines.length === 0) {
      throw new Error('В файле УПД не найдены товарные строки (<СведТов>).');
    }

    return { invoiceNumber, invoiceDate, supplierName, supplierInn, withVat: anyVat, lines };
  }

  // Pure-JS fallback for Node/Vitest without DOMParser
  const getAttr = (tagStr: string, attr: string): string => {
    const re = new RegExp(attr + '="([^"]*)"');
    const m = tagStr.match(re);
    return m ? m[1] : '';
  };

  const sfMatch = text.match(/<СвСчФакт[^>]*>/);
  const invoiceNumber = sfMatch ? getAttr(sfMatch[0], 'НомерСчФ') || 'УПД-б/н' : 'УПД-б/н';
  const invoiceDate = sfMatch ? normalizeRuDateToIso(getAttr(sfMatch[0], 'ДатаСчФ')) : new Date().toISOString().slice(0, 10);

  const prodBlock = text.match(/<СвПрод[\s\S]*?<\/СвПрод>/)?.[0] ?? text;
  const sellerTag = prodBlock.match(/<СвЮЛУч[^>]*>/)?.[0] ?? '';
  const supplierName = getAttr(sellerTag, 'НаимОрг') || 'Поставщик из УПД';
  const supplierInn = getAttr(sellerTag, 'ИННЮЛ') || '';

  const lines: UpdParsedLine[] = [];
  let anyVat = false;
  const itemRe = /<СведТов([^>]*)>([\s\S]*?)<\/СведТов>|<СведТов([^>]*)\/>/g;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(text)) !== null) {
    const attrs = m[1] || m[3] || '';
    const inner = m[2] || '';
    const name = getAttr(attrs, 'НаимТов') || 'Позиция без названия';
    const qty = roundQty(clampNonNegative(Number(getAttr(attrs, 'КолТов') || '0')));
    const price = roundMoney(clampNonNegative(Number(getAttr(attrs, 'ЦенаТов') || '0')));
    const vatPct = parseVatPct(getAttr(attrs, 'НалСт') || '0');
    if (vatPct > 0) anyVat = true;
    const totalAttr = Number(getAttr(attrs, 'СтТовУчНал') || getAttr(attrs, 'СтТовБезНДС') || '0');
    const total = totalAttr > 0 ? roundMoney(totalAttr) : roundMoney(qty * price);
    const dopTag = inner.match(/<ДопСведТов[^>]*>/)?.[0] ?? '';
    const oem = getAttr(dopTag, 'КодТов') || getAttr(attrs, 'КодТов') || '';
    const unit = getAttr(dopTag, 'НаимЕдИзм') || 'шт';
    if (qty > 0) {
      lines.push({ name, oem, qty, price, vatPct, total, unit });
    }
  }

  if (lines.length === 0) {
    throw new Error('В файле УПД не найдены товарные строки (<СведТов>).');
  }

  return { invoiceNumber, invoiceDate, supplierName, supplierInn, withVat: anyVat, lines };
}


/** delta > 0 means quantity was written off; delta < 0 means it was returned. */
export function applyFifoForStockChanges(
  lots: StockLot[],
  changes: { itemId: string; delta: number }[],
  fifoCogs: Record<string, number>,
  prevDeducted: Record<string, number>,
  warehouse: WarehouseItem[],
  warehouseOf?: (itemId: string) => string | undefined
): { lots: StockLot[]; fifoCogs: Record<string, number> } {
  let nextLots = lots;
  const nextCogs = { ...fifoCogs };
  const whMap = new Map(warehouse.map((w) => [w.id, w]));
  for (const ch of changes) {
    const whItem = whMap.get(ch.itemId);
    const lineWh = warehouseOf?.(ch.itemId) ?? whItem?.warehouse;
    if (ch.delta > 0) {
      const resFifo = consumeFifoLots(nextLots, ch.itemId, ch.delta, whItem?.purchasePrice ?? 0, lineWh);
      nextLots = resFifo.lots;
      nextCogs[ch.itemId] = roundMoney((nextCogs[ch.itemId] ?? 0) + resFifo.consumedCost);
    } else if (ch.delta < 0) {
      const restored = Math.abs(ch.delta);
      nextLots = restoreFifoLots(nextLots, ch.itemId, restored, whItem?.purchasePrice ?? 0, lineWh);
      const prevQty = roundQty(clampNonNegative(prevDeducted[ch.itemId] ?? 0));
      const prevCost = nextCogs[ch.itemId] ?? 0;
      if (prevQty <= 0 || restored >= prevQty) nextCogs[ch.itemId] = 0;
      else nextCogs[ch.itemId] = roundMoney(prevCost * ((prevQty - restored) / prevQty));
    }
  }
  return { lots: nextLots, fifoCogs: nextCogs };
}


/**
 * Переносит FIFO-партии вместе с перемещением: на товар-получатель уходят
 * те же даты и закупочные цены, количество не задваивается и не теряется.
 */
export function applyTransferLots(
  lots: StockLot[],
  transfer: StockTransfer,
  warehouse: WarehouseItem[]
): { lots: StockLot[]; transfer: StockTransfer } {
  let nextLots = lots.map((l) => ({ ...l }));
  const lines = transfer.lines.map((line) => {
    const destItemId = line.destItemId;
    if (!destItemId) return line;
    let need = roundQty(clampNonNegative(line.qty));
    const slices: TransferLotSlice[] = [];
    const candidates = nextLots
      .filter((l) => l.itemId === line.itemId && l.remainingQty > 0 && l.warehouse === transfer.fromWarehouse)
      .sort((a, b) => a.date.localeCompare(b.date));
    const fallback = nextLots
      .filter((l) => l.itemId === line.itemId && l.remainingQty > 0 && l.warehouse !== transfer.fromWarehouse)
      .sort((a, b) => a.date.localeCompare(b.date));
    for (const lot of [...candidates, ...fallback]) {
      if (need <= 0) break;
      const take = roundQty(Math.min(lot.remainingQty, need));
      if (take <= 0) continue;
      lot.remainingQty = roundQty(lot.remainingQty - take);
      const destLotId = makeId('lot-tr');
      nextLots.push({
        id: destLotId,
        itemId: destItemId,
        receiptId: lot.receiptId,
        receiptNumber: lot.receiptNumber,
        date: lot.date,
        warehouse: transfer.toWarehouse,
        initialQty: take,
        remainingQty: take,
        purchasePrice: lot.purchasePrice,
        supplier: lot.supplier,
        withVat: lot.withVat,
      });
      slices.push({
        sourceLotId: lot.id,
        destLotId,
        qty: take,
        date: lot.date,
        purchasePrice: lot.purchasePrice,
        supplier: lot.supplier,
        receiptNumber: lot.receiptNumber,
        receiptId: lot.receiptId,
        withVat: lot.withVat,
      });
      need = roundQty(need - take);
    }
    if (need > 0) {
      const src = warehouse.find((w) => w.id === line.itemId);
      const destLotId = makeId('lot-tr');
      const price = roundMoney(clampNonNegative(src?.purchasePrice ?? 0));
      nextLots.push({
        id: destLotId,
        itemId: destItemId,
        receiptNumber: 'Перемещение №' + transfer.number,
        date: transfer.date.slice(0, 10),
        warehouse: transfer.toWarehouse,
        initialQty: need,
        remainingQty: need,
        purchasePrice: price,
        supplier: 'Перемещение',
      });
      slices.push({
        destLotId,
        qty: need,
        date: transfer.date.slice(0, 10),
        purchasePrice: price,
        supplier: 'Перемещение',
        receiptNumber: 'Перемещение №' + transfer.number,
      });
    }
    return { ...line, lotMoves: slices };
  });
  return { lots: nextLots, transfer: { ...transfer, lines } };
}

/** Отмена перемещения: возвращает партии источнику и убирает партии получателя. */
export function revertTransferLots(lots: StockLot[], transfer: StockTransfer): StockLot[] {
  let nextLots = lots.map((l) => ({ ...l }));
  for (const line of transfer.lines) {
    for (const slice of line.lotMoves ?? []) {
      const dest = nextLots.find((l) => l.id === slice.destLotId);
      const stillThere = dest ? roundQty(Math.min(dest.remainingQty, slice.qty)) : 0;
      if (dest) {
        dest.remainingQty = roundQty(dest.remainingQty - stillThere);
        dest.initialQty = roundQty(Math.max(0, dest.initialQty - slice.qty));
      }
      if (slice.sourceLotId) {
        const src = nextLots.find((l) => l.id === slice.sourceLotId);
        if (src) {
          src.remainingQty = roundQty(src.remainingQty + slice.qty);
        } else {
          nextLots.push({
            id: slice.sourceLotId,
            itemId: line.itemId,
            receiptId: slice.receiptId,
            receiptNumber: slice.receiptNumber,
            date: slice.date,
            warehouse: transfer.fromWarehouse,
            initialQty: slice.qty,
            remainingQty: slice.qty,
            purchasePrice: slice.purchasePrice,
            supplier: slice.supplier,
            withVat: slice.withVat,
          });
        }
      } else if (slice.qty > 0) {
        nextLots.push({
          id: makeId('lot-tr-back'),
          itemId: line.itemId,
          receiptNumber: slice.receiptNumber,
          date: slice.date,
          warehouse: transfer.fromWarehouse,
          initialQty: slice.qty,
          remainingQty: slice.qty,
          purchasePrice: slice.purchasePrice,
          supplier: slice.supplier,
        });
      }
    }
  }
  return nextLots.filter((l) => l.initialQty > 0 || l.remainingQty > 0);
}

export function revertStockTransfer(
  warehouse: WarehouseItem[],
  transfer: StockTransfer
): WarehouseItem[] {
  const next = warehouse.map((w) => ({ ...w }));
  for (const line of transfer.lines) {
    const src = next.find((w) => w.id === line.itemId);
    if (src) src.stockQty = roundQty(src.stockQty + line.qty);
    if (line.destItemId) {
      const dest = next.find((w) => w.id === line.destItemId);
      if (dest) dest.stockQty = roundQty(dest.stockQty - line.qty);
    }
  }
  return next;
}
