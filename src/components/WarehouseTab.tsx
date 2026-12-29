import { SettingsIconButton, SettingsInput } from './SettingsControls';
import { isColumnVisible } from '../logic/appSettings';
import React, { useEffect, useMemo, useState } from 'react';
import { useConfirm } from './ConfirmDialog';
import { useUnsavedChanges } from './useUnsavedChanges';
import { useDraftRemoval } from './useDraftRemoval';
import {
  StockAdjustment,
  StockReceipt,
  StockTransfer,
  SupplierOrder,
  CrmSettings,
  StockLot,
  WarehouseItem,
  WorkOrder,
  formatMoney,
  formatQty,
  makeId,
} from '../types';
import { calcAdjustmentLine, getStockStatus } from '../logic/inventory';
import { calcRequiredOrders } from '../logic/reports';
import { WarehouseItemModal } from './WarehouseItemModal';
import { Tabs } from './Tabs';
import { CategoryTree } from './CategoryTree';
import {
  categoryMatchesSelection,
  collectCategoryPaths,
  countItemsInCategory,
  previewDeleteCategory,
} from '../logic/categories';
import { DEMO_UPD_XML, UpdParsedLine, parseUpdXml } from '../logic/inventory';
import { RuDateInput } from './RuDateFields';
import { ListPrintButton } from './ListPrint';
import { PriceTagsPrint, WarehouseDocPrintButton } from './WarehouseDocPrint';

type WhSubTab =
  | 'goods'
  | 'suppliers'
  | 'receipts'
  | 'adjustments'
  | 'transfers'
  | 'supplier_orders'
  | 'catalogs'
  | 'trash';

interface WarehouseTabProps {
  warehouse: WarehouseItem[];
  workOrders: WorkOrder[];
  receipts: StockReceipt[];
  adjustments: StockAdjustment[];
  transfers: StockTransfer[];
  supplierOrders: SupplierOrder[];
  stockLots?: StockLot[];
  settings?: CrmSettings;
  categories: string[];
  onAddCategory: (name: string, parentPath?: string | null) => string | null;
  onRenameCategory: (path: string, newName: string) => string | null;
  onDeleteCategory: (path: string) => string | null;
  onSaveItem: (item: WarehouseItem, isNew: boolean) => void;
  onDeleteItem: (itemId: string) => void | Promise<boolean>;
  onRestoreItem: (itemId: string) => void;
  onPermanentDeleteItem: (itemId: string) => void;
  onAddReceipt: (input: {
    itemId: string;
    qty: number;
    purchasePrice: number;
    supplier: string;
    invoiceNumber: string;
    invoiceDate: string;
    warehouse?: string;
    withVat?: boolean;
    comment: string;
  }) => void;
  onAddMultiAdjustment: (input: {
    warehouseName: string;
    withVat: boolean;
    counterparty: string;
    reason: string;
    lines: { itemId: string; factQty: number; price: number; vatPct: number }[];
  }) => void;
  onAddTransfer: (input: {
    fromWarehouse: string;
    toWarehouse: string;
    lines: { itemId: string; qty: number }[];
    comment: string;
  }) => void;
  onCreateSupplierOrder: (item: WarehouseItem, qty: number, supplier: string) => void;
  onReceiveSupplierOrder: (orderId: string) => void;
}

const SUPPLIER_DEMO_OFFERS = [
  { oem: 'DEMO-ACT-0928', brand: 'DemoFuel', desc: 'Актуатор ТНВД (ДВС 2.8 Cummins ISF)', supplier: 'ООО «ГАЗ-Деталь Опт»', price: 11200, days: '1–2 дня' },
  { oem: 'DEMO-CLT-NEXT', brand: 'DemoDrive', desc: 'Комплект сцепления ГАЗель Next (диск + корзина + выжимной)', supplier: 'ООО «ГАЗ-Деталь Опт»', price: 10150, days: 'В наличии' },
  { oem: 'DEMO-OIL-1040', brand: 'DemoOil', desc: 'Масло моторное полусинтетическое 10W-40 бочка 200 л', supplier: 'ООО «ДемоОйл Поставка»', price: 470, days: '1 день' },
  { oem: 'DEMO-VLV-IN28', brand: 'DemoMotor', desc: 'Клапан впускной ДВС 2.8 (оригинал)', supplier: 'ООО «ГАЗ-Деталь Опт»', price: 610, days: '2 дня' },
  { oem: 'DEMO-BRK-PAD', brand: 'DemoBrake', desc: 'Колодки тормозные задние ГАЗель Next/Бизнес', supplier: 'ООО «ГАЗ-Деталь Опт»', price: 1850, days: 'В наличии' },
  { oem: 'DEMO-STR-28', brand: 'DemoElectro', desc: 'Стартер редукторный 12В ДВС 2.8', supplier: 'ООО «ГАЗ-Деталь Опт»', price: 8900, days: '2–3 дня' },
];

const GAZ_CATALOG_MODELS = [
  {
    vinPrefix: 'X96A21',
    brand: 'ГАЗ',
    model: 'ГАЗель Next (A21R22 / A21R32)',
    engine: 'Cummins ISF 2.8 / G21A',
    parts: [
      { oem: 'DEMO-FLT-OIL28', name: 'Фильтр масляный ДВС 2.8', group: 'ТО и фильтры' },
      { oem: 'DEMO-CLT-NEXT', name: 'Комплект сцепления ГАЗель Next', group: 'Трансмиссия' },
      { oem: 'DEMO-ACT-0928', name: 'Актуатор ТНВД (дозатор)', group: 'Топливная система' },
      { oem: 'DEMO-BRK-PAD', name: 'Колодки тормозные задние', group: 'Тормозная система' },
    ],
  },
  {
    vinPrefix: 'X96330',
    brand: 'ГАЗ',
    model: 'ГАЗель Бизнес (3302 / 2705)',
    engine: 'УМЗ-4216 / EvoTech 2.7 / ISF 2.8',
    parts: [
      { oem: 'DEMO-GSK-5255', name: 'Прокладка клапанной крышки', group: 'Двигатель' },
      { oem: 'DEMO-BLT-6PK', name: 'Ремень приводной поликлиновой', group: 'Двигатель' },
      { oem: 'DEMO-STR-28', name: 'Стартер редукторный 12В', group: 'Электрика' },
    ],
  },
  {
    vinPrefix: 'X96C41',
    brand: 'ГАЗ',
    model: 'ГАЗон Next (C41R13 / C41R33)',
    engine: 'ЯМЗ-53443 4.4D',
    parts: [
      { oem: 'DEMO-OIL-1040', name: 'Масло моторное 10W-40 (дизель)', group: 'ТО и фильтры' },
      { oem: 'DEMO-ACT-0928', name: 'Актуатор ТНВД', group: 'Топливная система' },
      { oem: 'DEMO-VLV-IN28', name: 'Клапан впускной', group: 'Двигатель' },
    ],
  },
  {
    vinPrefix: 'X96A31',
    brand: 'ГАЗ',
    model: 'Соболь NN (A31R22)',
    engine: 'G21A / ISF 2.8',
    parts: [
      { oem: 'DEMO-FLT-OIL28', name: 'Фильтр масляный', group: 'ТО и фильтры' },
      { oem: 'DEMO-STR-28', name: 'Стартер редукторный', group: 'Электрика' },
    ],
  },
];

const GOODS_COLS = [
  { id: 'name', label: 'Наименование' },
  { id: 'oem', label: 'OEM' },
  { id: 'manufacturer', label: 'Бренд' },
  { id: 'warehouse', label: 'Склад' },
  { id: 'stockQty', label: 'Наличие' },
  { id: 'salePrice', label: 'Цена' },
  { id: 'demand', label: 'Заявки' },
  { id: 'category', label: 'Категория' },
] as const;

export const WarehouseTab: React.FC<WarehouseTabProps> = ({
  warehouse,
  workOrders,
  receipts,
  adjustments,
  transfers,
  supplierOrders,
  stockLots = [],
  settings,
  categories,
  onAddCategory,
  onRenameCategory,
  onDeleteCategory,
  onSaveItem,
  onDeleteItem,
  onRestoreItem,
  onPermanentDeleteItem,
  onAddReceipt,
  onAddMultiAdjustment,
  onAddTransfer,
  onCreateSupplierOrder,
  onReceiveSupplierOrder,
}) => {
  const [subTab, setSubTab] = useState<WhSubTab>('goods');
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('all');
  const [colPickerOpen, setColPickerOpen] = useState(false);
  const [visibleCols, setVisibleCols] = useState<Record<string, boolean>>({
    name: true,
    oem: true,
    manufacturer: false,
    warehouse: true,
    stockQty: true,
    salePrice: true,
    demand: true,
    category: false,
  });

  useEffect(() => {
    if (!settings) return;
    setVisibleCols((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) next[key] = isColumnVisible(settings, 'warehouse', key);
      return next;
    });
  }, [settings]);

  const [editingItem, setEditingItem] = useState<WarehouseItem | null>(null);
  const [isNewItem, setIsNewItem] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');

  // Suppliers search
  const [supplierOemQuery, setSupplierOemQuery] = useState('');

  // Receipt modal
  const [receiptModalOpen, setReceiptModalOpen] = useState(false);
  const [rcptItemId, setRcptItemId] = useState('');
  const [rcptQty, setRcptQty] = useState('10');
  const [rcptPrice, setRcptPrice] = useState('');
  const [rcptSupplier, setRcptSupplier] = useState('ООО «ГАЗ-Деталь Опт»');
  const [rcptInvNum, setRcptInvNum] = useState('');
  const [rcptInvDate, setRcptInvDate] = useState(new Date().toISOString().slice(0, 10));
  const [rcptComment, setRcptComment] = useState('');
  const [rcptWarehouse, setRcptWarehouse] = useState('Основной склад');
  const [rcptWithVat, setRcptWithVat] = useState(true);
  const [updLines, setUpdLines] = useState<(UpdParsedLine & { matchedItemId: string; warehouse: string })[]>([]);
  const [updMessage, setUpdMessage] = useState<string | null>(null);

  const handleLoadUpdXmlText = (xmlText: string) => {
    try {
      const doc = parseUpdXml(xmlText);
      setRcptInvNum(doc.invoiceNumber);
      setRcptInvDate(doc.invoiceDate);
      setRcptSupplier(doc.supplierName);
      setRcptWithVat(doc.withVat);
      const mapped = doc.lines.map((l) => {
        const byOem = l.oem
          ? activeItems.find((w) => w.oem.trim().toLowerCase() === l.oem.trim().toLowerCase())
          : undefined;
        const byName = activeItems.find((w) =>
          w.name.toLowerCase().includes(l.name.toLowerCase().slice(0, 14))
        );
        const matched = byOem ?? byName ?? activeItems[0];
        return {
          ...l,
          matchedItemId: matched?.id ?? '',
          warehouse: matched?.warehouse ?? rcptWarehouse,
        };
      });
      setUpdLines(mapped);
      setUpdMessage(`Загружен УПД №${doc.invoiceNumber} от ${doc.invoiceDate} (${doc.supplierName}): ${mapped.length} поз.`);
    } catch (err) {
      setUpdMessage(err instanceof Error ? err.message : 'Ошибка разбора УПД XML.');
    }
  };

  // Multi-line Splus Adjustment modal
  const [adjModalOpen, setAdjModalOpen] = useState(false);
  const [adjWarehouse, setAdjWarehouse] = useState('Основной склад');
  const [adjWithVat, setAdjWithVat] = useState(false);
  const [adjCounterparty, setAdjCounterparty] = useState('Инвентаризация склада');
  const [adjReason, setAdjReason] = useState('Плановая инвентаризация');
  const [adjPickItemId, setAdjPickItemId] = useState('');
  const [adjLines, setAdjLines] = useState<
    { itemId: string; factQty: number; price: number; vatPct: number }[]
  >([]);

  // Transfer modal
  const [trModalOpen, setTrModalOpen] = useState(false);
  const [trFrom, setTrFrom] = useState('Основной склад');
  const [trTo, setTrTo] = useState('Склад моторного цеха');
  const [trComment, setTrComment] = useState('');
  const [trPickItemId, setTrPickItemId] = useState('');
  const [trLines, setTrLines] = useState<{ itemId: string; qty: number }[]>([]);

  // Supplier order modal
  const [soModalOpen, setSoModalOpen] = useState(false);
  const [soItemId, setSoItemId] = useState('');
  const [soQty, setSoQty] = useState('5');
  const [soSupplier, setSoSupplier] = useState('ООО «ГАЗ-Деталь Опт»');

  // Catalogs state
  const [vinInput, setVinInput] = useState('');
  const [catBrand, setCatBrand] = useState('ГАЗ');
  const [catModel, setCatModel] = useState(GAZ_CATALOG_MODELS[0]!.model);

  const activeItems = useMemo(() => warehouse.filter((w) => !w.deleted), [warehouse]);
  const trashedItems = useMemo(() => warehouse.filter((w) => Boolean(w.deleted)), [warehouse]);

  const warehouseNames = useMemo(() => {
    const set = new Set<string>(['Основной склад', 'Склад моторного цеха']);
    for (const w of activeItems) set.add(w.warehouse);
    return Array.from(set);
  }, [activeItems]);

  const allCategories = useMemo(
    () => collectCategoryPaths(categories, activeItems.map((w) => w.category).filter(Boolean)),
    [categories, activeItems]
  );

  const demandMap = useMemo(() => {
    const rows = calcRequiredOrders(activeItems, workOrders, true);
    const map = new Map<string, number>();
    for (const r of rows) map.set(r.itemId, r.demandQty);
    return map;
  }, [activeItems, workOrders]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeItems.filter((item) => {
      if (!categoryMatchesSelection(item.category, selectedCategory)) return false;
      if (warehouseFilter !== 'all' && item.warehouse !== warehouseFilter) return false;
      if (
        q &&
        !(item.name + ' ' + item.oem + ' ' + item.manufacturer + ' ' + item.category)
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeItems, selectedCategory, warehouseFilter, search]);

  const openNewItem = () => {
    setIsNewItem(true);
    setEditingItem({
      id: makeId('wh'),
      name: '',
      oem: '',
      category: selectedCategory !== 'all' ? selectedCategory : allCategories[0] ?? 'Расходники',
      manufacturer: 'ГАЗ',
      warehouse: warehouseFilter !== 'all' ? warehouseFilter : 'Основной склад',
      unit: 'шт',
      type: 'product',
      barcode: '',
      taxSystem: 'УСН',
      minStock: 2,
      stockQty: 0,
      purchasePrice: 0,
      salePrice: 0,
      quickAccess: false,
      marked: false,
    });
  };

  const openNewAdjustment = () => {
    const whItems = activeItems.filter((w) => w.warehouse === adjWarehouse);
    const first = whItems[0] ?? activeItems[0];
    setAdjLines(
      first
        ? [{ itemId: first.id, factQty: first.stockQty, price: first.purchasePrice, vatPct: 20 }]
        : []
    );
    setAdjPickItemId(first?.id ?? '');
    setAdjModalOpen(true);
  };

  const openNewTransfer = () => {
    const srcItems = activeItems.filter((w) => w.warehouse === trFrom && w.stockQty > 0);
    const first = srcItems[0];
    setTrLines(first ? [{ itemId: first.id, qty: 1 }] : []);
    setTrPickItemId(first?.id ?? '');
    setTrComment('');
    setTrModalOpen(true);
  };

  const matchedCatalog = useMemo(() => {
    const v = vinInput.trim().toUpperCase();
    if (v.length >= 4) {
      const byVin = GAZ_CATALOG_MODELS.find((m) => v.startsWith(m.vinPrefix) || m.model.toUpperCase().includes(v));
      if (byVin) return byVin;
    }
    return GAZ_CATALOG_MODELS.find((m) => m.brand === catBrand && m.model === catModel) ?? GAZ_CATALOG_MODELS[0]!;
  }, [vinInput, catBrand, catModel]);

  const supplierMatches = useMemo(() => {
    const q = supplierOemQuery.trim().toLowerCase();
    if (!q) return SUPPLIER_DEMO_OFFERS;
    return SUPPLIER_DEMO_OFFERS.filter((o) =>
      (o.oem + ' ' + o.brand + ' ' + o.desc + ' ' + o.supplier).toLowerCase().includes(q)
    );
  }, [supplierOemQuery]);

  const TABS: { id: WhSubTab; label: string }[] = [
    { id: 'goods', label: 'Товары (' + activeItems.length + ')' },
    { id: 'suppliers', label: 'У поставщиков' },
    { id: 'receipts', label: 'Поступления (' + receipts.length + ')' },
    { id: 'adjustments', label: 'Корректировка (' + adjustments.length + ')' },
    { id: 'transfers', label: 'Перемещение (' + transfers.length + ')' },
    { id: 'supplier_orders', label: 'Заказы поставщикам (' + supplierOrders.length + ')' },
    { id: 'catalogs', label: 'Каталоги' },
    { id: 'trash', label: 'Корзина (' + trashedItems.length + ')' },
  ];

    const removeUpd = useDraftRemoval(updLines, setUpdLines);
  const removeAdjLine = useDraftRemoval(adjLines, setAdjLines);
  const removeTrLine = useDraftRemoval(trLines, setTrLines);

    const [categorySaveError, setCategorySaveError] = useState('');
  const categoryGuard = useUnsavedChanges({
    id: 'warehouse-category',
    open: catModalOpen,
    name: 'Новая категория',
    value: newCatName,
    initial: '',
    errors: {
      category: categorySaveError || (!newCatName.trim() ? 'Укажите название категории.' : categories.some((c) => c.trim().toLowerCase() === newCatName.trim().toLowerCase()) ? 'Категория с таким названием уже существует.' : ''),
    },
    save: () => {
      const err = onAddCategory(newCatName.trim(), null);
      if (err) { setCategorySaveError(err); return false; }
      setCategorySaveError('');
      setNewCatName('');
      setCatModalOpen(false);
      return true;
    },
    close: () => { setNewCatName(''); setCategorySaveError(''); setCatModalOpen(false); },
  });

    const { confirm: confirmPosting } = useConfirm();

    const receiptGuard = useUnsavedChanges({
    id: 'warehouse-receipt',
    open: receiptModalOpen,
    name: rcptInvNum ? 'Поступление по накладной №' + rcptInvNum : 'Новое поступление',
    value: { rcptItemId, rcptQty, rcptPrice, rcptSupplier, rcptInvNum, rcptInvDate, rcptComment, rcptWarehouse, rcptWithVat, updLines },
    errors: {item: updLines.length === 0 && !activeItems.some((w) => w.id === rcptItemId) && 'Выберите товар.',
qty: updLines.length === 0 && (!rcptQty.trim() || !Number.isFinite(Number(rcptQty)) || Number(rcptQty) <= 0) && 'Количество должно быть больше 0.',
price: updLines.length === 0 && rcptPrice.trim() !== '' && (!Number.isFinite(Number(rcptPrice)) || Number(rcptPrice) < 0) && 'Цена не может быть отрицательной.',
date: !rcptInvDate && 'Укажите дату накладной.',
upd: updLines.some((l) => !l.matchedItemId || !Number.isFinite(l.qty) || l.qty <= 0) && 'Проверьте товары и количество в строках УПД.',},
    allowPristineSave: true,
    save: async () => {
const approved = await confirmPosting({
  kind: 'action',
  title: updLines.length ? 'Оприходовать УПД №' + rcptInvNum + '?' : 'Оприходовать товар «' + (activeItems.find((w) => w.id === rcptItemId)?.name ?? '') + '»?',
  description: updLines.length ? 'На склад поступят товары из УПД: ' + updLines.length + ' поз. Для каждой строки будет создана партия FIFO, остатки увеличатся.' : 'На склад «' + rcptWarehouse + '» поступит ' + rcptQty + ' ед. товара. Будет создана новая партия FIFO, остаток увеличится.',
  confirmLabel: 'Оприходовать',
});
if (!approved) return false;
if (updLines.length > 0) {
                      for (const ul of updLines) {
                        if (!ul.matchedItemId || ul.qty <= 0) continue;
                        onAddReceipt({
                          itemId: ul.matchedItemId,
                          qty: ul.qty,
                          purchasePrice: ul.price,
                          supplier: rcptSupplier,
                          invoiceNumber: rcptInvNum,
                          invoiceDate: rcptInvDate,
                          warehouse: ul.warehouse,
                          withVat: rcptWithVat,
                          comment: rcptComment || `Импорт УПД №${rcptInvNum}`,
                        });
                      }
                      setUpdLines([]);
                      setUpdMessage(null);
                    } else {
                      onAddReceipt({
                        itemId: rcptItemId,
                        qty: Number(rcptQty) || 0,
                        purchasePrice: Number(rcptPrice) || 0,
                        supplier: rcptSupplier,
                        invoiceNumber: rcptInvNum,
                        invoiceDate: rcptInvDate,
                        warehouse: rcptWarehouse,
                        withVat: rcptWithVat,
                        comment: rcptComment,
                      });
                    }
setReceiptModalOpen(false);
      return true;
    },
    close: () => { setReceiptModalOpen(false); setUpdLines([]); setUpdMessage(null); },
  });

    const adjGuard = useUnsavedChanges({
    id: 'warehouse-adjustment',
    open: adjModalOpen,
    name: 'Корректировка склада «' + adjWarehouse + '»',
    value: { adjWarehouse, adjWithVat, adjCounterparty, adjReason, adjLines },
    errors: {lines: adjLines.length === 0 ? 'Добавьте хотя бы один товар.' : adjLines.some((l) => !Number.isFinite(l.factQty) || l.factQty < 0 || !Number.isFinite(l.price) || l.price < 0) ? 'Фактическое количество и цена должны быть числами не меньше 0.' : '',},
    allowPristineSave: true,
    save: async () => {
const approved = await confirmPosting({
  kind: 'action',
  title: 'Провести корректировку склада «' + adjWarehouse + '»?',
  description: 'Текущие остатки товаров (' + adjLines.length + ' поз.) будут заменены фактическими значениями из документа. Изменения сразу отразятся на складе.',
  confirmLabel: 'Провести корректировку',
});
if (!approved) return false;
onAddMultiAdjustment({
                      warehouseName: adjWarehouse,
                      withVat: adjWithVat,
                      counterparty: adjCounterparty,
                      reason: adjReason,
                      lines: adjLines,
                    });
setAdjModalOpen(false);
      return true;
    },
    close: () => setAdjModalOpen(false),
  });

    const trGuard = useUnsavedChanges({
    id: 'warehouse-transfer',
    open: trModalOpen,
    name: 'Новое перемещение',
    value: { trFrom, trTo, trComment, trLines },
    errors: {to: trFrom === trTo && 'Склад-получатель должен отличаться от склада-отправителя.',
lines: trLines.length === 0 ? 'Добавьте хотя бы один товар.' : trLines.some((l) => !Number.isFinite(l.qty) || l.qty <= 0) ? 'Количество должно быть больше 0.' : trLines.some((l) => l.qty > (activeItems.find((w) => w.id === l.itemId)?.stockQty ?? 0)) ? 'Количество превышает остаток на складе-отправителе.' : '',},
    allowPristineSave: true,
    save: async () => {
const approved = await confirmPosting({
  kind: 'action',
  title: 'Провести перемещение между складами?',
  description: 'Товары (' + trLines.length + ' поз.) будут списаны со склада «' + trFrom + '» и зачислены на склад «' + trTo + '». Остатки обоих складов изменятся сразу.',
  confirmLabel: 'Переместить',
});
if (!approved) return false;
onAddTransfer({
                      fromWarehouse: trFrom,
                      toWarehouse: trTo,
                      lines: trLines,
                      comment: trComment,
                    });
setTrModalOpen(false);
      return true;
    },
    close: () => setTrModalOpen(false),
  });

    const soGuard = useUnsavedChanges({
    id: 'supplier-order',
    open: soModalOpen,
    name: 'Новый заказ поставщику',
    value: { soItemId, soQty, soSupplier },
    errors: {item: !activeItems.some((w) => w.id === soItemId) && 'Выберите товар.',
qty: (!soQty.trim() || !Number.isFinite(Number(soQty)) || Number(soQty) <= 0) && 'Количество должно быть больше 0.',
supplier: !soSupplier.trim() && 'Укажите поставщика.',},
    allowPristineSave: true,
    save: () => {
const item = activeItems.find((w) => w.id === soItemId);
if (item) onCreateSupplierOrder(item, Number(soQty) || 1, soSupplier);
setSoModalOpen(false);
      return true;
    },
    close: () => setSoModalOpen(false),
  });

  return (
    <div className="tab-page">
      <div className="tab-page-header">
        <div>
          <h1>Склад</h1>
          <p>Учёт запчастей, поступлений, инвентаризаций и перемещений между складами</p>
        </div>
        <div className="header-actions-inline">
          {subTab === 'goods' && (
            <>
              <button type="button" className="btn-outline" onClick={() => setCatModalOpen(true)}>
                + Добавить категорию
              </button>
              <div className="col-picker-wrap">
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => setColPickerOpen((v) => !v)}
                >
                  Столбцы ▾
                </button>
                {colPickerOpen && (
                  <div className="col-picker-menu">
                    {GOODS_COLS.map((c) => (
                      <label key={c.id} className="col-picker-item">
                        <input
                          type="checkbox"
                          checked={Boolean(visibleCols[c.id])}
                          onChange={(e) =>
                            setVisibleCols((p) => ({ ...p, [c.id]: e.target.checked }))
                          }
                        />
                        <span>{c.label}</span>
                      </label>
                    ))}
                  </div>
                )}
              </div>
              <PriceTagsPrint items={filteredItems} settings={settings} />
              <ListPrintButton settings={settings} title="Остатки товаров" />
              <button type="button" className="btn-primary" onClick={openNewItem}>
                + Добавить товар
              </button>
            </>
          )}
          {subTab === 'receipts' && (
            <ListPrintButton settings={settings} title="Поступления на склад" />
          )}
          {subTab === 'adjustments' && <ListPrintButton settings={settings} title="Корректировки и списания" />}
          {subTab === 'transfers' && <ListPrintButton settings={settings} title="Перемещения между складами" />}
          {subTab === 'receipts' && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setRcptItemId(activeItems[0]?.id ?? '');
                setReceiptModalOpen(true);
              }}
            >
              + Добавить поступление
            </button>
          )}
          {subTab === 'adjustments' && (
            <button type="button" className="btn-primary" onClick={openNewAdjustment}>
              + Добавить корректировку
            </button>
          )}
          {subTab === 'transfers' && (
            <button type="button" className="btn-primary" onClick={openNewTransfer}>
              + Добавить перемещение
            </button>
          )}
          {subTab === 'supplier_orders' && (
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                setSoItemId(activeItems[0]?.id ?? '');
                setSoModalOpen(true);
              }}
            >
              + Добавить заказ
            </button>
          )}
        </div>
      </div>

      {/* 8 Splus Warehouse Tabs */}
      <Tabs<WhSubTab>
        ariaLabel="Разделы склада"
        className="crm-tabs-section"
        items={TABS}
        value={subTab}
        onChange={setSubTab}
      />

      {/* TAB 1: ТОВАРЫ */}
      {subTab === 'goods' && (
        <div className="folder-split-layout">
          <CategoryTree
            title="Категории"
            allLabel="Все товары"
            categories={allCategories}
            selected={selectedCategory}
            totalCount={activeItems.length}
            countFor={(path) => countItemsInCategory(activeItems.map((w) => w.category), path)}
            itemNoun={['позиция', 'позиции', 'позиций']}
            onSelect={setSelectedCategory}
            onAdd={(name, parentPath) => onAddCategory(name, parentPath)}
            onRename={(path, newName) => {
              const err = onRenameCategory(path, newName);
              if (!err && (selectedCategory === path || selectedCategory.startsWith(path + ' / '))) {
                const parent = path.includes(' / ') ? path.slice(0, path.lastIndexOf(' / ')) : null;
                const next = parent ? parent + ' / ' + newName.trim() : newName.trim();
                setSelectedCategory(selectedCategory === path ? next : next + selectedCategory.slice(path.length));
              }
              return err;
            }}
            onDelete={(path) => {
              const err = onDeleteCategory(path);
              if (!err && (selectedCategory === path || selectedCategory.startsWith(path + ' / '))) {
                setSelectedCategory('all');
              }
              return err;
            }}
            describeDelete={(path) =>
              previewDeleteCategory(
                allCategories,
                activeItems.map((w) => w.category),
                path
              )
            }
          />

          <div className="folder-main-panel">
            <div className="filter-bar">
              <input
                type="text"
                className="filter-search"
                placeholder="Поиск: введите наименование или OEM..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="post-select"
                value={warehouseFilter}
                onChange={(e) => setWarehouseFilter(e.target.value)}
              >
                <option value="all">Все склады</option>
                {warehouseNames.map((wn) => (
                  <option key={wn} value={wn}>
                    {wn}
                  </option>
                ))}
              </select>
            </div>

            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    {visibleCols.name && <th>Наименование</th>}
                    {visibleCols.oem && <th>OEM</th>}
                    {visibleCols.manufacturer && <th>Бренд</th>}
                    {visibleCols.warehouse && <th>Склад</th>}
                    {visibleCols.stockQty && <th className="num">Наличие</th>}
                    {visibleCols.salePrice && <th className="num">Цена</th>}
                    {visibleCols.demand && <th className="num">Заявки</th>}
                    {visibleCols.category && <th>Категория</th>}
                    <th className="num">Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredItems.map((item) => {
                    const st = getStockStatus(item);
                    const dem = demandMap.get(item.id) ?? 0;
                    return (
                      <tr key={item.id}>
                        {visibleCols.name && (
                          <td className="font-medium">{item.name}</td>
                        )}
                        {visibleCols.oem && <td className="mono">{item.oem || '—'}</td>}
                        {visibleCols.manufacturer && <td>{item.manufacturer || '—'}</td>}
                        {visibleCols.warehouse && <td>{item.warehouse}</td>}
                        {visibleCols.stockQty && (
                          <td className="num mono">
                            <span className={'stock-pill stock-' + st}>
                              {formatQty(item.stockQty)} {item.unit}
                            </span>
                          </td>
                        )}
                        {visibleCols.salePrice && (
                          <td className="num mono">{formatMoney(item.salePrice)}</td>
                        )}
                        {visibleCols.demand && (
                          <td className="num mono">{dem > 0 ? formatQty(dem) : '0'}</td>
                        )}
                        {visibleCols.category && <td>{item.category}</td>}
                        <td className="num row-actions-cell">
                          <button
                            type="button"
                            className="icon-btn-sm"
                            title="Редактировать"
                            onClick={() => {
                              setIsNewItem(false);
                              setEditingItem({ ...item });
                            }}
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            className="icon-btn-sm danger"
                            title="Переместить в корзину"
                            onClick={() => onDeleteItem(item.id)}
                          >
                            ✕
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <tr>
                      <td colSpan={9} className="empty-table-cell">
                        Товаров не найдено
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
              <div className="table-footer-bar">
                <span>Всего: {filteredItems.length} записей</span>
                <span className="mono">
                  Остаток в закупе:{' '}
                  {formatMoney(
                    filteredItems.reduce((s, w) => s + w.stockQty * w.purchasePrice, 0)
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: У ПОСТАВЩИКОВ */}
      {subTab === 'suppliers' && (
        <div>
          <div className="filter-bar">
            <input
              type="text"
              className="filter-search"
              placeholder="Номер запчасти (OEM), производитель или описание..."
              value={supplierOemQuery}
              onChange={(e) => setSupplierOemQuery(e.target.value)}
            />
          </div>
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Номер запчасти</th>
                  <th>Производитель</th>
                  <th>Описание</th>
                  <th>Поставщик</th>
                  <th>Срок</th>
                  <th className="num">Цена закупки</th>
                  <th className="num">Заказ</th>
                </tr>
              </thead>
              <tbody>
                {supplierMatches.map((o) => (
                  <tr key={o.oem}>
                    <td className="mono font-medium">{o.oem}</td>
                    <td>{o.brand}</td>
                    <td>{o.desc}</td>
                    <td>{o.supplier}</td>
                    <td>{o.days}</td>
                    <td className="num mono">{formatMoney(o.price)}</td>
                    <td className="num">
                      <button
                        type="button"
                        className="btn-xs-outline"
                        onClick={() => {
                          const existing = activeItems.find((w) => w.oem === o.oem);
                          const target: WarehouseItem = existing ?? {
                            id: makeId('wh'),
                            name: o.desc,
                            oem: o.oem,
                            category: 'Расходники',
                            manufacturer: o.brand,
                            warehouse: 'Основной склад',
                            unit: 'шт',
                            type: 'product',
                            barcode: '',
                            taxSystem: 'УСН',
                            minStock: 1,
                            stockQty: 0,
                            purchasePrice: o.price,
                            salePrice: Math.round(o.price * 1.35),
                            quickAccess: false,
                            marked: false,
                          };
                          onCreateSupplierOrder(target, 2, o.supplier);
                          setSubTab('supplier_orders');
                        }}
                      >
                        + В заказ
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="table-footer-bar">
              <span>Найдено предложений: {supplierMatches.length}</span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: ПОСТУПЛЕНИЯ (БЕЗ ОПЛАЧЕНО) */}
      {subTab === 'receipts' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>№</th>
                <th>№ накладной</th>
                <th>Дата накладной</th>
                <th>Дата создания</th>
                <th>Контрагент</th>
                <th>Товар</th>
                <th className="num">Кол-во</th>
                <th className="num">Сумма</th>
                <th>Комментарий</th>
                <th>Создал</th>
                <th className="num">Печать</th>
              </tr>
            </thead>
            <tbody>
              {receipts.map((r, idx) => (
                <tr key={r.id}>
                  <td className="mono">{r.number ?? receipts.length - idx}</td>
                  <td className="mono">{r.invoiceNumber || '—'}</td>
                  <td className="mono">{r.invoiceDate || r.date.slice(0, 10)}</td>
                  <td className="mono">{r.date}</td>
                  <td>{r.supplier}</td>
                  <td className="font-medium">{r.itemName}</td>
                  <td className="num mono">+{formatQty(r.qty)}</td>
                  <td className="num mono font-medium">
                    {formatMoney(r.qty * r.purchasePrice)}
                  </td>
                  <td className="muted-cell">{r.comment || '—'}</td>
                  <td>{r.createdBy || 'Администратор'}</td>
                  <td className="num"><WarehouseDocPrintButton settings={settings} doc={{ kind: 'receipt', doc: r, index: receipts.length - idx }} /></td>
                </tr>
              ))}
              {receipts.length === 0 && (
                <tr>
                  <td colSpan={11} className="empty-table-cell">
                    Поступлений пока нет
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="table-footer-bar">
            <span>Всего: {receipts.length} записей</span>
          </div>
        </div>
      )}

      {/* TAB 4: КОРРЕКТИРОВКА (ИНВЕНТАРИЗАЦИЯ) */}
      {subTab === 'adjustments' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>№</th>
                <th>Дата создания</th>
                <th>Склад</th>
                <th>Контрагент / Основание</th>
                <th>Позиции</th>
                <th className="num">Отклонение</th>
                <th className="num">Сумма</th>
                <th>Комментарий</th>
                <th>Создал</th>
                <th className="num">Печать</th>
              </tr>
            </thead>
            <tbody>
              {adjustments.map((a, idx) => (
                <tr key={a.id}>
                  <td className="mono">{a.number ?? adjustments.length - idx}</td>
                  <td className="mono">{a.date}</td>
                  <td>{a.warehouse || 'Основной склад'}</td>
                  <td>{a.counterparty || 'Инвентаризация'}</td>
                  <td className="font-medium">{a.itemName}</td>
                  <td className="num mono">
                    {a.delta > 0 ? '+' : ''}
                    {formatQty(a.delta)}
                  </td>
                  <td className="num mono">
                    {a.totalAmount !== undefined ? formatMoney(a.totalAmount) : '—'}
                  </td>
                  <td className="muted-cell">{a.reason}</td>
                  <td>{a.createdBy || 'Администратор'}</td>
                  <td className="num"><WarehouseDocPrintButton settings={settings} doc={{ kind: 'adjustment', doc: a, index: adjustments.length - idx }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="table-footer-bar">
            <span>Всего: {adjustments.length} записей</span>
          </div>
        </div>
      )}

      {/* TAB 5: ПЕРЕМЕЩЕНИЕ */}
      {subTab === 'transfers' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>№</th>
                <th>Дата создания</th>
                <th>Склад источник</th>
                <th>Склад получатель</th>
                <th>Позиции</th>
                <th>Комментарий</th>
                <th className="num">Печать</th>
              </tr>
            </thead>
            <tbody>
              {transfers.map((tr) => (
                <tr key={tr.id}>
                  <td className="mono">{tr.number}</td>
                  <td className="mono">{tr.date}</td>
                  <td>{tr.fromWarehouse}</td>
                  <td className="font-medium">{tr.toWarehouse}</td>
                  <td>
                    {tr.lines.map((l) => l.name + ' (' + formatQty(l.qty) + ' ' + l.unit + ')').join(', ')}
                  </td>
                  <td className="muted-cell">{tr.comment || '—'}</td>
                  <td className="num"><WarehouseDocPrintButton settings={settings} doc={{ kind: 'transfer', doc: tr }} /></td>
                </tr>
              ))}
              {transfers.length === 0 && (
                <tr>
                  <td colSpan={7} className="empty-table-cell">
                    Перемещений между складами пока нет
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="table-footer-bar">
            <span>Всего: {transfers.length} записей</span>
          </div>
        </div>
      )}

      {/* TAB 6: ЗАКАЗЫ ПОСТАВЩИКАМ */}
      {subTab === 'supplier_orders' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>№</th>
                <th>Дата</th>
                <th>Организация</th>
                <th>Позиция</th>
                <th className="num">Кол-во</th>
                <th className="num">Сумма</th>
                <th>Статус</th>
                <th className="num">Действие</th>
              </tr>
            </thead>
            <tbody>
              {supplierOrders.map((so, idx) => (
                <tr key={so.id}>
                  <td className="mono">{supplierOrders.length - idx}</td>
                  <td className="mono">{so.date}</td>
                  <td>{so.supplier}</td>
                  <td className="font-medium">
                    {so.itemName} <span className="muted-cell mono">({so.oem})</span>
                  </td>
                  <td className="num mono">
                    {formatQty(so.qty)} {so.unit}
                  </td>
                  <td className="num mono font-medium">
                    {formatMoney(so.qty * so.purchasePrice)}
                  </td>
                  <td>
                    <span className={'badge-pill ' + (so.status === 'received' ? 'badge-sale-shipped' : 'badge-co-ordered')}>
                      {so.status === 'received' ? 'Оприходован' : 'Заказан'}
                    </span>
                  </td>
                  <td className="num">
                    {so.status === 'ordered' && (
                      <button
                        type="button"
                        className="btn-xs-outline"
                        onClick={async () => {
  const ok = await confirmPosting({
    kind: 'action',
    title: 'Оприходовать «' + so.itemName + '» по заказу поставщику?',
    description: 'На склад поступит ' + so.qty + ' ' + so.unit + ' от поставщика «' + so.supplier + '». Будет создана партия FIFO, а заказ получит статус «Оприходован».',
    confirmLabel: 'Оприходовать',
  });
  if (ok) onReceiveSupplierOrder(so.id);
}}
                      >
                        Оприходовать
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {supplierOrders.length === 0 && (
                <tr>
                  <td colSpan={8} className="empty-table-cell">
                    Заказов поставщикам нет
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="table-footer-bar">
            <span>Всего: {supplierOrders.length} записей</span>
          </div>
        </div>
      )}

      {/* TAB 7: КАТАЛОГИ (VIN / FRAME + ПАРАМЕТРЫ ГАЗ) */}
      {subTab === 'catalogs' && (
        <div className="catalog-card">
          <div className="form-grid-3">
            <label className="field-label">
              Найдите модель по VIN или FRAME (например, X96A21...)
              <input
                type="text"
                placeholder="Введите VIN или FRAME..."
                value={vinInput}
                onChange={(e) => setVinInput(e.target.value)}
              />
            </label>
            <label className="field-label">
              Марка
              <select value={catBrand} onChange={(e) => setCatBrand(e.target.value)}>
                <option value="ГАЗ">ГАЗ</option>
              </select>
            </label>
            <label className="field-label">
              Модель
              <select value={catModel} onChange={(e) => setCatModel(e.target.value)}>
                {GAZ_CATALOG_MODELS.map((m) => (
                  <option key={m.model} value={m.model}>
                    {m.model}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="catalog-result-banner">
            <div>
              <strong>{matchedCatalog.model}</strong> · Двигатель: {matchedCatalog.engine} · Префикс VIN:{' '}
              <span className="mono">{matchedCatalog.vinPrefix}*</span>
            </div>
            <span className="badge-pill badge-co-ordered">Демо-каталог ГАЗ</span>
          </div>
          <div className="data-table-wrap compact">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Узел / Группа</th>
                  <th>OEM номер</th>
                  <th>Наименование детали</th>
                  <th>Наличие у нас</th>
                </tr>
              </thead>
              <tbody>
                {matchedCatalog.parts.map((p) => {
                  const inStock = activeItems.find((w) => w.oem === p.oem);
                  return (
                    <tr key={p.oem}>
                      <td>{p.group}</td>
                      <td className="mono font-medium">{p.oem}</td>
                      <td>{p.name}</td>
                      <td>
                        {inStock ? (
                          <span className="stock-pill stock-ok">
                            В наличии: {formatQty(inStock.stockQty)} {inStock.unit}
                          </span>
                        ) : (
                          <span className="muted-cell">Под заказ</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 8: КОРЗИНА */}
      {subTab === 'trash' && (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Наименование</th>
                <th>OEM</th>
                <th>Склад</th>
                <th className="num">Остаток</th>
                <th className="num">Цена</th>
                <th className="num">Действия</th>
              </tr>
            </thead>
            <tbody>
              {trashedItems.map((item) => (
                <tr key={item.id}>
                  <td className="font-medium">{item.name}</td>
                  <td className="mono">{item.oem}</td>
                  <td>{item.warehouse}</td>
                  <td className="num mono">
                    {formatQty(item.stockQty)} {item.unit}
                  </td>
                  <td className="num mono">{formatMoney(item.salePrice)}</td>
                  <td className="num row-actions-cell">
                    <button
                      type="button"
                      className="btn-xs-outline"
                      onClick={() => onRestoreItem(item.id)}
                    >
                      Восстановить
                    </button>
                    <button
                      type="button"
                      className="icon-btn-sm danger"
                      title="Удалить навсегда"
                      onClick={() => onPermanentDeleteItem(item.id)}
                    >
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
              {trashedItems.length === 0 && (
                <tr>
                  <td colSpan={6} className="empty-table-cell">
                    Корзина пуста
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <div className="table-footer-bar">
            <span>Удалённых позиций: {trashedItems.length}</span>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {catModalOpen && (
        <div className="modal-backdrop" {...categoryGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) categoryGuard.close(); }}>
          <div className="modal-card settings-controls" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Новая категория склада</h2>
              <SettingsIconButton icon="close" label="Закрыть" onClick={categoryGuard.close} />
            </div>
            <div className="modal-body">
              <label className="field-label">
                Название категории
                <SettingsInput data-field="category"
                  type="text"
                  value={newCatName}
                  placeholder="Например: Подвеска и рулевое"
                  onChange={(e) => { setNewCatName(e.target.value); setCategorySaveError(''); }}
                />
              </label>
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={categoryGuard.close}>
                  Закрыть
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!categoryGuard.canSave}
                  onClick={() => void categoryGuard.save()}
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Receipt Modal */}
      {receiptModalOpen && (
        <div className="modal-backdrop" {...receiptGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) receiptGuard.close(); }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Новое поступление на склад</h2>
              <button type="button" className="modal-close" onClick={receiptGuard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', padding: '10px 12px', background: '#f8fafc', border: '1px solid var(--border)', borderRadius: 8, marginBottom: 12 }}>
                <label className="btn-outline btn-sm" style={{ cursor: 'pointer', margin: 0 }}>
                  + Загрузить из УПД XML
                  <input
                    type="file"
                    accept=".xml,text/xml,application/xml"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => handleLoadUpdXmlText(String(reader.result || ''));
                      reader.readAsText(file, 'utf-8');
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="btn-secondary btn-sm"
                  onClick={() => handleLoadUpdXmlText(DEMO_UPD_XML)}
                >
                  Загрузить демо-УПД XML
                </button>
                {updLines.length > 0 && (
                  <button
                    type="button"
                    className="btn-ghost-sm"
                    data-delete-action="WarehouseTab" onClick={() => void removeUpd({
  title: "Удалить загруженные строки УПД (" + updLines.length + ")?",
  name: "строки УПД",
  description: "Загруженные строки и выбранное сопоставление с товарами будут очищены. Складские остатки не изменятся.",
  remove: () => [],
})}
                  >
                    Сбросить УПД
                  </button>
                )}
              </div>

              {updMessage && (
                <div style={{ padding: '8px 12px', borderRadius: 8, background: '#eff6ff', color: '#1e40af', fontSize: 13, marginBottom: 12 }}>
                  {updMessage}
                </div>
              )}

              <div className="form-grid-2">
                <label className="field-label">
                  № накладной / УПД
                  <input type="text" value={rcptInvNum} placeholder="НК-2026/15" onChange={(e) => setRcptInvNum(e.target.value)} />
                </label>
                <label className="field-label">
                  Дата накладной
                  <RuDateInput data-field="date"  value={rcptInvDate} onChange={(e) => setRcptInvDate(e.target.value)} />
                </label>
              </div>
              <div className="form-grid-2">
                <label className="field-label">
                  Поставщик
                  <input type="text" value={rcptSupplier} onChange={(e) => setRcptSupplier(e.target.value)} />
                </label>
                <label className="checkbox-inline-field" style={{ alignSelf: 'end', paddingBottom: 8 }}>
                  <input type="checkbox" checked={rcptWithVat} onChange={(e) => setRcptWithVat(e.target.checked)} />
                  <span>Включая НДС (20%)</span>
                </label>
              </div>

              {updLines.length > 0 ? (
                <div style={{ marginTop: 8, overflowX: 'auto' }}>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Позиция из УПД → Товар склада</th>
                        <th>Склад</th>
                        <th style={{ textAlign: 'right' }}>Кол-во</th>
                        <th style={{ textAlign: 'right' }}>Цена (₽)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {updLines.map((ul, idx) => (
                        <tr key={idx}>
                          <td>
                            <div style={{ fontSize: 12, color: '#64748b' }}>{ul.name} ({ul.oem || '—'})</div>
                            <select data-field="upd"
                              value={ul.matchedItemId}
                              onChange={(e) =>
                                setUpdLines((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, matchedItemId: e.target.value } : row))
                                )
                              }
                            >
                              {activeItems.map((w) => (
                                <option key={w.id} value={w.id}>
                                  {w.name} ({w.oem})
                                </option>
                              ))}
                            </select>
                          </td>
                          <td>
                            <select
                              value={ul.warehouse}
                              onChange={(e) =>
                                setUpdLines((prev) =>
                                  prev.map((row, i) => (i === idx ? { ...row, warehouse: e.target.value } : row))
                                )
                              }
                            >
                              {warehouseNames.map((wn) => (
                                <option key={wn} value={wn}>{wn}</option>
                              ))}
                            </select>
                          </td>
                          <td className="tabular-nums" style={{ textAlign: 'right' }}>{ul.qty}</td>
                          <td className="tabular-nums" style={{ textAlign: 'right' }}>{formatMoney(ul.price)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <>
                  <div className="form-grid-2">
                    <label className="field-label">
                      Товар
                      <select data-field="item" value={rcptItemId} onChange={(e) => setRcptItemId(e.target.value)}>
                        {activeItems.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name} ({w.oem}) — {w.warehouse}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field-label">
                      Склад строки
                      <select value={rcptWarehouse} onChange={(e) => setRcptWarehouse(e.target.value)}>
                        {warehouseNames.map((wn) => (
                          <option key={wn} value={wn}>{wn}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="form-grid-2">
                    <label className="field-label">
                      Количество
                      <input data-field="qty" type="number" min={1} value={rcptQty} onChange={(e) => setRcptQty(e.target.value)} />
                    </label>
                    <label className="field-label">
                      Цена закупки (₽)
                      <input data-field="price" type="number" min={0} value={rcptPrice} placeholder="Текущая" onChange={(e) => setRcptPrice(e.target.value)} />
                    </label>
                  </div>
                </>
              )}
              <label className="field-label">
                Комментарий
                <input type="text" value={rcptComment} onChange={(e) => setRcptComment(e.target.value)} />
              </label>
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={receiptGuard.close}>
                  Закрыть
                </button>
                <button disabled={!receiptGuard.canSave}
                  type="button"
                  className="btn-primary"
                  onClick={() => void receiptGuard.save()}
                >
                  {updLines.length > 0 ? `Провести УПД (${updLines.length} поз.)` : 'Сохранить (FIFO-партия)'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Splus Multi-Line Adjustment (Корректировка № N) Modal */}
      {adjModalOpen && (
        <div className="modal-backdrop" {...adjGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) adjGuard.close(); }}>
          <div className="modal-card modal-xl" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Корректировка № {adjustments.length + 1}</h2>
              <button type="button" className="modal-close" onClick={adjGuard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid-3">
                <label className="field-label">
                  Склад
                  <select value={adjWarehouse} onChange={(e) => setAdjWarehouse(e.target.value)}>
                    {warehouseNames.map((wn) => (
                      <option key={wn} value={wn}>
                        {wn}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Контрагент / Основание
                  <input
                    type="text"
                    value={adjCounterparty}
                    onChange={(e) => setAdjCounterparty(e.target.value)}
                  />
                </label>
                <label className="checkbox-inline-field">
                  <input
                    type="checkbox"
                    checked={adjWithVat}
                    onChange={(e) => setAdjWithVat(e.target.checked)}
                  />
                  <span>Учитывать НДС</span>
                </label>
              </div>

              <div className="inline-add-row">
                <select data-field="lines"
                  className="post-select flex-1"
                  value={adjPickItemId}
                  onChange={(e) => setAdjPickItemId(e.target.value)}
                >
                  {activeItems
                    .filter((w) => w.warehouse === adjWarehouse)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.oem}) — по учёту: {formatQty(w.stockQty)} {w.unit}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    const item = activeItems.find((w) => w.id === adjPickItemId);
                    if (!item || adjLines.some((l) => l.itemId === item.id)) return;
                    setAdjLines([
                      ...adjLines,
                      { itemId: item.id, factQty: item.stockQty, price: item.purchasePrice, vatPct: 20 },
                    ]);
                  }}
                >
                  + Добавить товар
                </button>
              </div>

              <div className="data-table-wrap compact">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Наименование</th>
                      <th>ОЕМ</th>
                      <th className="num">По учету</th>
                      <th className="num">Факт</th>
                      <th className="num">Отклонение</th>
                      <th className="num">Цена</th>
                      <th className="num">НДС %</th>
                      <th className="num">НДС</th>
                      <th className="num">Сумма</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {adjLines.map((row) => {
                      const item = activeItems.find((w) => w.id === row.itemId);
                      if (!item) return null;
                      const calc = calcAdjustmentLine(item, row.factQty, row.price, adjWithVat, row.vatPct);
                      return (
                        <tr key={row.itemId}>
                          <td>{calc.name}</td>
                          <td className="mono">{calc.oem}</td>
                          <td className="num mono">{formatQty(calc.accountingQty)}</td>
                          <td className="num">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              className="cell-num-input"
                              value={row.factQty}
                              onChange={(e) =>
                                setAdjLines(
                                  adjLines.map((l) =>
                                    l.itemId === row.itemId
                                      ? { ...l, factQty: Number(e.target.value) }
                                      : l
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="num mono">
                            {calc.deviation > 0 ? '+' : ''}
                            {formatQty(calc.deviation)}
                          </td>
                          <td className="num">
                            <input
                              type="number"
                              min={0}
                              className="cell-num-input"
                              value={row.price}
                              onChange={(e) =>
                                setAdjLines(
                                  adjLines.map((l) =>
                                    l.itemId === row.itemId
                                      ? { ...l, price: Number(e.target.value) }
                                      : l
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="num mono">{calc.vatPct}%</td>
                          <td className="num mono">{formatMoney(calc.vatAmount)}</td>
                          <td className="num mono font-medium">{formatMoney(calc.total)}</td>
                          <td className="num">
                            <button
                              type="button"
                              className="icon-btn-sm danger"
                              data-delete-action="WarehouseTab" onClick={() => void removeAdjLine({
  title: "Удалить «" + item.name + "» из документа?",
  name: item.name,
  description: "Строка будет удалена из черновика складского документа. Остатки на складе пока не изменятся.",
  remove: (cur) => cur.filter((l) => l.itemId !== row.itemId),
})}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <label className="field-label">
                Комментарий
                <input
                  type="text"
                  value={adjReason}
                  onChange={(e) => setAdjReason(e.target.value)}
                />
              </label>
            </div>
            <div className="modal-footer">
              <span className="muted-cell">Остатки на складе обновятся по столбцу «Факт»</span>
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={adjGuard.close}>
                  Закрыть
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!adjGuard.canSave}
                  onClick={() => void adjGuard.save()}
                >
                  Сохранить и применить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Transfer Modal */}
      {trModalOpen && (
        <div className="modal-backdrop" {...trGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) trGuard.close(); }}>
          <div className="modal-card modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Новое перемещение между складами</h2>
              <button type="button" className="modal-close" onClick={trGuard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <div className="form-grid-2">
                <label className="field-label">
                  Склад источник
                  <select value={trFrom} onChange={(e) => setTrFrom(e.target.value)}>
                    {warehouseNames.map((wn) => (
                      <option key={wn} value={wn}>
                        {wn}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field-label">
                  Склад получатель
                  <select data-field="to" value={trTo} onChange={(e) => setTrTo(e.target.value)}>
                    {warehouseNames.map((wn) => (
                      <option key={wn} value={wn}>
                        {wn}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="inline-add-row">
                <select data-field="lines"
                  className="post-select flex-1"
                  value={trPickItemId}
                  onChange={(e) => setTrPickItemId(e.target.value)}
                >
                  {activeItems
                    .filter((w) => w.warehouse === trFrom && w.stockQty > 0)
                    .map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name} ({w.oem}) — доступно {formatQty(w.stockQty)} {w.unit}
                      </option>
                    ))}
                </select>
                <button
                  type="button"
                  className="btn-outline"
                  onClick={() => {
                    if (!trPickItemId || trLines.some((l) => l.itemId === trPickItemId)) return;
                    setTrLines([...trLines, { itemId: trPickItemId, qty: 1 }]);
                  }}
                >
                  + Добавить товар
                </button>
              </div>
              <div className="data-table-wrap compact">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Наименование</th>
                      <th>OEM</th>
                      <th className="num">Кол-во к перемещению</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {trLines.map((row) => {
                      const item = activeItems.find((w) => w.id === row.itemId);
                      if (!item) return null;
                      return (
                        <tr key={row.itemId}>
                          <td>{item.name}</td>
                          <td className="mono">{item.oem}</td>
                          <td className="num">
                            <input
                              type="number"
                              min={0.1}
                              max={item.stockQty}
                              step="any"
                              className="cell-num-input"
                              value={row.qty}
                              onChange={(e) =>
                                setTrLines(
                                  trLines.map((l) =>
                                    l.itemId === row.itemId
                                      ? { ...l, qty: Number(e.target.value) }
                                      : l
                                  )
                                )
                              }
                            />
                          </td>
                          <td className="num">
                            <button
                              type="button"
                              className="icon-btn-sm danger"
                              data-delete-action="WarehouseTab" onClick={() => void removeTrLine({
  title: "Удалить «" + item.name + "» из перемещения?",
  name: item.name,
  description: "Строка будет удалена из черновика перемещения. Остатки на складах пока не изменятся.",
  remove: (cur) => cur.filter((l) => l.itemId !== row.itemId),
})}
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <label className="field-label">
                Комментарий
                <input
                  type="text"
                  value={trComment}
                  placeholder="Например: на пост №1 для ремонта ДВС"
                  onChange={(e) => setTrComment(e.target.value)}
                />
              </label>
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={trGuard.close}>
                  Закрыть
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={!trGuard.canSave}
                  onClick={() => void trGuard.save()}
                >
                  Переместить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Supplier Order Modal */}
      {soModalOpen && (
        <div className="modal-backdrop" {...soGuard.rootProps} onClick={(e) => { if (e.target === e.currentTarget) soGuard.close(); }}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Новый заказ поставщику</h2>
              <button type="button" className="modal-close" onClick={soGuard.close}>
                ✕
              </button>
            </div>
            <div className="modal-body">
              <label className="field-label">
                Товар
                <select data-field="item" value={soItemId} onChange={(e) => setSoItemId(e.target.value)}>
                  {activeItems.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name} ({w.oem})
                    </option>
                  ))}
                </select>
              </label>
              <div className="form-grid-2">
                <label className="field-label">
                  Количество
                  <input data-field="qty" type="number" min={1} value={soQty} onChange={(e) => setSoQty(e.target.value)} />
                </label>
                <label className="field-label">
                  Поставщик
                  <input data-field="supplier" type="text" value={soSupplier} onChange={(e) => setSoSupplier(e.target.value)} />
                </label>
              </div>
            </div>
            <div className="modal-footer">
              <span />
              <div className="modal-footer-btns">
                <button type="button" className="btn-outline" onClick={soGuard.close}>
                  Закрыть
                </button>
                <button disabled={!soGuard.canSave}
                  type="button"
                  className="btn-primary"
                  onClick={() => void soGuard.save()}
                >
                  Сохранить
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {editingItem && (
        <WarehouseItemModal
          open={Boolean(editingItem)}
          item={editingItem}
          isNew={isNewItem}
          stockLots={stockLots}
          settings={settings}
          onClose={() => setEditingItem(null)}
          onSave={(saved) => {
            onSaveItem(saved, isNewItem);
            setEditingItem(null);
          }}
          onDelete={(id) => {
            void Promise.resolve(onDeleteItem(id)).then((deleted) => {
              if (deleted !== false) setEditingItem(null);
            });
          }}
        />
      )}
    </div>
  );
};
