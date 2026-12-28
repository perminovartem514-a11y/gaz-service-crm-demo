import { describe, expect, it } from 'vitest';
import {
  ClientRecord,
  CrmSettings,
  ServiceItem,
  StaffMember,
  StockLot,
  SupplierOrder,
  WarehouseItem,
  WorkOrder,
  buildDefaultSettings,
} from '../../types';
import {
  DEMO_UPD_XML,
  addReceiptLot,
  checkNegativeStock,
  consumeFifoLots,
  parseUpdXml,
  restoreFifoLots,
} from '../inventory';
import {
  calcAutoRecommendations,
  calcMarkupPrice,
  canAccessSection,
  getDiscountCardRates,
  resolveContractorPriceType,
  resolveItemPriceByType,
  resolveServicePrice,
  validateDocumentRequiredFields,
} from '../settings';
import {
  calcCompanySalarySummary,
  calcOrderSalaryBreakdown,
  copySalarySettings,
  resolveExecutorServicePay,
} from '../salary';
import { calcGrossProfitReport, calcReconciliation, calcRequiredOrders } from '../reports';
import { parseAndValidateBackupJson } from '../storage';
import { buildDemoState } from '../../demoData';

describe('Splus Deep Engine (FIFO, Salary, Settings, Markup, Gross Profit, Required-to-Order, UPD XML)', () => {
  it('FIFO lots: consumes oldest lots first, computes exact COGS, restores on return, and enforces negative stock rule', () => {
    let lots: StockLot[] = [
      {
        id: 'lot-1',
        itemId: 'wh-1',
        receiptNumber: 'П-1',
        date: '2026-11-01',
        warehouse: 'Основной склад',
        initialQty: 5,
        remainingQty: 5,
        purchasePrice: 1000,
        supplier: 'Поставщик А',
      },
      {
        id: 'lot-2',
        itemId: 'wh-1',
        receiptNumber: 'П-2',
        date: '2026-12-01',
        warehouse: 'Основной склад',
        initialQty: 10,
        remainingQty: 10,
        purchasePrice: 1500,
        supplier: 'Поставщик Б',
      },
    ];

    // Consume 7 units: 5 @ 1000 + 2 @ 1500 = 8000
    const c1 = consumeFifoLots(lots, 'wh-1', 7, 1500, 'Основной склад');
    expect(c1.consumedCost).toBe(8000);
    expect(c1.shortageQty).toBe(0);
    expect(c1.lots.find((l) => l.id === 'lot-1')?.remainingQty).toBe(0);
    expect(c1.lots.find((l) => l.id === 'lot-2')?.remainingQty).toBe(8);

    // Restore 3 units: goes back into newest depleted lot first (2 into lot-2 -> 10, 1 into lot-1 -> 1)
    const restored = restoreFifoLots(c1.lots, 'wh-1', 3, 1500, 'Основной склад');
    expect(restored.find((l) => l.id === 'lot-2')?.remainingQty).toBe(10);
    expect(restored.find((l) => l.id === 'lot-1')?.remainingQty).toBe(1);

    // Add receipt lot
    const withNew = addReceiptLot(restored, {
      id: 'rc-99',
      date: '2026-12-28',
      itemId: 'wh-1',
      itemName: 'Фильтр',
      qty: 4,
      purchasePrice: 1600,
      supplier: 'Поставщик В',
      comment: '',
    });
    expect(withNew).toHaveLength(3);

    // Negative stock guard
    const wh: WarehouseItem[] = [
      {
        id: 'wh-1',
        name: 'Фильтр',
        oem: 'LF1',
        category: 'Фильтры',
        manufacturer: 'ГАЗ',
        warehouse: 'Основной склад',
        unit: 'шт',
        type: 'product',
        barcode: '',
        taxSystem: 'УСН',
        minStock: 2,
        stockQty: 3,
        purchasePrice: 1000,
        salePrice: 1500,
        quickAccess: false,
        marked: false,
      },
    ];
    const blocked = checkNegativeStock(wh, { 'wh-1': 5 }, false);
    expect(blocked.ok).toBe(false);
    expect(blocked.errors[0]).toContain('минусовые остатки запрещены');

    const allowed = checkNegativeStock(wh, { 'wh-1': 5 }, true);
    expect(allowed.ok).toBe(true);
    expect(allowed.warnings).toHaveLength(1);
  });

  it('Required-to-Order exact Splus formula: Заявки + max(0, Мин. остаток - На складе) - Заказано', () => {
    const wh: WarehouseItem[] = [
      {
        id: 'wh-a',
        name: 'Масло 10W-40',
        oem: 'OIL-1040',
        category: 'Масла',
        manufacturer: 'ГАЗ',
        warehouse: 'Основной склад',
        unit: 'л',
        type: 'product',
        barcode: '',
        taxSystem: 'УСН',
        minStock: 6,
        stockQty: 4,
        purchasePrice: 500,
        salePrice: 800,
        quickAccess: false,
        marked: false,
      },
    ];
    const openWo: WorkOrder = {
      id: 'wo-1',
      number: '101',
      status: 'preliminary',
      startDateTime: '2026-12-28T10:00',
      endDateTime: '2026-12-28T12:00',
      complexity: 'Основной класс',
      postId: 1,
      clientName: 'Тест',
      clientPhone: '+7000',
      vehicleModel: 'ГАЗель',
      vehiclePlate: 'А111АА78',
      vehicleVin: '',
      mileage: 50000,
      serviceDiscountPct: 0,
      productDiscountPct: 0,
      paidAmount: 0,
      services: [],
      products: [
        {
          id: 'pl-1',
          itemId: 'wh-a',
          name: 'Масло 10W-40',
          oem: 'OIL-1040',
          warehouse: 'Основной склад',
          unit: 'л',
          qty: 5,
          price: 800,
          purchasePrice: 500,
          discountPct: 0,
          source: 'manual',
        },
      ],
      recommendations: [],
      tasks: [],
      comment: '',
      deductedItems: {},
    };
    const supOrders: SupplierOrder[] = [
      {
        id: 'so-1',
        date: '2026-12-28',
        itemId: 'wh-a',
        itemName: 'Масло 10W-40',
        oem: 'OIL-1040',
        unit: 'л',
        qty: 4,
        purchasePrice: 500,
        supplier: 'Опт',
        status: 'ordered',
      },
    ];

    // Заявки = 5, max(0, 6 - 4) = 2, Заказано = 4 => Требуется = 5 + 2 - 4 = 3
    const rows = calcRequiredOrders(wh, [openWo], false, supOrders);
    expect(rows).toHaveLength(1);
    expect(rows[0].demandQty).toBe(5);
    expect(rows[0].minStock).toBe(6);
    expect(rows[0].stockQty).toBe(4);
    expect(rows[0].orderedQty).toBe(4);
    expect(rows[0].toOrderQty).toBe(3);
  });

  it('Salary Engine: override priority chain, consumables & discount toggles, 10 extra percents, and copySalarySettings', () => {
    const settings: CrmSettings = {
      ...buildDefaultSettings(),
      applyDiscountToOutputPay: true,
      deductConsumablesFromExecutorPay: true,
      applyDiscountToResponsiblePay: true,
    };

    const svc: ServiceItem = {
      id: 'svc-1',
      name: 'Замена сцепления',
      category: 'Трансмиссия',
      taxSystem: 'УСН',
      quickAccess: false,
      price: 10000,
      normHours: 4,
      salaryType: 'percent',
      salaryValue: 40,
      description: '',
      consumables: [],
      linkedProducts: [],
      linkedServiceIds: [],
      salaryOverridesByStaff: {
        'st-1': { type: 'percent', value: 50 }, // Priority 1
      },
    };

    const st1: StaffMember = {
      id: 'st-1',
      name: 'Мастер 1',
      role: 'Механик',
      phone: '',
      defaultSalaryPercent: 30,
      servicePercentOverrides: { 'svc-1': 35 },
    };
    const st2: StaffMember = {
      id: 'st-2',
      name: 'Мастер 2',
      role: 'Механик',
      phone: '',
      defaultSalaryPercent: 30,
      serviceFixedOverrides: { 'svc-1': 2800 }, // Priority 2
    };
    const st3: StaffMember = {
      id: 'st-3',
      name: 'Приёмщик',
      role: 'Приёмщик',
      phone: '',
      defaultSalaryPercent: 0,
      baseSalary: 40000,
      baseSalaryPayoutDay: 10,
      extraPercents: {
        responsibleRevenuePct: 5,
        responsibleGrossProfitPct: 10,
        totalRevenuePct: 2,
      },
    };

    // Priority 1: st-1 gets 50% on (10000 * 0.9 [10% discount] - 500 [consumables]) = 8500 * 50% = 4250
    const r1 = resolveExecutorServicePay(
      {
        id: 'l1',
        serviceId: 'svc-1',
        name: svc.name,
        executorId: 'st-1',
        executorName: st1.name,
        qty: 1,
        price: 10000,
        discountPct: 0,
        salaryType: 'percent',
        salaryValue: 40,
      },
      svc,
      st1,
      settings,
      10,
      500
    );
    expect(r1.ruleSource).toBe('service_staff_override');
    expect(r1.payAmount).toBe(4250);

    // Priority 2: st-2 fixed 2800 - 500 consumables = 2300
    const r2 = resolveExecutorServicePay(
      {
        id: 'l2',
        serviceId: 'svc-1',
        name: svc.name,
        executorId: 'st-2',
        executorName: st2.name,
        qty: 1,
        price: 10000,
        discountPct: 0,
        salaryType: 'percent',
        salaryValue: 40,
      },
      svc,
      st2,
      settings,
      10,
      500
    );
    expect(r2.ruleSource).toBe('staff_service_override');
    expect(r2.payAmount).toBe(2300);

    // copySalarySettings
    const copied = copySalarySettings(st3, st2);
    expect(copied.baseSalary).toBe(40000);
    expect(copied.extraPercents?.responsibleRevenuePct).toBe(5);

    // Gross Profit exact Splus formula:
    // Order: service 10000 (10% disc => 9000), product 4000 (FIFO 2000), consumable 1000 (cost 500)
    // Grand total = 9000 + 5000 = 14000
    // Executors pay (st-1): 4250
    // Responsible pay (st-3): 5% of 14000 (700) + 10% of preliminary gross profit (14000 - 2000 - 500 - 4250 = 7250 => 725) = 1425
    // Gross Profit = 14000 - 2000 - 500 - 4250 - 1425 = 5825
    const wo: WorkOrder = {
      id: 'wo-gp',
      number: '500',
      status: 'completed_paid',
      startDateTime: '2026-12-28T10:00',
      endDateTime: '2026-12-28T14:00',
      complexity: 'Основной класс',
      postId: 1,
      responsibleIds: ['st-3'],
      clientName: 'Клиент',
      clientPhone: '+7000',
      vehicleModel: 'ГАЗ',
      vehiclePlate: 'В222ВВ78',
      vehicleVin: '',
      mileage: 10000,
      serviceDiscountPct: 10,
      productDiscountPct: 0,
      paidAmount: 0,
      services: [
        {
          id: 'l1',
          serviceId: 'svc-1',
          name: svc.name,
          executorId: 'st-1',
          executorName: st1.name,
          qty: 1,
          price: 10000,
          discountPct: 0,
          salaryType: 'percent',
          salaryValue: 40,
        },
      ],
      products: [
        {
          id: 'p1',
          itemId: 'i1',
          name: 'Диск сцепления',
          oem: 'CL-1',
          warehouse: 'Основной склад',
          unit: 'шт',
          qty: 1,
          price: 4000,
          purchasePrice: 2000,
          fifoCostTotal: 2000,
          discountPct: 0,
          source: 'manual',
        },
        {
          id: 'p2',
          itemId: 'i2',
          name: 'Очиститель',
          oem: 'CLN-1',
          warehouse: 'Склад расходников',
          unit: 'шт',
          qty: 1,
          price: 1000,
          purchasePrice: 500,
          fifoCostTotal: 500,
          discountPct: 0,
          source: 'consumable',
        },
      ],
      recommendations: [],
      tasks: [],
      comment: '',
      deductedItems: {},
    };

    const br = calcOrderSalaryBreakdown(wo, [svc], [st1, st2, st3], settings, 2000, 500);
    expect(br.executorsPayTotal).toBe(4250);
    expect(br.responsiblesPayTotal).toBe(1425);

    const gp = calcGrossProfitReport([wo], [], [], [svc], [st1, st2, st3], settings);
    expect(gp.totalRevenue).toBe(14000);
    expect(gp.totalGoodsCostFifo).toBe(2000);
    expect(gp.totalConsumablesCost).toBe(500);
    expect(gp.totalExecutorsPay).toBe(4250);
    expect(gp.totalResponsiblesPay).toBe(1425);
    expect(gp.totalGrossProfit).toBe(5825);

    // Company summary includes totalRevenuePct (2% of 14000 = 280) + baseSalary (40000) + responsiblePay (1425)
    const summary = calcCompanySalarySummary([wo], [], [svc], [st1, st2, st3], [], settings);
    const st3Row = summary.find((r) => r.staffId === 'st-3')!;
    expect(st3Row.extraCompanyPay).toBe(280);
    expect(st3Row.totalPay).toBe(40000 + 1425 + 280);
  });

  it('Settings Engine: markup ranges, price types, contractor contract price type, service car-class/norm-hour price, required-fields matrix, discount cards, auto-recs, role permissions', () => {
    const settings = buildDefaultSettings();

    // Markup ranges (Проценка): 400 -> +80% = 720; 1000 -> +50% = 1500; 5000 -> +35% = 6750
    expect(calcMarkupPrice(400, settings.markupRules)).toBe(720);
    expect(calcMarkupPrice(1000, settings.markupRules)).toBe(1500);
    expect(calcMarkupPrice(5000, settings.markupRules)).toBe(6750);

    // Contractor contract price type -> resolveItemPriceByType
    const corpClient: ClientRecord = {
      id: 'c1',
      name: 'ООО «Автопарк»',
      phone: '+7900',
      vehicles: [],
      contracts: [
        {
          id: 'cnt-1',
          name: 'Корпоративный',
          salePriceTypeId: 'pt-wholesale',
          purchasePriceTypeId: 'pt-purchase',
          isDefault: true,
        },
      ],
    };
    const ptId = resolveContractorPriceType(corpClient, 'sale', settings);
    expect(ptId).toBe('pt-wholesale');
    const item: WarehouseItem = {
      id: 'w1',
      name: 'Деталь',
      oem: 'D1',
      category: 'Общее',
      manufacturer: 'ГАЗ',
      warehouse: 'Основной склад',
      unit: 'шт',
      type: 'product',
      barcode: '',
      taxSystem: 'УСН',
      minStock: 1,
      stockQty: 5,
      purchasePrice: 1000,
      salePrice: 1500,
      quickAccess: false,
      marked: false,
    };
    expect(resolveItemPriceByType(item, ptId, settings)).toBe(1200); // +20% wholesale

    // Service price: car class override vs normHours * normHourRate
    const svc: ServiceItem = {
      id: 's1',
      name: 'ТО',
      category: 'ТО',
      taxSystem: 'УСН',
      quickAccess: false,
      price: 3000,
      normHours: 2,
      salaryType: 'percent',
      salaryValue: 40,
      description: '',
      consumables: [],
      linkedProducts: [],
      linkedServiceIds: [],
      priceByComplexity: { Высокая: 4500 },
    };
    expect(resolveServicePrice(svc, 'Высокая', settings)).toBe(4500);
    expect(resolveServicePrice(svc, 'Основной класс', { ...settings, fixedServicePrice: false, normHourRate: 2200 })).toBe(4400);

    // Discount cards separate %
    const dc = getDiscountCardRates('dc-2', settings);
    expect(dc.servicePct).toBe(10);
    expect(dc.productPct).toBe(7);

    // Required-fields matrix: anyStatus vs completedStatus
    const draftErrs = validateDocumentRequiredFields(
      'workOrder',
      { clientName: 'Иван', clientPhone: '', vehicleModel: 'ГАЗ', vehiclePlate: '', postId: 1, mileage: 0 },
      'preliminary',
      settings
    );
    expect(draftErrs).toHaveLength(0);

    const completedErrs = validateDocumentRequiredFields(
      'workOrder',
      { clientName: 'Иван', clientPhone: '', vehicleModel: 'ГАЗ', vehiclePlate: '', postId: 1, mileage: 0 },
      'completed_paid',
      settings
    );
    expect(completedErrs.length).toBeGreaterThanOrEqual(3); // phone, plate, mileage

    // Auto-recommendations by mileage/time
    const recs = calcAutoRecommendations(120000, 'А123АА78', [], settings, '2026-12-28');
    expect(recs.length).toBeGreaterThan(0);

    // Role permissions
    expect(canAccessSection('admin', 'settings', settings)).toBe(true);
    expect(canAccessSection('mechanic', 'settings', settings)).toBe(false);
    expect(canAccessSection('storekeeper', 'warehouse', settings)).toBe(true);
  });

  it('UPD XML parser parses real Russian ФНС УПД XML and rejects invalid XML', () => {
    const parsed = parseUpdXml(DEMO_UPD_XML);
    expect(parsed.invoiceNumber).toBe('УПД-004812');
    expect(parsed.invoiceDate).toBe('2026-12-28');
    expect(parsed.supplierName).toContain('ГАЗ-Детали');
    expect(parsed.withVat).toBe(true);
    expect(parsed.lines).toHaveLength(3);
    expect(parsed.lines[0].oem).toBe('GAZ-10W40-4L');
    expect(parsed.lines[0].qty).toBe(10);
    expect(parsed.lines[0].price).toBe(1580);

    expect(() => parseUpdXml('not xml')).toThrow();
  });

  it('Reconciliation calculates opening balance, turnover, and closing balance (no cashbox)', () => {
    const rec = calcReconciliation(
      [
        { date: '2026-11-10', doc: 'ЗН №1', debit: 10000, credit: 0 },
        { date: '2026-12-05', doc: 'ЗН №2', debit: 15000, credit: 0 },
        { date: '2026-12-10', doc: 'Корректировка', debit: 0, credit: 5000 },
      ],
      '2026-12-01',
      '2026-12-31'
    );
    expect(rec.openingBalance).toBe(10000);
    expect(rec.debitTurnover).toBe(15000);
    expect(rec.creditTurnover).toBe(5000);
    expect(rec.closingBalance).toBe(20000);
    expect(rec.rows).toHaveLength(2);
  });

  it('Storage migration v4 -> v5 builds FIFO stockLots and preserves zero cashbox/payment-intake', () => {
    const demo = buildDemoState();
    const v4Payload = JSON.stringify({ ...demo, schemaVersion: 4, stockLots: undefined });
    const migrated = parseAndValidateBackupJson(v4Payload);
    expect(migrated.ok).toBe(true);
    if (migrated.ok) {
      expect(migrated.state.schemaVersion).toBe(5);
      expect((migrated.state.stockLots ?? []).length).toBeGreaterThan(0);
      expect(migrated.state.settings.costMethod).toBe('FIFO');
      expect((migrated.state.settings.markupRules ?? []).length).toBeGreaterThan(0);
    }
  });
});
