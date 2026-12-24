import React, { useState, useEffect, useMemo } from 'react';
import {
  Booking,
  CalendarView,
  ClientRecord,
  CrmState,
  END_HOUR,
  NavTab,
  CrmSettings,
  START_HOUR,
  ServiceItem,
  StatusId,
  getStatusMeta,
  WarehouseItem,
  WorkOrder,
  addDays,
  formatDateISO,
  formatDayTitle,
  formatMin,
  formatMonthTitle,
  formatWeekTitle,
  getWeekStart,
  makeId,
  parseDateISO,
  parseTimeToMin,
} from './types';
import { buildDemoState } from './demoData';
import {
  applyStockAdjustment,
  applyStockReceipt,
  applyWorkOrderStockDelta,
  revertWorkOrderStock,
} from './logic/inventory';
import { mergeServices } from './logic/linking';
import { duplicateWorkOrder } from './logic/orders';
import { loadStateFromStorage, saveStateToStorage } from './logic/storage';
import {
  CalendarIcon,
  ClientsIcon,
  MenuIcon,
  OrdersIcon,
  ReportsIcon,
  SearchIcon,
  ServicesIcon,
  StaffIcon,
  TruckLogoIcon,
  WarehouseIcon,
} from './components/Icons';
import { BookingModal } from './components/BookingModal';
import { WorkOrderModal } from './components/WorkOrderModal';
import { WarehouseTab } from './components/WarehouseTab';
import { ServicesTab } from './components/ServicesTab';
import { ReportsTab } from './components/ReportsTab';
import { ClientsTab, StaffTab } from './components/OrdersClientsStaffTabs';
import { OrdersTab } from './components/OrdersTab';
import { OrderSettingsModal } from './components/OrderSettingsModal';
import { BackupModal } from './components/BackupModal';

const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);
const TOTAL_MINS = (END_HOUR - START_HOUR) * 60;
const WEEKDAYS_SHORT = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];

const NAV_ITEMS: { id: NavTab; label: string; icon: React.FC<{ active?: boolean }> }[] = [
  { id: 'calendar', label: 'Календарь', icon: CalendarIcon },
  { id: 'orders', label: 'Заказ-наряды', icon: OrdersIcon },
  { id: 'warehouse', label: 'Склад', icon: WarehouseIcon },
  { id: 'services', label: 'Услуги', icon: ServicesIcon },
  { id: 'clients', label: 'Клиенты', icon: ClientsIcon },
  { id: 'staff', label: 'Сотрудники', icon: StaffIcon },
  { id: 'reports', label: 'Отчёты', icon: ReportsIcon },
];

function getMonthGrid(anchorISO: string): { date: string; inMonth: boolean; dayNum: number }[] {
  const d = parseDateISO(anchorISO);
  const year = d.getFullYear();
  const month = d.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - startOffset);
  const cells: { date: string; inMonth: boolean; dayNum: number }[] = [];
  for (let i = 0; i < 42; i++) {
    const cur = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
    cells.push({
      date: formatDateISO(cur),
      inMonth: cur.getMonth() === month,
      dayNum: cur.getDate(),
    });
  }
  return cells;
}

interface FreeSlot {
  startMin: number;
  endMin: number;
}

function computeFreeSlots(dayBookings: Booking[]): FreeSlot[] {
  const sorted = [...dayBookings].sort((a, b) => a.startMin - b.startMin);
  const slots: FreeSlot[] = [];
  let cursor = 9 * 60;
  if (sorted.length === 0) {
    return [
      { startMin: 9 * 60, endMin: 12 * 60 },
      { startMin: 13 * 60, endMin: 16 * 60 },
      { startMin: 16 * 60, endMin: 19 * 60 },
    ];
  }
  if (sorted[0].startMin > 8 * 60 + 30) {
    slots.push({ startMin: 8 * 60, endMin: sorted[0].startMin });
  }
  cursor = sorted[0].endMin;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].startMin - cursor >= 30) {
      slots.push({ startMin: cursor, endMin: sorted[i].startMin });
    }
    cursor = Math.max(cursor, sorted[i].endMin);
  }
  if (20 * 60 - cursor >= 30) {
    slots.push({ startMin: cursor, endMin: 20 * 60 });
  }
  return slots;
}

function nextOrderNumber(orders: WorkOrder[]): string {
  const maxNum = orders.reduce((m, o) => {
    const n = parseInt(o.number.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 40004);
  return String(maxNum + 1);
}

export const App: React.FC = () => {
  const todayISO = useMemo(() => formatDateISO(new Date()), []);
  const [crm, setCrm] = useState<CrmState>(() => loadStateFromStorage(buildDemoState));
  const [activeTab, setActiveTab] = useState<NavTab>('calendar');
  const [view, setView] = useState<CalendarView>('day');
  const [currentDate, setCurrentDate] = useState<string>(todayISO);
  const [search, setSearch] = useState('');
  const [postFilter, setPostFilter] = useState<number>(0);
  const [statusFilter, setStatusFilter] = useState<StatusId | 'all'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Drag & drop state
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  // Toast notification
  const [toast, setToast] = useState<string | null>(null);

  // Booking Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [modalInitial, setModalInitial] = useState<Partial<Booking>>({});

  // WorkOrder Modal state
  const [woModalOpen, setWoModalOpen] = useState(false);
  const [editingWorkOrder, setEditingWorkOrder] = useState<WorkOrder | null>(null);

  // Backup Modal state
  const [backupOpen, setBackupOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  // Current time clock
  const [nowMin, setNowMin] = useState<number>(() => {
    const n = new Date();
    return n.getHours() * 60 + n.getMinutes();
  });

  useEffect(() => {
    const t = setInterval(() => {
      const n = new Date();
      setNowMin(n.getHours() * 60 + n.getMinutes());
    }, 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    saveStateToStorage(crm);
  }, [crm]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const bookings = crm.bookings;

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bookings.filter((b) => {
      if (postFilter !== 0 && b.postId !== postFilter) return false;
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (q) {
        const hay = `${b.vehicle} ${b.plate} ${b.client} ${b.work} ${b.orderNumber}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, postFilter, statusFilter, search]);

  const activePosts = crm.settings.posts;
  const activeStatuses = crm.settings.statuses;
  const visiblePosts = useMemo(
    () => (postFilter === 0 ? activePosts : activePosts.filter((p) => p.id === postFilter)),
    [postFilter, activePosts]
  );

  // Navigation dates
  const goPrev = () => {
    if (view === 'day') setCurrentDate((d) => addDays(d, -1));
    else if (view === 'week') setCurrentDate((d) => addDays(d, -7));
    else {
      const dt = parseDateISO(currentDate);
      dt.setMonth(dt.getMonth() - 1);
      setCurrentDate(formatDateISO(dt));
    }
  };

  const goNext = () => {
    if (view === 'day') setCurrentDate((d) => addDays(d, 1));
    else if (view === 'week') setCurrentDate((d) => addDays(d, 7));
    else {
      const dt = parseDateISO(currentDate);
      dt.setMonth(dt.getMonth() + 1);
      setCurrentDate(formatDateISO(dt));
    }
  };

  const goToday = () => setCurrentDate(todayISO);

  const openCreate = (preset?: Partial<Booking>) => {
    setModalMode('create');
    setModalInitial({
      postId: (postFilter || 1) ,
      date: currentDate,
      startMin: 10 * 60,
      endMin: 12 * 60,
      status: 'booked',
      ...preset,
    });
    setModalOpen(true);
  };

  const openEdit = (b: Booking) => {
    setModalMode('edit');
    setModalInitial(b);
    setModalOpen(true);
  };

  const openNewWorkOrder = (preset?: Partial<WorkOrder>) => {
    const num = nextOrderNumber(crm.workOrders);
    const wo: WorkOrder = {
      id: makeId('wo'),
      number: num,
      status: 'booked',
      startDateTime: `${currentDate}T10:00`,
      endDateTime: `${currentDate}T12:00`,
      complexity: '',
      postId: (postFilter || 1) ,
      clientName: '',
      clientPhone: '',
      vehicleModel: '',
      vehiclePlate: '',
      vehicleVin: '',
      mileage: 0,
      serviceDiscountPct: 0,
      productDiscountPct: 0,
      paidAmount: 0,
      services: [],
      products: [],
      recommendations: [],
      tasks: [],
      comment: '',
      deductedItems: {},
      ...preset,
    };
    setEditingWorkOrder(wo);
    setWoModalOpen(true);
  };

  const openWorkOrderFromBooking = (b: Booking) => {
    setModalOpen(false);
    const existing = b.workOrderId
      ? crm.workOrders.find((w) => w.id === b.workOrderId)
      : crm.workOrders.find((w) => w.bookingId === b.id);
    if (existing) {
      setEditingWorkOrder(existing);
      setWoModalOpen(true);
      return;
    }
    // Convert booking into a new linked WorkOrder
    openNewWorkOrder({
      number: b.orderNumber || nextOrderNumber(crm.workOrders),
      bookingId: b.id,
      status: b.status,
      startDateTime: `${b.date}T${formatMin(b.startMin)}`,
      endDateTime: `${b.date}T${formatMin(b.endMin)}`,
      postId: b.postId,
      clientName: b.client,
      clientPhone: b.phone,
      vehicleModel: b.vehicle,
      vehiclePlate: b.plate,
      comment: b.work + (b.notes ? ` — ${b.notes}` : ''),
    });
  };

  const handleSaveWorkOrder = (draft: WorkOrder) => {
    setCrm((prev) => {
      const existing = prev.workOrders.find((w) => w.id === draft.id);
      const prevDeducted = existing?.deductedItems ?? {};
      const deltaRes = applyWorkOrderStockDelta(prev.warehouse, prevDeducted, draft);

      const savedOrder: WorkOrder = {
        ...draft,
        deductedItems: deltaRes.deductedItems,
      };

      const nextWorkOrders = existing
        ? prev.workOrders.map((w) => (w.id === savedOrder.id ? savedOrder : w))
        : [savedOrder, ...prev.workOrders];

      // Sync linked calendar booking if present, or create one if none
      const startDate = savedOrder.startDateTime.slice(0, 10) || todayISO;
      const startMin = parseTimeToMin(savedOrder.startDateTime.slice(11, 16) || '10:00');
      const endMin = Math.max(
        startMin + 60,
        parseTimeToMin(savedOrder.endDateTime.slice(11, 16) || '12:00')
      );
      const post = prev.settings.posts.find((p) => p.id === savedOrder.postId) ?? prev.settings.posts[0];
      const workTitle =
        savedOrder.services.map((s) => s.name).join(', ') ||
        savedOrder.comment ||
        'Заказ-наряд';

      let nextBookings = prev.bookings;
      const linkedIdx = prev.bookings.findIndex(
        (b) => b.id === savedOrder.bookingId || b.workOrderId === savedOrder.id
      );

      if (linkedIdx >= 0) {
        nextBookings = prev.bookings.map((b, i) =>
          i === linkedIdx
            ? {
                ...b,
                orderNumber: savedOrder.number,
                workOrderId: savedOrder.id,
                postId: savedOrder.postId,
                date: startDate,
                startMin,
                endMin,
                vehicle: savedOrder.vehicleModel || b.vehicle,
                plate: savedOrder.vehiclePlate || b.plate,
                client: savedOrder.clientName || b.client,
                phone: savedOrder.clientPhone || b.phone,
                work: workTitle,
                status: savedOrder.status,
                master: post.master,
              }
            : b
        );
      } else {
        const newBk: Booking = {
          id: savedOrder.bookingId ?? makeId('bk'),
          orderNumber: savedOrder.number,
          workOrderId: savedOrder.id,
          postId: savedOrder.postId,
          date: startDate,
          startMin,
          endMin,
          vehicle: savedOrder.vehicleModel || 'Автомобиль ГАЗ',
          plate: savedOrder.vehiclePlate || 'Б/Н',
          client: savedOrder.clientName || 'Клиент',
          phone: savedOrder.clientPhone || '',
          work: workTitle,
          status: savedOrder.status,
          master: post.master,
        };
        savedOrder.bookingId = newBk.id;
        nextBookings = [...prev.bookings, newBk];
      }

      if (deltaRes.changes.length > 0) {
        showToast(
          `Наряд №${savedOrder.number} сохранён · склад обновлён (${deltaRes.changes.length} поз.)`
        );
      } else {
        showToast(`Наряд №${savedOrder.number} сохранён`);
      }

      return {
        ...prev,
        warehouse: deltaRes.warehouse,
        workOrders: nextWorkOrders,
        bookings: nextBookings,
      };
    });
    setWoModalOpen(false);
    setEditingWorkOrder(null);
  };

  const handleDuplicateWorkOrder = (source: WorkOrder) => {
    let created: WorkOrder | null = null;
    setCrm((prev) => {
      const nextNum = nextOrderNumber(prev.workOrders);
      created = duplicateWorkOrder(source, nextNum);
      return {
        ...prev,
        workOrders: [created, ...prev.workOrders],
      };
    });
    if (created) {
      showToast(`Создана копия заказ-наряда №${(created as WorkOrder).number}`);
    }
  };

  const handleChangeWorkOrderStatus = (orderId: string, nextStatus: StatusId) => {
    setCrm((prev) => {
      const target = prev.workOrders.find((w) => w.id === orderId);
      if (!target || target.status === nextStatus) return prev;
      const updatedDraft: WorkOrder = { ...target, status: nextStatus };
      const deltaRes = applyWorkOrderStockDelta(
        prev.warehouse,
        target.deductedItems ?? {},
        updatedDraft
      );
      const savedOrder: WorkOrder = {
        ...updatedDraft,
        deductedItems: deltaRes.deductedItems,
      };
      return {
        ...prev,
        warehouse: deltaRes.warehouse,
        workOrders: prev.workOrders.map((w) => (w.id === orderId ? savedOrder : w)),
        bookings: prev.bookings.map((b) =>
          b.workOrderId === orderId || b.id === target.bookingId
            ? { ...b, status: nextStatus }
            : b
        ),
      };
    });
    const st = getStatusMeta(activeStatuses, nextStatus);
    showToast(`Статус изменён: ${st.shortLabel}`);
  };

  const handleUpdateSettings = (nextSettings: CrmSettings) => {
    setCrm((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
  };

  const handleAddVehicleToFirstClient = (
    model: string,
    plate: string,
    vin: string,
    year: string
  ) => {
    setCrm((prev) => {
      if (prev.clients.length === 0) return prev;
      const first = prev.clients[0];
      const nextClient: ClientRecord = {
        ...first,
        vehicles: [
          ...first.vehicles,
          { id: makeId('veh'), model, plate, vin, mileage: 0, year },
        ],
      };
      return {
        ...prev,
        clients: [nextClient, ...prev.clients.slice(1)],
      };
    });
    showToast(`Автомобиль ${model} (${plate}) добавлен в базу`);
  };

  const handleDeleteWorkOrder = (orderId: string) => {
    setCrm((prev) => {
      const target = prev.workOrders.find((w) => w.id === orderId);
      if (!target) return prev;
      const restoredWarehouse = revertWorkOrderStock(prev.warehouse, target);
      return {
        ...prev,
        warehouse: restoredWarehouse,
        workOrders: prev.workOrders.filter((w) => w.id !== orderId),
        bookings: prev.bookings.filter(
          (b) => b.workOrderId !== orderId && b.id !== target.bookingId
        ),
      };
    });
    setWoModalOpen(false);
    setEditingWorkOrder(null);
    showToast('Заказ-наряд удалён, списанные товары возвращены на склад');
  };

  const handleSaveBooking = (data: Omit<Booking, 'id'> & { id?: string }) => {
    setCrm((prev) => {
      if (data.id) {
        return {
          ...prev,
          bookings: prev.bookings.map((b) => (b.id === data.id ? { ...b, ...data, id: b.id } : b)),
        };
      }
      const newBooking: Booking = {
        ...data,
        id: makeId('bk'),
      };
      return {
        ...prev,
        bookings: [...prev.bookings, newBooking],
      };
    });
    setModalOpen(false);
    showToast(data.id ? 'Запись обновлена' : `Создана запись №${data.orderNumber}`);
  };

  const handleDeleteBooking = (id: string) => {
    setCrm((prev) => ({
      ...prev,
      bookings: prev.bookings.filter((b) => b.id !== id),
    }));
    setModalOpen(false);
    showToast('Запись удалена');
  };

  // Warehouse handlers
  const handleSaveWarehouseItem = (item: WarehouseItem, isNew: boolean) => {
    setCrm((prev) => ({
      ...prev,
      warehouse: isNew
        ? [item, ...prev.warehouse]
        : prev.warehouse.map((w) => (w.id === item.id ? item : w)),
    }));
    showToast(isNew ? `Добавлен товар «${item.name}»` : `Товар «${item.name}» обновлён`);
  };

  const handleDeleteWarehouseItem = (itemId: string) => {
    setCrm((prev) => ({
      ...prev,
      warehouse: prev.warehouse.filter((w) => w.id !== itemId),
    }));
    showToast('Позиция удалена со склада');
  };

  const handleAddReceipt = (input: {
    itemId: string;
    qty: number;
    purchasePrice: number;
    supplier: string;
    comment: string;
  }) => {
    setCrm((prev) => {
      const res = applyStockReceipt(prev.warehouse, prev.receipts, input);
      if (!res.receipt) return prev;
      showToast(`Оприходовано +${res.receipt.qty} («${res.receipt.itemName}»)`);
      return { ...prev, warehouse: res.warehouse, receipts: res.receipts };
    });
  };

  const handleAddAdjustment = (input: { itemId: string; newQty: number; reason: string }) => {
    setCrm((prev) => {
      const res = applyStockAdjustment(prev.warehouse, prev.adjustments, input);
      if (!res.adjustment) return prev;
      showToast(`Остаток «${res.adjustment.itemName}» скорректирован до ${res.adjustment.newQty}`);
      return { ...prev, warehouse: res.warehouse, adjustments: res.adjustments };
    });
  };

  const handleCreateSupplierOrder = (item: WarehouseItem, qty: number, supplier: string) => {
    setCrm((prev) => ({
      ...prev,
      supplierOrders: [
        {
          id: makeId('so'),
          date: new Date().toISOString().slice(0, 16).replace('T', ' '),
          itemId: item.id,
          itemName: item.name,
          oem: item.oem,
          unit: item.unit,
          qty,
          purchasePrice: item.purchasePrice,
          supplier,
          status: 'ordered',
        },
        ...prev.supplierOrders,
      ],
    }));
    showToast(`Создан заказ поставщику: ${item.name} (${qty} ${item.unit})`);
  };

  const handleReceiveSupplierOrder = (orderId: string) => {
    setCrm((prev) => {
      const so = prev.supplierOrders.find((x) => x.id === orderId);
      if (!so || so.status === 'received') return prev;
      const rcpt = applyStockReceipt(prev.warehouse, prev.receipts, {
        itemId: so.itemId,
        qty: so.qty,
        purchasePrice: so.purchasePrice,
        supplier: so.supplier,
        comment: `Приёмка по заказу поставщику`,
      });
      showToast(`Принято на склад: ${so.itemName} (+${so.qty} ${so.unit})`);
      return {
        ...prev,
        warehouse: rcpt.warehouse,
        receipts: rcpt.receipts,
        supplierOrders: prev.supplierOrders.map((x) =>
          x.id === orderId ? { ...x, status: 'received' } : x
        ),
      };
    });
  };

  // Service handlers
  const handleSaveService = (svc: ServiceItem, isNew: boolean) => {
    setCrm((prev) => ({
      ...prev,
      services: isNew
        ? [svc, ...prev.services]
        : prev.services.map((s) => (s.id === svc.id ? svc : s)),
    }));
    showToast(isNew ? `Добавлена услуга «${svc.name}»` : `Услуга «${svc.name}» сохранена`);
  };

  const handleDeleteService = (serviceId: string) => {
    setCrm((prev) => ({
      ...prev,
      services: prev.services.filter((s) => s.id !== serviceId),
    }));
    showToast('Услуга удалена');
  };

  const handleMergeServices = (sourceId: string, targetId: string) => {
    setCrm((prev) => {
      const merged = mergeServices(prev.services, prev.workOrders, sourceId, targetId);
      return { ...prev, services: merged.services, workOrders: merged.workOrders };
    });
    showToast('Услуги объединены, все связи перенесены');
  };

  // Client handler
  const handleAddClient = (client: ClientRecord) => {
    setCrm((prev) => ({
      ...prev,
      clients: [client, ...prev.clients],
    }));
    showToast(`Клиент «${client.name}» добавлен`);
  };

  const handleResetDemo = () => {
    const fresh = buildDemoState();
    setCrm(fresh);
    setCurrentDate(todayISO);
    setSearch('');
    setPostFilter(0);
    setStatusFilter('all');
    showToast('Демо-данные сброшены к эталонному набору');
  };

  // Drag & Drop handlers on Desktop Day Grid
  const handleDropOnCell = (postId: number, slotStartMin: number) => {
    if (!draggingId) return;
    setCrm((prev) => ({
      ...prev,
      bookings: prev.bookings.map((b) => {
        if (b.id !== draggingId) return b;
        const duration = Math.max(30, b.endMin - b.startMin);
        const clampedStart = Math.max(
          START_HOUR * 60,
          Math.min(END_HOUR * 60 - duration, slotStartMin)
        );
        const newEnd = clampedStart + duration;
        showToast(`Перенесено: Пост №${postId}, ${formatMin(clampedStart)}–${formatMin(newEnd)}`);
        return {
          ...b,
          postId,
          date: currentDate,
          startMin: clampedStart,
          endMin: newEnd,
          master: prev.settings.posts.find((p) => p.id === postId)?.master || b.master,
        };
      }),
    }));
    setDraggingId(null);
    setDragOverKey(null);
  };

  const dateTitle =
    view === 'day'
      ? formatDayTitle(currentDate)
      : view === 'week'
      ? formatWeekTitle(currentDate)
      : formatMonthTitle(currentDate);

  const showNowLine =
    currentDate === todayISO && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60;
  const nowLinePct = ((nowMin - START_HOUR * 60) / TOTAL_MINS) * 100;

  const weekStartISO = getWeekStart(currentDate);
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStartISO, i)),
    [weekStartISO]
  );

  const monthCells = useMemo(() => getMonthGrid(currentDate), [currentDate]);

  return (
    <div className="app-shell">
      {/* Top Dark Header */}
      <header className="topbar no-print">
        <div className="topbar-left">
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Меню"
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            <MenuIcon />
          </button>
          <div className="brand" onClick={() => setActiveTab('calendar')}>
            <span className="brand-badge">
              <TruckLogoIcon />
            </span>
            <span className="brand-name">ГАЗ-Сервис №1</span>
          </div>
          <nav className="topbar-nav" aria-label="Основное меню">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`topbar-link ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="topbar-right">
          <span className="local-mode-pill" title="Работает локально в браузере без зависимости от интернета">
            <span className="local-dot" />
            Локальный режим · данные на устройстве
          </span>
          <button
            type="button"
            className="topbar-backup-btn"
            onClick={() => setBackupOpen(true)}
          >
            Данные и бэкап
          </button>
        </div>
      </header>

      {/* Mobile slide-over drawer */}
      {mobileMenuOpen && (
        <div className="mobile-drawer-backdrop" onClick={() => setMobileMenuOpen(false)}>
          <div className="mobile-drawer" onClick={(e) => e.stopPropagation()}>
            <div className="mobile-drawer-head">
              <span className="brand-name-dark">ГАЗ-Сервис №1</span>
              <button type="button" className="modal-close" onClick={() => setMobileMenuOpen(false)}>
                ✕
              </button>
            </div>
            <div className="mobile-drawer-links">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`drawer-item ${active ? 'active' : ''}`}
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                  >
                    <Icon active={active} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className="drawer-item"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setBackupOpen(true);
                }}
              >
                <span>Данные и бэкап (JSON)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="app-body">
        {/* Desktop Left Sidebar */}
        <aside className="sidebar no-print" aria-label="Боковая панель">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`sidebar-item ${active ? 'active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon active={active} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Content */}
        <main className="main-content">
          {activeTab === 'orders' && (
            <OrdersTab
              workOrders={crm.workOrders}
              staff={crm.staff}
              settings={crm.settings}
              onCreateWorkOrder={() => openNewWorkOrder()}
              onOpenWorkOrder={(wo) => {
                setEditingWorkOrder(wo);
                setWoModalOpen(true);
              }}
              onDuplicateWorkOrder={handleDuplicateWorkOrder}
              onDeleteWorkOrder={handleDeleteWorkOrder}
              onChangeWorkOrderStatus={handleChangeWorkOrderStatus}
              onOpenSettings={() => setSettingsModalOpen(true)}
            />
          )}

          {activeTab === 'warehouse' && (
            <WarehouseTab
              warehouse={crm.warehouse}
              workOrders={crm.workOrders}
              receipts={crm.receipts}
              adjustments={crm.adjustments}
              supplierOrders={crm.supplierOrders}
              onSaveItem={handleSaveWarehouseItem}
              onDeleteItem={handleDeleteWarehouseItem}
              onAddReceipt={handleAddReceipt}
              onAddAdjustment={handleAddAdjustment}
              onCreateSupplierOrder={handleCreateSupplierOrder}
              onReceiveSupplierOrder={handleReceiveSupplierOrder}
            />
          )}

          {activeTab === 'services' && (
            <ServicesTab
              services={crm.services}
              warehouse={crm.warehouse}
              onSaveService={handleSaveService}
              onDeleteService={handleDeleteService}
              onMergeServices={handleMergeServices}
            />
          )}

          {activeTab === 'clients' && (
            <ClientsTab
              clients={crm.clients}
              workOrders={crm.workOrders}
              onAddClient={handleAddClient}
              onCreateWorkOrderForClient={(c, v) =>
                openNewWorkOrder({
                  clientId: c.id,
                  clientName: c.name,
                  clientPhone: c.phone,
                  vehicleId: v.id,
                  vehicleModel: v.model,
                  vehiclePlate: v.plate,
                  vehicleVin: v.vin,
                  mileage: v.mileage,
                })
              }
            />
          )}

          {activeTab === 'staff' && (
            <StaffTab staff={crm.staff} workOrders={crm.workOrders} />
          )}

          {activeTab === 'reports' && (
            <ReportsTab
              warehouse={crm.warehouse}
              workOrders={crm.workOrders}
              onOpenWorkOrder={(wo) => {
                setEditingWorkOrder(wo);
                setWoModalOpen(true);
              }}
              onCreateSupplierOrder={handleCreateSupplierOrder}
            />
          )}

          {activeTab === 'calendar' && (
            <div className="calendar-page">
              {/* Row 1: Date nav & View Switcher */}
              <div className="toolbar-row1">
                <div className="date-nav-group">
                  <button type="button" className="btn-outline" onClick={goToday}>
                    Сегодня
                  </button>
                  <div className="arrow-group">
                    <button type="button" className="btn-outline arrow-btn" onClick={goPrev} aria-label="Назад">
                      ‹
                    </button>
                    <button type="button" className="btn-outline arrow-btn" onClick={goNext} aria-label="Вперёд">
                      ›
                    </button>
                  </div>
                </div>

                <h1 className="date-title">{dateTitle}</h1>

                <div className="view-switcher">
                  {(
                    [
                      { id: 'day', label: 'День' },
                      { id: 'week', label: 'Неделя' },
                      { id: 'month', label: 'Месяц' },
                    ] as const
                  ).map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      className={`view-btn ${view === v.id ? 'active' : ''}`}
                      onClick={() => setView(v.id)}
                    >
                      {v.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Row 2: Search, Post Filter, Actions */}
              <div className="toolbar-row2">
                <div className="filters-left">
                  <div className="search-box">
                    <SearchIcon />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Авто или госномер"
                      aria-label="Поиск по авто или госномеру"
                    />
                    {search && (
                      <button
                        type="button"
                        className="search-clear"
                        onClick={() => setSearch('')}
                        aria-label="Очистить"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <select
                    className="post-select desktop-only"
                    value={postFilter}
                    onChange={(e) => setPostFilter(Number(e.target.value))}
                    aria-label="Фильтр по посту"
                  >
                    <option value={0}>Все посты</option>
                    {activePosts.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  <select
                    className="status-select mobile-only"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as StatusId | 'all')}
                    aria-label="Фильтр по статусу"
                  >
                    <option value="all">Все статусы</option>
                    {activeStatuses.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="actions-right">
                  <button
                    type="button"
                    className="btn-success"
                    onClick={() => openNewWorkOrder()}
                  >
                    + Заказ-наряд
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => openCreate()}
                  >
                    + Запись на пост
                  </button>
                </div>
              </div>


              {/* Mobile Post Filter Tabs */}
              <div className="mobile-post-tabs mobile-only">
                <button
                  type="button"
                  className={`mpost-tab ${postFilter === 0 ? 'active' : ''}`}
                  onClick={() => setPostFilter(0)}
                >
                  Все посты
                </button>
                {activePosts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`mpost-tab ${postFilter === p.id ? 'active' : ''}`}
                    onClick={() => setPostFilter(p.id)}
                  >
                    {p.name}
                  </button>
                ))}
              </div>

              {/* Desktop Status Filter Pills */}
              <div className="status-pills desktop-only">
                <button
                  type="button"
                  className={`pill pill-all ${statusFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setStatusFilter('all')}
                >
                  Все
                </button>
                {activeStatuses.map((s) => {
                  const active = statusFilter === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className={`pill ${active ? 'selected' : ''}`}
                      style={{
                        backgroundColor: s.color,
                        opacity: statusFilter === 'all' || active ? 1 : 0.45,
                      }}
                      onClick={() => setStatusFilter(active ? 'all' : s.id)}
                    >
                      <span className="pill-dot" />
                      {s.label}
                    </button>
                  );
                })}
              </div>

              {/* Hint Row (Desktop) */}
              <div className="hint-row desktop-only">
                <span>
                  {view === 'day'
                    ? 'Пустая клетка — новая запись. Карточку можно перетащить на другой пост или время.'
                    : 'Нажмите день или цветную полоску записи.'}
                </span>
                <span>Показано: {filteredBookings.length}</span>
              </div>

              {/* === DESKTOP DAY VIEW === */}
              {view === 'day' && (
                <>
                  <div className="day-grid-wrap desktop-only">
                    <div className="day-grid">
                      {/* Header row */}
                      <div className="day-grid-header">
                        <div className="post-col-head">Посты</div>
                        <div className="hours-head-track">
                          {HOURS.map((h) => (
                            <div key={h} className="hour-head-cell">
                              {h}
                            </div>
                          ))}
                          {showNowLine && (
                            <div className="now-badge" style={{ left: `${nowLinePct}%` }}>
                              {formatMin(nowMin)}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Post rows */}
                      <div className="day-grid-body">
                        {visiblePosts.map((post) => {
                          const rowBookings = filteredBookings.filter(
                            (b) => b.date === currentDate && b.postId === post.id
                          );
                          return (
                            <div key={post.id} className="day-post-row">
                              <div className="post-col-label">{post.name}</div>
                              <div className="post-timeline">
                                {/* 32 half-hour cells (8:00..24:00) */}
                                <div className="timeline-cells">
                                  {HOURS.map((h) =>
                                    [0, 30].map((half) => {
                                      const slotMin = h * 60 + half;
                                      const key = `${post.id}-${slotMin}`;
                                      return (
                                        <div
                                          key={key}
                                          className={`half-cell ${half === 0 ? 'hour-start' : ''} ${
                                            dragOverKey === key ? 'drag-over' : ''
                                          }`}
                                          title={`Создать запись на ${post.name} в ${formatMin(slotMin)}`}
                                          onClick={() =>
                                            openCreate({
                                              postId: post.id,
                                              date: currentDate,
                                              startMin: slotMin,
                                              endMin: Math.min(END_HOUR * 60, slotMin + 120),
                                            })
                                          }
                                          onDragOver={(e) => {
                                            e.preventDefault();
                                            if (dragOverKey !== key) setDragOverKey(key);
                                          }}
                                          onDragLeave={() => {
                                            if (dragOverKey === key) setDragOverKey(null);
                                          }}
                                          onDrop={(e) => {
                                            e.preventDefault();
                                            handleDropOnCell(post.id, slotMin);
                                          }}
                                        />
                                      );
                                    })
                                  )}
                                </div>

                                {/* Now vertical red line */}
                                {showNowLine && (
                                  <div className="now-line" style={{ left: `${nowLinePct}%` }} />
                                )}

                                {/* Booking cards */}
                                {rowBookings.map((b) => {
                                  const leftPct = ((b.startMin - START_HOUR * 60) / TOTAL_MINS) * 100;
                                  const widthPct = ((b.endMin - b.startMin) / TOTAL_MINS) * 100;
                                  const st = getStatusMeta(activeStatuses, b.status);
                                  return (
                                    <div
                                      key={b.id}
                                      draggable
                                      onDragStart={(e) => {
                                        setDraggingId(b.id);
                                        e.dataTransfer.effectAllowed = 'move';
                                        e.dataTransfer.setData('text/plain', b.id);
                                      }}
                                      onDragEnd={() => {
                                        setDraggingId(null);
                                        setDragOverKey(null);
                                      }}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        openEdit(b);
                                      }}
                                      className={`day-card ${draggingId === b.id ? 'dragging' : ''}`}
                                      style={{
                                        left: `calc(${leftPct}% + 2px)`,
                                        width: `calc(${widthPct}% - 4px)`,
                                        backgroundColor: st.color,
                                      }}
                                      title={`${formatMin(b.startMin)}–${formatMin(b.endMin)} · ${b.vehicle} (${b.plate}) · ${b.work}`}
                                    >
                                      <div className="day-card-time">
                                        {formatMin(b.startMin)}–{formatMin(b.endMin)}
                                      </div>
                                      <div className="day-card-vehicle">{b.vehicle}</div>
                                      <div className="day-card-plate">{b.plate}</div>
                                      <div className="day-card-status">{st.shortLabel}</div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* === MOBILE DAY VIEW === */}
                  <div className="mobile-day-view mobile-only">
                    <div className="mobile-now-divider">
                      <span className="mobile-now-line" />
                      <span className="mobile-now-text">Сейчас {formatMin(nowMin)}</span>
                      <span className="mobile-now-line" />
                    </div>

                    {visiblePosts.map((post) => {
                      const postBookings = filteredBookings
                        .filter((b) => b.date === currentDate && b.postId === post.id)
                        .sort((a, b) => a.startMin - b.startMin);
                      const freeSlots = computeFreeSlots(postBookings);

                      // Merge bookings and free slots chronologically
                      const items: (
                        | { kind: 'booking'; startMin: number; data: Booking }
                        | { kind: 'free'; startMin: number; data: FreeSlot }
                      )[] = [
                        ...postBookings.map((b) => ({ kind: 'booking' as const, startMin: b.startMin, data: b })),
                        ...freeSlots.map((s) => ({ kind: 'free' as const, startMin: s.startMin, data: s })),
                      ].sort((a, b) => a.startMin - b.startMin);

                      return (
                        <section key={post.id} className="mobile-post-section">
                          <h2 className="mobile-post-title">{post.name}</h2>
                          <div className="mobile-cards-stack">
                            {items.map((item, idx) => {
                              if (item.kind === 'free') {
                                const slot = item.data;
                                return (
                                  <div
                                    key={`free-${post.id}-${idx}`}
                                    className="mobile-free-slot"
                                    onClick={() =>
                                      openCreate({
                                        postId: post.id,
                                        date: currentDate,
                                        startMin: slot.startMin,
                                        endMin: Math.min(slot.endMin, slot.startMin + 120),
                                      })
                                    }
                                  >
                                    <span className="mobile-free-time">
                                      Свободно {formatMin(slot.startMin)}–{formatMin(slot.endMin)}
                                    </span>
                                    <span className="mobile-free-cta">Записать</span>
                                  </div>
                                );
                              }
                              const b = item.data;
                              const st = getStatusMeta(activeStatuses, b.status);
                              return (
                                <div
                                  key={b.id}
                                  className="mobile-booking-card"
                                  style={{ backgroundColor: st.color }}
                                  onClick={() => openEdit(b)}
                                >
                                  <div className="mcard-time">
                                    {formatMin(b.startMin)}–{formatMin(b.endMin)}
                                  </div>
                                  <div className="mcard-vehicle">{b.vehicle}</div>
                                  <div className="mcard-plate">{b.plate}</div>
                                  <div className="mcard-work">{b.work}</div>
                                  <div className="mcard-meta">
                                    {st.shortLabel} · {b.client}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                </>
              )}

              {/* === WEEK VIEW === */}
              {view === 'week' && (
                <div className="week-grid-wrap">
                  <div className="week-grid">
                    <div className="week-header-row">
                      <div className="week-post-head" />
                      {weekDates.map((iso, i) => {
                        const d = parseDateISO(iso);
                        const isToday = iso === todayISO;
                        return (
                          <button
                            key={iso}
                            type="button"
                            className={`week-day-head ${isToday ? 'today' : ''}`}
                            onClick={() => {
                              setCurrentDate(iso);
                              setView('day');
                            }}
                          >
                            <span className="week-dow">{WEEKDAYS_SHORT[i]}</span>
                            <span className="week-dom">{d.getDate()}</span>
                          </button>
                        );
                      })}
                    </div>

                    {visiblePosts.map((post) => (
                      <div key={post.id} className="week-post-row">
                        <div className="week-post-label">{post.name}</div>
                        {weekDates.map((iso) => {
                          const isToday = iso === todayISO;
                          const cellBookings = filteredBookings
                            .filter((b) => b.date === iso && b.postId === post.id)
                            .sort((a, b) => a.startMin - b.startMin);
                          return (
                            <div
                              key={iso}
                              className={`week-cell ${isToday ? 'today' : ''}`}
                              onClick={() =>
                                openCreate({
                                  postId: post.id,
                                  date: iso,
                                  startMin: 10 * 60,
                                  endMin: 12 * 60,
                                })
                              }
                            >
                              {cellBookings.map((b) => {
                                const st = getStatusMeta(activeStatuses, b.status);
                                return (
                                  <div
                                    key={b.id}
                                    className="week-card"
                                    style={{ backgroundColor: st.color }}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openEdit(b);
                                    }}
                                  >
                                    <div className="week-card-line1">
                                      {formatMin(b.startMin)} {b.vehicle}
                                    </div>
                                    <div className="week-card-line2">{b.plate}</div>
                                  </div>
                                );
                              })}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* === MONTH VIEW === */}
              {view === 'month' && (
                <div className="month-grid-wrap">
                  <div className="month-weekdays">
                    {WEEKDAYS_SHORT.map((w) => (
                      <div key={w} className="month-wd-cell">
                        {w}
                      </div>
                    ))}
                  </div>
                  <div className="month-grid">
                    {monthCells.map((cell) => {
                      const isToday = cell.date === todayISO;
                      const dayBookings = filteredBookings
                        .filter((b) => b.date === cell.date)
                        .sort((a, b) => a.startMin - b.startMin);
                      const visible = dayBookings.slice(0, 3);
                      const extra = dayBookings.length - visible.length;
                      return (
                        <div
                          key={cell.date}
                          className={`month-cell ${!cell.inMonth ? 'other-month' : ''} ${
                            isToday ? 'today' : ''
                          }`}
                          onClick={() => {
                            setCurrentDate(cell.date);
                            setView('day');
                          }}
                        >
                          <div className="month-day-num">{cell.dayNum}</div>
                          <div className="month-pills">
                            {visible.map((b) => (
                              <div
                                key={b.id}
                                className="month-pill"
                                style={{ backgroundColor: getStatusMeta(activeStatuses, b.status).color }}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEdit(b);
                                }}
                                title={`${formatMin(b.startMin)} ${b.vehicle} (${b.plate})`}
                              >
                                {formatMin(b.startMin)} {b.vehicle} ({b.plate})
                              </div>
                            ))}
                            {extra > 0 && <div className="month-more">+{extra} ещё</div>}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </main>
      </div>

      {/* Quick Booking Modal */}
      <BookingModal
        open={modalOpen}
        posts={activePosts}
        statuses={activeStatuses}
        mode={modalMode}
        initial={modalInitial}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveBooking}
        onDelete={handleDeleteBooking}
        onOpenWorkOrder={openWorkOrderFromBooking}
      />

      {/* Full Relational Work Order Modal */}
      <WorkOrderModal
        open={woModalOpen}
        settings={crm.settings}
        initialOrder={editingWorkOrder}
        warehouse={crm.warehouse}
        services={crm.services}
        clients={crm.clients}
        staff={crm.staff}
        onClose={() => {
          setWoModalOpen(false);
          setEditingWorkOrder(null);
        }}
        onSave={handleSaveWorkOrder}
        onDelete={handleDeleteWorkOrder}
        onQuickCreateClient={handleAddClient}
      />

      {/* Orders & CRM Settings Modal */}
      <OrderSettingsModal
        open={settingsModalOpen}
        settings={crm.settings}
        clients={crm.clients}
        onClose={() => setSettingsModalOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onAddVehicleToFirstClient={handleAddVehicleToFirstClient}
      />

      {/* Backup & Local Storage Modal */}
      <BackupModal
        open={backupOpen}
        state={crm}
        onClose={() => setBackupOpen(false)}
        onRestore={(restored) => {
          setCrm(restored);
          showToast('База CRM восстановлена из резервной копии JSON');
        }}
        onResetDemo={handleResetDemo}
      />

      {/* Toast */}
      {toast && <div className="toast no-print">{toast}</div>}
    </div>
  );
};

export default App;
