import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useConfirm, countLabel } from './components/ConfirmDialog';
import { restoreDeletedState } from './logic/undoDeletion';
import { leaveAllForms } from './components/useUnsavedChanges';
import {
  Booking,
  CalendarView,
  ClientRecord,
  CrmState,
  CrmTask,
  CustomerOrder,
  END_HOUR,
  SalaryAccrual,
  SalaryPayout,
  Sale,
  StaffMember,
  TaskBoardSettings,
  TimesheetCode,
  NavTab,
  CrmSettings,
  START_HOUR,
  ServiceItem,
  StatusId,
  getStatusMeta,
  WarehouseItem,
  RoleId,
  WorkOrder,
  addDays,
  formatDateISO,
  formatDayTitle,
  formatMin,
  formatQty,
  formatMonthTitle,
  formatWeekTitle,
  getWeekStart,
  makeId,
  parseDateISO,
  parseTimeToMin,
} from './types';
import { buildDemoState } from './demoData';
import {
  applyMultiLineAdjustment,
  applyStockReceipt,
  applyStockTransfer,
  applyTransferLots,
  addReceiptLot,
  applyWorkOrderStockDelta,
  buildInitialStockLots,
  checkNegativeStock,
  consumeFifoLots,
  applyFifoForStockChanges,
  getTargetDeductionMap,
  restoreFifoLots,
  revertWorkOrderStock,
} from './logic/inventory';
import { applySaleStockDelta, nextSaleNumber } from './logic/sales';
import { mirrorTasksIntoOrders, replaceOrderTasks } from './logic/tasks';
import { mergeServices } from './logic/linking';
import { duplicateWorkOrder } from './logic/orders';
import { loadStateFromStorage, saveStateToStorage } from './logic/storage';
import {
  addCategory,
  deleteCategory,
  renameCategory,
} from './logic/categories';
import { deleteBlockReason } from './logic/statusCatalog';
import { ROLE_LABELS, canAccessSection, canEditSection } from './logic/settings';
import {
  CalendarIcon,
  ClientsIcon,
  MenuIcon,
  OrdersIcon,
  ReportsIcon,
  SalesIcon,
  TasksIcon,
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
import { SalesTab } from './components/SalesTab';
import { ContractorsTab } from './components/ContractorsTab';
import { StaffTab } from './components/StaffTab';
import { TasksTab } from './components/TasksTab';
import { OrdersTab } from './components/OrdersTab';
import { OrderSettingsModal, SettingsLeftSection } from './components/OrderSettingsModal';
import { CalendarSettingsProvider } from './components/RuDateFields';
import { SettingsSection } from './components/SettingsSection';
import { advanceNumbering, allocateDocNumber, setActiveDateFormat } from './logic/appSettings';
import type { SettingsGroupId } from './logic/appSettings';
import { BackupModal } from './components/BackupModal';

const HOURS = Array.from({ length: END_HOUR - START_HOUR }, (_, i) => START_HOUR + i);
const TOTAL_MINS = (END_HOUR - START_HOUR) * 60;
const WEEKDAYS_SHORT = ['ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];

const NAV_ITEMS: { id: NavTab; label: string; icon: React.FC<{ active?: boolean }> }[] = [
  { id: 'calendar', label: 'Календарь', icon: CalendarIcon },
  { id: 'orders', label: 'Заказ-наряды', icon: OrdersIcon },
  { id: 'sales', label: 'Продажи', icon: SalesIcon },
  { id: 'warehouse', label: 'Склад', icon: WarehouseIcon },
  { id: 'services', label: 'Услуги', icon: ServicesIcon },
  { id: 'clients', label: 'Контрагенты', icon: ClientsIcon },
  { id: 'staff', label: 'Сотрудники', icon: StaffIcon },
  { id: 'tasks', label: 'Задачник', icon: TasksIcon },
  { id: 'reports', label: 'Отчеты', icon: ReportsIcon },
  { id: 'settings', label: 'Настройки', icon: OrdersIcon },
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

function nextOrderNumber(orders: WorkOrder[], settings?: CrmSettings): string {
  const rule = settings?.numbering?.workOrder;
  if (rule) {
    return allocateDocNumber(orders.map((o) => o.number), rule).number;
  }
  const maxNum = orders.reduce((m, o) => {
    const n = parseInt(o.number.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? Math.max(m, n) : m;
  }, 40004);
  return String(maxNum + 1);
}

export const App: React.FC = () => {
  const todayISO = useMemo(() => formatDateISO(new Date()), []);
  const [crm, setCrm] = useState<CrmState>(() => loadStateFromStorage(buildDemoState));
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    const start = loadStateFromStorage(buildDemoState).settings.interfaceSettings?.startSection;
    return start && start !== 'settings' ? start : 'calendar';
  });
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
  const [settingsGroup, setSettingsGroup] = useState<SettingsGroupId | null>(null);
  const [settingsSection, setSettingsSection] = useState<SettingsLeftSection>('general');
  const [settingsStatusFocus, setSettingsStatusFocus] = useState<'booking' | 'orders' | null>(null);
  const [showCalendarTasks, setShowCalendarTasks] = useState(false);

  const navigateTo = (tab: NavTab) => {
    void leaveAllForms(() => {
      setActiveTab(tab);
      setMobileMenuOpen(false);
    });
  };

  const openSettings = (sec: SettingsLeftSection = 'general') => {
    const map: Partial<Record<SettingsLeftSection, SettingsGroupId>> = {
      requisites: 'company',
      general: 'services',
      orders: 'orders',
      calendar: 'calendar',
      warehouse: 'warehouse',
      staff: 'salary',
      extra: 'directories',
    };
    setSettingsGroup(map[sec] ?? 'company');
    void leaveAllForms(() => {
      setActiveTab('settings');
      setMobileMenuOpen(false);
    });
  };

  const openStatusSettings = (_focus: 'booking' | 'orders') => {
    setSettingsGroup('statuses');
    void leaveAllForms(() => {
      setActiveTab('settings');
      setMobileMenuOpen(false);
    });
  };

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

  useEffect(() => {
    const allowsNegative = (el: HTMLInputElement) => {
      const min = el.getAttribute('min');
      return min !== null && Number(min) < 0;
    };
    const onKey = (e: KeyboardEvent) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || el.type !== 'number') return;
      if (e.key === 'e' || e.key === 'E' || e.key === '+') e.preventDefault();
      if (e.key === '-' && !allowsNegative(el)) e.preventDefault();
    };
    const onInput = (e: Event) => {
      const el = e.target;
      if (!(el instanceof HTMLInputElement) || el.type !== 'number') return;
      if (!allowsNegative(el) && el.value !== '' && Number(el.value) < 0) {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        setter?.call(el, '0');
        el.dispatchEvent(new Event('input', { bubbles: true }));
      }
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('input', onInput, true);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('input', onInput, true);
    };
  }, []);

  useEffect(() => {
    const ui = crm.settings.interfaceSettings;
    setActiveDateFormat(ui?.dateFormat);
    const root = document.documentElement;
    root.style.setProperty('--crm-accent', ui?.accentColor || '#2563eb');
    root.dataset.density = ui?.density || 'normal';
  }, [crm.settings.interfaceSettings]);


  const { ask, confirm, notify, registerUndoTracker, trackUndo } = useConfirm();
  const crmRef = useRef(crm);
  crmRef.current = crm;
  const pendingUndo = useRef<{ before: CrmState; message: string } | null>(null);

  const beginTrackedDeletion = (message = 'Удалено') => {
    pendingUndo.current = { before: crmRef.current, message };
    window.setTimeout(() => {
      // If the action did not change data, do not attach undo to a later change.
      if (pendingUndo.current && pendingUndo.current.before === crmRef.current) {
        pendingUndo.current = null;
      }
    }, 1000);
  };

  useEffect(() => {
    registerUndoTracker((label) => beginTrackedDeletion(label || 'Удалено'));
    return () => registerUndoTracker(null);
  }, [registerUndoTracker]);

  useEffect(() => {
    const pending = pendingUndo.current;
    if (!pending || pending.before === crm) return;
    pendingUndo.current = null;
    const before = pending.before;
    const after = crm;
    notify(pending.message, {
      tone: 'info',
      duration: 6000,
      undo: () => {
        const restored = restoreDeletedState(before, after, crmRef.current);
        if (!restored) {
          notify('Не удалось отменить: после удаления эти данные уже изменились', { tone: 'error' });
          return;
        }
        setCrm((current) => restoreDeletedState(before, after, current) ?? current);
        notify('Удаление отменено, данные восстановлены');
      },
    });
  }, [crm, notify]);

  const showToast = (msg: string) => {
    if (pendingUndo.current) return;
    notify(msg);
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
  const calHours = crm.settings.calendarSettings;
  const startHour = Math.max(0, Math.min(22, parseInt((calHours?.weekdayStart || '08:00').slice(0, 2), 10) || START_HOUR));
  const endHourRaw = parseInt((calHours?.weekdayEnd || '21:00').slice(0, 2), 10) || END_HOUR;
  const endHour = Math.max(startHour + 1, Math.min(24, endHourRaw));
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const totalMins = (endHour - startHour) * 60;
  const activeStatuses = crm.settings.statuses;
  const visiblePosts = useMemo(
    () => {
      const allowed = crm.settings.calendarSettings?.visiblePostIds;
      const base = allowed && allowed.length > 0 ? activePosts.filter((p) => allowed.includes(p.id)) : activePosts;
      return postFilter === 0 ? base : base.filter((p) => p.id === postFilter);
    },
    [postFilter, activePosts, crm.settings.calendarSettings?.visiblePostIds]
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
      postId: postFilter || crm.settings.workOrderDefaults?.postId || 1,
      orderNumber: nextOrderNumber(crm.workOrders, crm.settings),
      date: currentDate,
      startMin: 10 * 60,
      endMin: 12 * 60,
      status: crm.settings.workOrderDefaults?.status || 'preliminary',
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
    const num = nextOrderNumber(crm.workOrders, crm.settings);
    const wo: WorkOrder = {
      id: makeId('wo'),
      number: num,
      status: crm.settings.workOrderDefaults?.status || 'preliminary',
      startDateTime: `${currentDate}T10:00`,
      endDateTime: `${currentDate}T12:00`,
      complexity: crm.settings.workOrderDefaults?.complexity || '',
      postId: postFilter || crm.settings.workOrderDefaults?.postId || 1,
      adSource: crm.settings.workOrderDefaults?.adSource || undefined,
      appealReason: crm.settings.workOrderDefaults?.appealReason || undefined,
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
      number: b.orderNumber || nextOrderNumber(crm.workOrders, crm.settings),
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
    // Check negative stock rule before mutating state
    const existingPre = crm.workOrders.find((w) => w.id === draft.id);
    const prevDedPre = existingPre?.deductedItems ?? {};
    const targetDedPre = getTargetDeductionMap(draft, crm.settings.statuses);
    const netDemandPre: Record<string, number> = {};
    for (const [itemId, tgt] of Object.entries(targetDedPre)) {
      const d = tgt - (prevDedPre[itemId] ?? 0);
      if (d > 0) netDemandPre[itemId] = d;
    }
    const negCheck = checkNegativeStock(
      crm.warehouse,
      netDemandPre,
      Boolean(crm.settings.allowNegativeStock)
    );
    if (!negCheck.ok) {
      showToast(negCheck.errors[0]);
      return false;
    }

    setCrm((prev) => {
      const existing = prev.workOrders.find((w) => w.id === draft.id);
      const prevDeducted = existing?.deductedItems ?? {};
      const deltaRes = applyWorkOrderStockDelta(prev.warehouse, prevDeducted, draft, { allowNegativeStock: Boolean(prev.settings.allowNegativeStock), statuses: prev.settings.statuses });

      // Update FIFO stock lots & record FIFO COGS per item
      let nextLots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      const fifoCogs: Record<string, number> = { ...(existing?.fifoCogsByItem ?? {}) };
      const whMap = new Map(prev.warehouse.map((w) => [w.id, w]));

      const fifoApplied = applyFifoForStockChanges(
        nextLots,
        deltaRes.changes,
        fifoCogs,
        prevDeducted,
        prev.warehouse,
        (itemId) => draft.products.find((p) => p.itemId === itemId)?.warehouse
      );
      nextLots = fifoApplied.lots;
      Object.assign(fifoCogs, fifoApplied.fifoCogs);

      const savedOrder: WorkOrder = {
        ...draft,
        deductedItems: deltaRes.deductedItems,
        fifoCogsByItem: fifoCogs,
        products: draft.products.map((p) => {
          const itemCost = fifoCogs[p.itemId];
          if (typeof itemCost === 'number' && itemCost > 0) {
            const same = draft.products.filter((x) => x.itemId === p.itemId && x.stockGroup !== 'client');
            const qtySum = same.reduce((n, x) => n + (x.qty || 0), 0);
            const share = qtySum > 0 ? itemCost * ((p.qty || 0) / qtySum) : itemCost;
            return { ...p, fifoCostTotal: Math.round(share * 100) / 100 };
          }
          return p;
        }),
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
                color: savedOrder.color,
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
          color: savedOrder.color,
        };
        savedOrder.bookingId = newBk.id;
        nextBookings = [...prev.bookings, newBk];
      }

      if (deltaRes.changes.length > 0) {
        showToast('Сохранено: заказ-наряд №' + savedOrder.number + ' · склад обновлён (' + deltaRes.changes.length + ' поз.)');
      } else {
        showToast('Сохранено: заказ-наряд №' + savedOrder.number)
      }

      const nextTasks = replaceOrderTasks(prev.tasks, savedOrder, savedOrder.tasks ?? []);
      const nextWorkOrderList = mirrorTasksIntoOrders(nextWorkOrders, nextTasks);
      return {
        ...prev,
        warehouse: deltaRes.warehouse,
        stockLots: nextLots,
        workOrders: nextWorkOrderList,
        tasks: nextTasks,
        bookings: nextBookings,
        settings: existing ? prev.settings : advanceNumbering(prev.settings, 'workOrder', nextWorkOrderList.map((w) => w.number)),
      };
    });
    setWoModalOpen(false);
    setEditingWorkOrder(null);
    return true;
  };

  const handleDuplicateWorkOrder = (source: WorkOrder) => {
    let created: WorkOrder | null = null;
    setCrm((prev) => {
      const nextNum = nextOrderNumber(prev.workOrders, prev.settings);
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
    const current = crm.workOrders.find((w) => w.id === orderId);
    if (current && current.status !== nextStatus) {
      const targetDed = getTargetDeductionMap({ ...current, status: nextStatus }, crm.settings.statuses);
      const prevDed = current.deductedItems ?? {};
      const demand: Record<string, number> = {};
      for (const [itemId, qty] of Object.entries(targetDed)) {
        const d = qty - (prevDed[itemId] ?? 0);
        if (d > 0) demand[itemId] = d;
      }
      const neg = checkNegativeStock(crm.warehouse, demand, Boolean(crm.settings.allowNegativeStock));
      if (!neg.ok) {
        showToast(neg.errors[0]);
        return;
      }
    }
    setCrm((prev) => {
      const target = prev.workOrders.find((w) => w.id === orderId);
      if (!target || target.status === nextStatus) return prev;
      const updatedDraft: WorkOrder = { ...target, status: nextStatus };
      const deltaRes = applyWorkOrderStockDelta(
        prev.warehouse,
        target.deductedItems ?? {},
        updatedDraft,
        { allowNegativeStock: Boolean(prev.settings.allowNegativeStock), statuses: prev.settings.statuses }
      );
      const baseLots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      const fifoApplied = applyFifoForStockChanges(
        baseLots,
        deltaRes.changes,
        target.fifoCogsByItem ?? {},
        target.deductedItems ?? {},
        prev.warehouse,
        (itemId) => target.products.find((p) => p.itemId === itemId)?.warehouse
      );
      const savedOrder: WorkOrder = {
        ...updatedDraft,
        deductedItems: deltaRes.deductedItems,
        fifoCogsByItem: fifoApplied.fifoCogs,
      };
      return {
        ...prev,
        warehouse: deltaRes.warehouse,
        stockLots: fifoApplied.lots,
        workOrders: prev.workOrders.map((w) => (w.id === orderId ? savedOrder : w)),
        bookings: prev.bookings.map((b) =>
          b.workOrderId === orderId || b.id === target.bookingId
            ? { ...b, status: nextStatus }
            : b
        ),
      };
    });
    const st = getStatusMeta(activeStatuses, nextStatus);
    showToast('Сохранено: статус «' + st.label + '»');
  };


  const requestChangeWorkOrderStatus = async (orderId: string, nextStatus: StatusId) => {
    const order = crmRef.current.workOrders.find((w) => w.id === orderId);
    if (!order || order.status === nextStatus) return;
    const target = getTargetDeductionMap({ ...order, status: nextStatus });
    const prev = order.deductedItems ?? {};
    const deductions = Object.entries(target).filter(([id, qty]) => qty > (prev[id] ?? 0));
    if (deductions.length > 0) {
      const st = crmRef.current.settings.statuses.find((s) => s.id === nextStatus);
      const list = deductions.map(([id, qty]) => {
        const item = crmRef.current.warehouse.find((w) => w.id === id);
        return (item?.name ?? id) + ' — ' + (qty - (prev[id] ?? 0)) + ' ' + (item?.unit ?? 'шт');
      });
      const ok = await confirm({
        kind: 'action',
        title: 'Перевести заказ-наряд №' + order.number + ' в статус «' + (st?.label ?? nextStatus) + '»?',
        description: 'Со склада по партиям FIFO спишутся: ' + list.join('; ') + '. Статус связанной записи в календаре тоже изменится.',
        confirmLabel: 'Изменить статус и списать',
      });
      if (!ok) return;
    }
    handleChangeWorkOrderStatus(orderId, nextStatus);
  };

  const handleDeleteOrderStatus = (id: string, transferTo: string): string | null => {
    const list = crm.settings.statuses;
    const blocked = deleteBlockReason('orders', list, id);
    if (blocked) return blocked;
    if (!transferTo || transferTo === id || !list.some((s) => s.id === transferTo)) {
      return 'Выберите статус, в который перевести записи';
    }
    setCrm((prev) => {
      let warehouse = prev.warehouse;
      const workOrders = prev.workOrders.map((order) => {
        if (order.status !== id) return order;
        const updated = { ...order, status: transferTo };
        const delta = applyWorkOrderStockDelta(warehouse, order.deductedItems ?? {}, updated, { allowNegativeStock: Boolean(prev.settings.allowNegativeStock), statuses: prev.settings.statuses });
        warehouse = delta.warehouse;
        return { ...updated, deductedItems: delta.deductedItems };
      });
      return {
        ...prev,
        warehouse,
        workOrders,
        bookings: prev.bookings.map((b) => (b.status === id ? { ...b, status: transferTo } : b)),
        settings: {
          ...prev.settings,
          statuses: prev.settings.statuses.filter((s) => s.id !== id),
        },
      };
    });
    return null;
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
      let lots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      for (const [itemId, qty] of Object.entries(target.deductedItems ?? {})) {
        const whItem = prev.warehouse.find((w) => w.id === itemId);
        lots = restoreFifoLots(lots, itemId, qty, whItem?.purchasePrice ?? 0, whItem?.warehouse);
      }
      return {
        ...prev,
        warehouse: restoredWarehouse,
        stockLots: lots,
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
      const bookings = [...prev.bookings, newBooking];
      return {
        ...prev,
        bookings,
        settings: advanceNumbering(prev.settings, 'workOrder', bookings.map((b) => b.orderNumber).concat(prev.workOrders.map((w) => w.number))),
      };
    });
    setModalOpen(false);
    showToast('Сохранено: запись №' + data.orderNumber + ' ' + data.vehicle);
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
    showToast('Сохранено: товар «' + item.name + '»');
  };

  const handleDeleteWarehouseItem = (itemId: string) => {
    setCrm((prev) => ({
      ...prev,
      warehouse: prev.warehouse.map((w) => (w.id === itemId ? { ...w, deleted: true } : w)),
    }));
    showToast('Товар перемещён в корзину склада');
  };

  const handleRestoreWarehouseItem = (itemId: string) => {
    setCrm((prev) => ({
      ...prev,
      warehouse: prev.warehouse.map((w) => (w.id === itemId ? { ...w, deleted: false } : w)),
    }));
    showToast('Товар восстановлен из корзины');
  };

  const handlePermanentDeleteWarehouseItem = (itemId: string) => {
    setCrm((prev) => ({
      ...prev,
      warehouse: prev.warehouse.filter((w) => w.id !== itemId),
    }));
    showToast('Товар удалён навсегда');
  };

  const handleAddReceipt = (input: {
    itemId: string;
    qty: number;
    purchasePrice: number;
    supplier: string;
    invoiceNumber: string;
    invoiceDate: string;
    warehouse?: string;
    withVat?: boolean;
    comment: string;
  }) => {
    setCrm((prev) => {
      const res = applyStockReceipt(prev.warehouse, prev.receipts, input);
      if (!res.receipt) return prev;
      const whItem = prev.warehouse.find((w) => w.id === input.itemId);
      const enriched = {
        ...res.receipt,
        number: String(prev.receipts.length + 1),
        invoiceNumber: input.invoiceNumber,
        invoiceDate: input.invoiceDate,
        warehouse: input.warehouse || whItem?.warehouse || 'Основной склад',
        withVat: input.withVat,
        createdBy: 'Администратор',
      };
      const baseLots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      const nextLots = addReceiptLot(baseLots, enriched, enriched.warehouse);
      showToast('Сохранено: поступление +' + enriched.qty + ' («' + enriched.itemName + '», FIFO-партия создана)');
      return {
        ...prev,
        warehouse: res.warehouse,
        receipts: [enriched, ...prev.receipts],
        stockLots: nextLots,
      };
    });
  };

  const handleAddMultiAdjustment = (input: {
    warehouseName: string;
    withVat: boolean;
    counterparty: string;
    reason: string;
    lines: { itemId: string; factQty: number; price: number; vatPct: number }[];
  }) => {
    setCrm((prev) => {
      const res = applyMultiLineAdjustment(prev.warehouse, prev.adjustments, input);
      if (!res.adjustment) return prev;
      let lots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      for (const line of res.adjustment.lines ?? []) {
        const before = prev.warehouse.find((w) => w.id === line.itemId);
        const after = res.warehouse.find((w) => w.id === line.itemId);
        if (!before || !after) continue;
        const diff = after.stockQty - before.stockQty;
        if (diff < 0) {
          lots = consumeFifoLots(lots, line.itemId, Math.abs(diff), before.purchasePrice, before.warehouse).lots;
        } else if (diff > 0) {
          lots = restoreFifoLots(lots, line.itemId, diff, line.price || before.purchasePrice, before.warehouse);
        }
      }
      showToast('Сохранено: корректировка №' + (res.adjustment.number ?? '') + ' применена к остаткам');
      return { ...prev, warehouse: res.warehouse, adjustments: res.adjustments, stockLots: lots };
    });
  };

  const handleAddTransfer = (input: {
    fromWarehouse: string;
    toWarehouse: string;
    lines: { itemId: string; qty: number }[];
    comment: string;
  }) => {
    setCrm((prev) => {
      const res = applyStockTransfer(prev.warehouse, prev.transfers ?? [], input);
      if (!res.transfer) return prev;
      const baseLots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      const moved = applyTransferLots(baseLots, res.transfer, prev.warehouse);
      showToast('Сохранено: перемещение №' + res.transfer.number + ' (' + input.fromWarehouse + ' → ' + input.toWarehouse + ')');
      return {
        ...prev,
        warehouse: res.warehouse,
        stockLots: moved.lots,
        transfers: [moved.transfer, ...(prev.transfers ?? [])],
      };
    });
  };

  // Sales & Customer Orders handlers
  const handleSaveSale = (sale: Sale, isNew: boolean) => {
    setCrm((prev) => {
      const existing = prev.sales.find((s) => s.id === sale.id);
      const prevDed = existing?.deductedItems ?? {};
      const stockRes = applySaleStockDelta(prev.warehouse, prevDed, sale);
      let nextLots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      const fifoCogs: Record<string, number> = { ...(existing?.fifoCogsByItem ?? {}) };
      const allIds = new Set([...Object.keys(prevDed), ...Object.keys(stockRes.deductedItems)]);
      for (const itemId of allIds) {
        const diff = (stockRes.deductedItems[itemId] ?? 0) - (prevDed[itemId] ?? 0);
        const whItem = prev.warehouse.find((w) => w.id === itemId);
        if (diff > 0) {
          const rf = consumeFifoLots(nextLots, itemId, diff, whItem?.purchasePrice ?? 0, whItem?.warehouse);
          nextLots = rf.lots;
          fifoCogs[itemId] = (fifoCogs[itemId] ?? 0) + rf.consumedCost;
        } else if (diff < 0) {
          nextLots = restoreFifoLots(nextLots, itemId, Math.abs(diff), whItem?.purchasePrice ?? 0, whItem?.warehouse);
        }
      }
      const saved: Sale = { ...sale, deductedItems: stockRes.deductedItems, fifoCogsByItem: fifoCogs };
      const sales = isNew ? [saved, ...prev.sales] : prev.sales.map((s) => (s.id === saved.id ? saved : s));
      return {
        ...prev,
        warehouse: stockRes.warehouse,
        stockLots: nextLots,
        sales,
        settings: isNew ? advanceNumbering(prev.settings, 'sale', sales.map((s) => s.number)) : prev.settings,
      };
    });
    showToast('Сохранено: продажа №' + sale.number);
  };

  const handleDeleteSale = (saleId: string) => {
    setCrm((prev) => {
      const existing = prev.sales.find((s) => s.id === saleId);
      if (!existing) return prev;
      const stockRes = applySaleStockDelta(prev.warehouse, existing.deductedItems ?? {}, null);
      let lots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      for (const [itemId, qty] of Object.entries(existing.deductedItems ?? {})) {
        const whItem = prev.warehouse.find((w) => w.id === itemId);
        lots = restoreFifoLots(lots, itemId, qty, whItem?.purchasePrice ?? 0, whItem?.warehouse);
      }
      return {
        ...prev,
        warehouse: stockRes.warehouse,
        stockLots: lots,
        sales: prev.sales.filter((s) => s.id !== saleId),
      };
    });
    showToast('Отгрузка удалена, списанный остаток возвращён');
  };

  const handleSaveCustomerOrder = (order: CustomerOrder, isNew: boolean) => {
    setCrm((prev) => {
      const customerOrders = isNew
        ? [order, ...(prev.customerOrders ?? [])]
        : (prev.customerOrders ?? []).map((o) => (o.id === order.id ? order : o));
      return {
        ...prev,
        customerOrders,
        settings: isNew ? advanceNumbering(prev.settings, 'customerOrder', customerOrders.map((o) => o.number)) : prev.settings,
      };
    });
    showToast('Сохранено: заказ клиента №' + order.number);
  };

  const handleDeleteCustomerOrder = (orderId: string) => {
    setCrm((prev) => ({
      ...prev,
      customerOrders: (prev.customerOrders ?? []).filter((o) => o.id !== orderId),
    }));
    showToast('Заказ клиента удалён');
  };

  const handleConvertOrderToSale = (order: CustomerOrder) => {
    setCrm((prev) => {
      const newSale: Sale = {
        id: makeId('sale'),
        number: prev.settings.numbering?.sale ? allocateDocNumber(prev.sales.map((x) => x.number), prev.settings.numbering.sale).number : nextSaleNumber(prev.sales),
        date: new Date().toISOString().slice(0, 16),
        status: 'shipped',
        kind: 'retail',
        clientId: order.clientId,
        clientName: order.clientName,
        lines: order.lines.map((l) => ({ ...l, id: makeId('sl') })),
        discountPct: order.discountPct,
        comment: 'По заказу клиента ' + order.number + (order.comment ? ' · ' + order.comment : ''),
        deductedItems: {},
      };
      const stockRes = applySaleStockDelta(prev.warehouse, {}, newSale);
      const savedSale: Sale = { ...newSale, deductedItems: stockRes.deductedItems };
      return {
        ...prev,
        warehouse: stockRes.warehouse,
        sales: [savedSale, ...prev.sales],
        customerOrders: (prev.customerOrders ?? []).map((o) =>
          o.id === order.id ? { ...o, status: 'shipped', linkedSaleId: savedSale.id } : o
        ),
      };
    });
    showToast('Сохранено: отгрузка по заказу №' + order.number + ', остатки списаны со склада');
  };

  // Contractor handlers
  const handleSaveClient = (client: ClientRecord, isNew: boolean) => {
    setCrm((prev) => {
      const prevClient = prev.clients.find((c) => c.id === client.id);
      const renamed = Boolean(prevClient && prevClient.name !== client.name);
      const match = (id: string | undefined, name: string) =>
        id === client.id || (!id && Boolean(prevClient) && name === prevClient?.name);
      return {
      ...prev,
      clients: isNew
        ? [client, ...prev.clients]
        : prev.clients.map((c) => (c.id === client.id ? client : c)),
      workOrders: renamed
        ? prev.workOrders.map((w) => (match(w.clientId, w.clientName) ? { ...w, clientName: client.name, clientId: client.id } : w))
        : prev.workOrders,
      bookings: renamed
        ? prev.bookings.map((b) => (prevClient && b.client === prevClient.name ? { ...b, client: client.name } : b))
        : prev.bookings,
      sales: renamed
        ? prev.sales.map((sale) => (match(sale.clientId, sale.clientName) ? { ...sale, clientName: client.name, clientId: client.id } : sale))
        : prev.sales,
      customerOrders: renamed
        ? (prev.customerOrders ?? []).map((o) => (match(o.clientId, o.clientName) ? { ...o, clientName: client.name, clientId: client.id } : o))
        : prev.customerOrders,
      };
    });
    showToast('Сохранено: контрагент «' + client.name + '»');
  };

  const handleDeleteClient = (clientId: string) => {
    setCrm((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== clientId),
    }));
    showToast('Контрагент удалён');
  };

  // Staff handlers
  const handleSaveStaff = (member: StaffMember, isNew: boolean) => {
    setCrm((prev) => {
      const prevMember = prev.staff.find((s) => s.id === member.id);
      const renamed = Boolean(prevMember && prevMember.name !== member.name);
      return {
      ...prev,
      staff: isNew
        ? [member, ...prev.staff]
        : prev.staff.map((s) => (s.id === member.id ? member : s)),
      workOrders: renamed
        ? prev.workOrders.map((w) => ({
            ...w,
            services: w.services.map((l) => (l.executorId === member.id ? { ...l, executorName: member.name } : l)),
          }))
        : prev.workOrders,
      tasks: renamed
        ? prev.tasks.map((t) => ({
            ...t,
            ...(t.assigneeId === member.id ? { assigneeName: member.name } : {}),
            ...(t.responsibleId === member.id ? { responsibleName: member.name } : {}),
          }))
        : prev.tasks,
      };
    });
    showToast('Сохранено: сотрудник «' + member.name + '»');
  };

  const handleDeleteStaff = (staffId: string) => {
    setCrm((prev) => ({
      ...prev,
      staff: prev.staff.map((s) => (s.id === staffId ? { ...s, deleted: true } : s)),
    }));
    showToast('Сотрудник перенесён в архив удалённых');
  };

  const handleRestoreStaff = (staffId: string) => {
    setCrm((prev) => ({
      ...prev,
      staff: prev.staff.map((s) => (s.id === staffId ? { ...s, deleted: false } : s)),
    }));
    showToast('Сотрудник восстановлен');
  };

  const handleAddAccrual = (accrual: SalaryAccrual) => {
    setCrm((prev) => ({
      ...prev,
      salaryAccruals: [accrual, ...(prev.salaryAccruals ?? [])],
    }));
    showToast('Сохранено: начисление сотруднику «' + accrual.staffName + '»');
  };

  const handleAddPayout = (payout: SalaryPayout) => {
    setCrm((prev) => ({
      ...prev,
      salaryPayouts: [payout, ...(prev.salaryPayouts ?? [])],
    }));
    showToast('Сохранено: выплата сотруднику «' + payout.staffName + '»');
  };

  const handleUpdateTimesheetCell = (
    staffId: string,
    month: string,
    day: number,
    code: TimesheetCode
  ) => {
    setCrm((prev) => {
      const list = prev.timesheets ?? [];
      const idx = list.findIndex((t) => t.staffId === staffId && t.month === month);
      if (idx >= 0) {
        return {
          ...prev,
          timesheets: list.map((t, i) =>
            i === idx ? { ...t, days: { ...t.days, [day]: code } } : t
          ),
        };
      }
      return {
        ...prev,
        timesheets: [...list, { staffId, month, days: { [day]: code } }],
      };
    });
    showToast('Сохранено: табель сотрудника');
  };

  // Tasks handlers (bidirectionally synced with WorkOrders)
  const handleSaveTask = (task: CrmTask, isNew: boolean) => {
    setCrm((prev) => {
      const nextTasks = isNew
        ? [task, ...prev.tasks]
        : prev.tasks.map((t) => (t.id === task.id ? task : t));
      return {
        ...prev,
        tasks: nextTasks,
        workOrders: mirrorTasksIntoOrders(prev.workOrders, nextTasks),
      };
    });
    showToast('Сохранено: задача «' + task.title + '»');
  };

  const handleDeleteTask = (taskId: string) => {
    setCrm((prev) => {
      const nextTasks = prev.tasks.filter((t) => t.id !== taskId);
      return {
        ...prev,
        tasks: nextTasks,
        workOrders: mirrorTasksIntoOrders(prev.workOrders, nextTasks),
      };
    });
    showToast('Задача удалена');
  };

  const handleUpdateTaskSettings = (next: TaskBoardSettings) => {
    setCrm((prev) => ({ ...prev, taskSettings: next }));
    if (!pendingUndo.current) showToast('Сохранено: настройки задачника');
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
    showToast('Сохранено: заказ поставщику — ' + item.name + ' (' + qty + ' ' + item.unit + ')');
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
      showToast('Сохранено: принято на склад — ' + so.itemName + ' (+' + so.qty + ' ' + so.unit + ')');
      const baseLots = prev.stockLots ?? buildInitialStockLots(prev.warehouse, prev.receipts);
      const nextLots = rcpt.receipt ? addReceiptLot(baseLots, rcpt.receipt) : baseLots;
      return {
        ...prev,
        warehouse: rcpt.warehouse,
        receipts: rcpt.receipts,
        stockLots: nextLots,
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
    showToast('Сохранено: услуга «' + svc.name + '»');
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
    showToast('Сохранено: клиент «' + client.name + '»');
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


  // --- Confirmed deletions of main CRM entities ---
  const runDeletion = (action: () => void, message = 'Удалено') => {
    beginTrackedDeletion(message);
    action();
  };

  const requestDeleteBooking = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const b = s.bookings.find((x) => x.id === id);
    if (!b) return false;
    const linked = s.workOrders.find((w) => w.id === b.workOrderId || w.bookingId === b.id);
    const ok = await confirm({
      title: 'Удалить запись «' + formatMin(b.startMin) + ' ' + b.vehicle + ' (' + b.plate + ')»?',
      description: 'Запись клиента «' + b.client + '» исчезнет из календаря, время на посту освободится. ' +
        (linked ? 'Связанный заказ-наряд №' + linked.number + ' останется без изменений.' : 'Связанного заказ-наряда у этой записи нет.'),
    });
    if (!ok) return false;
    runDeletion(() => handleDeleteBooking(id));
    return true;
  };

  const requestDeleteWorkOrder = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const w = s.workOrders.find((x) => x.id === id);
    if (!w) return false;
    const linkedBookings = s.bookings.filter((b) => b.workOrderId === id || b.id === w.bookingId).length;
    const linkedTasks = s.tasks.filter((t) => t.workOrderId === id).length;
    const ok = await confirm({
      title: 'Удалить заказ-наряд №' + w.number + ' «' + (w.clientName || 'без клиента') + '»?',
      description:
        'Списанные запчасти вернутся на склад. ' +
        (linkedBookings ? 'Связанная запись в календаре тоже будет удалена. ' : '') +
        (linkedTasks ? countLabel(linkedTasks, ['задача', 'задачи', 'задач']) + ' останутся в задачнике. ' : '') +
        'После исчезновения уведомления восстановить документ можно будет только из резервной копии.',
    });
    if (!ok) return false;
    runDeletion(() => handleDeleteWorkOrder(id));
    return true;
  };

  const warehouseUsage = (s: CrmState, id: string) => {
    const orders = s.workOrders.filter((w) => w.products.some((p) => p.itemId === id)).length;
    const sales = s.sales.filter((x) => x.lines.some((l) => l.itemId === id)).length;
    const customerOrders = (s.customerOrders ?? []).filter((x) => x.lines.some((l) => l.itemId === id)).length;
    const receipts = s.receipts.filter((x) => x.itemId === id).length;
    const supplier = s.supplierOrders.filter((x) => x.itemId === id).length;
    const adjustments = s.adjustments.filter((x) => x.itemId === id || (x.lines ?? []).some((l) => l.itemId === id)).length;
    const transfers = (s.transfers ?? []).filter((x) => x.lines.some((l) => l.itemId === id)).length;
    const lots = (s.stockLots ?? []).filter((l) => l.itemId === id && l.remainingQty > 0).length;
    const services = s.services.filter((x) =>
      (x.consumables ?? []).some((c) => c.itemId === id) || (x.linkedProducts ?? []).some((c) => c.itemId === id)
    ).length;
    return { orders, sales, customerOrders, receipts, supplier, adjustments, transfers, lots, services };
  };

  const requestDeleteWarehouseItem = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const item = s.warehouse.find((x) => x.id === id);
    if (!item) return false;
    const u = warehouseUsage(s, id);
    const docs = u.orders + u.sales + u.customerOrders;
    const ok = await confirm({
      title: 'Удалить товар «' + item.name + '» в корзину?',
      confirmLabel: 'В корзину',
      description:
        'Товар будет скрыт из списка склада, но его можно восстановить из корзины. ' +
        (item.stockQty !== 0 || u.lots > 0
          ? 'Остаток ' + formatQty(item.stockQty) + ' ' + item.unit + ' и партии FIFO (' + u.lots + ') сохранятся в архиве. '
          : 'Остатка на складе нет. ') +
        (docs ? 'В связанных документах (' + docs + ') товар останется. ' : '') +
        (u.services ? 'Товар указан в услугах: ' + u.services + '.' : ''),
    });
    if (!ok) return false;
    runDeletion(() => handleDeleteWarehouseItem(id), 'Удалено: товар «' + item.name + '» перемещён в корзину');
    return true;
  };

  const requestPermanentDeleteWarehouseItem = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const item = s.warehouse.find((x) => x.id === id);
    if (!item) return false;
    const u = warehouseUsage(s, id);
    const reasons: string[] = [];
    if (item.stockQty !== 0) reasons.push('остаток ' + formatQty(item.stockQty) + ' ' + item.unit);
    if (u.lots) reasons.push(countLabel(u.lots, ['партия FIFO', 'партии FIFO', 'партий FIFO']));
    const docs = u.orders + u.sales + u.customerOrders + u.receipts + u.supplier + u.adjustments + u.transfers;
    if (docs) reasons.push(countLabel(docs, ['связанный документ', 'связанных документа', 'связанных документов']));
    if (u.services) reasons.push(countLabel(u.services, ['связанная услуга', 'связанные услуги', 'связанных услуг']));
    if (reasons.length) {
      await ask({
        kind: 'blocked',
        title: 'Нельзя удалить навсегда товар «' + item.name + '»',
        description: 'У товара есть ' + reasons.join(', ') + '. Чтобы не потерять историю склада, оставьте товар в корзине или восстановите его.',
      });
      return false;
    }
    const ok = await confirm({
      title: 'Удалить навсегда товар «' + item.name + '»?',
      description: 'Товар не используется в документах, остатка нет. После закрытия уведомления удаление нельзя отменить.',
    });
    if (!ok) return false;
    runDeletion(() => handlePermanentDeleteWarehouseItem(id));
    return true;
  };

  const requestDeleteSale = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const sale = s.sales.find((x) => x.id === id);
    if (!sale) return false;
    const linked = (s.customerOrders ?? []).filter((o) => o.linkedSaleId === id);
    const deducted = Object.values(sale.deductedItems ?? {}).reduce((a, b) => a + b, 0);
    const ok = await confirm({
      title: 'Удалить продажу №' + sale.number + (sale.clientName ? ' «' + sale.clientName + '»' : '') + '?',
      description:
        (deducted > 0 ? 'Списанные товары вернутся на склад. ' : 'Товары по этой продаже со склада не списывались. ') +
        'Продажа перестанет учитываться в отчётах и зарплате.' +
        (linked.length ? ' Заказ клиента ' + linked.map((o) => '№' + o.number).join(', ') + ' останется.' : ''),
    });
    if (!ok) return false;
    runDeletion(() => handleDeleteSale(id));
    return true;
  };

  const requestDeleteCustomerOrder = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const o = (s.customerOrders ?? []).find((x) => x.id === id);
    if (!o) return false;
    const ok = await confirm({
      title: 'Удалить заказ клиента №' + o.number + (o.clientName ? ' «' + o.clientName + '»' : '') + '?',
      description: 'Заказ и его строки будут удалены. ' +
        (o.linkedSaleId ? 'Связанная продажа останется без изменений.' : 'Остатки на складе не изменятся.'),
    });
    if (!ok) return false;
    runDeletion(() => handleDeleteCustomerOrder(id));
    return true;
  };

  const requestDeleteClient = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const c = s.clients.find((x) => x.id === id);
    if (!c) return false;
    const orders = s.workOrders.filter((w) => w.clientId === id).length;
    const sales = s.sales.filter((x) => x.clientId === id).length;
    const co = (s.customerOrders ?? []).filter((x) => x.clientId === id).length;
    const tasks = s.tasks.filter((t) => t.clientId === id).length;
    const bookings = s.bookings.filter((b) => b.client === c.name && (!c.phone || b.phone === c.phone)).length;
    const links: string[] = [];
    if (orders) links.push(countLabel(orders, ['заказ-наряд', 'заказ-наряда', 'заказ-нарядов']));
    if (sales) links.push(countLabel(sales, ['продажа', 'продажи', 'продаж']));
    if (co) links.push(countLabel(co, ['заказ клиента', 'заказа клиента', 'заказов клиента']));
    if (bookings) links.push(countLabel(bookings, ['запись в календаре', 'записи в календаре', 'записей в календаре']));
    if (tasks) links.push(countLabel(tasks, ['задача', 'задачи', 'задач']));
    if (links.length) {
      await ask({
        kind: 'blocked',
        title: 'Нельзя удалить контрагента «' + c.name + '»',
        description: 'С контрагентом связаны: ' + links.join(', ') + '. Удаление нарушит историю документов. Сначала удалите эти записи или перенесите их на другого контрагента.',
      });
      return false;
    }
    const nested = c.vehicles.length + (c.contracts ?? []).length + (c.appeals ?? []).length;
    const ok = await confirm({
      title: 'Удалить контрагента «' + c.name + '»?',
      description: 'Документов у контрагента нет. ' +
        (nested
          ? 'Вместе с ним будут удалены автомобили (' + c.vehicles.length + '), договоры (' + (c.contracts ?? []).length + ') и обращения (' + (c.appeals ?? []).length + '). '
          : '') +
        'После закрытия уведомления удаление нельзя отменить.',
    });
    if (!ok) return false;
    runDeletion(() => handleDeleteClient(id));
    return true;
  };

  const requestDeleteStaff = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const member = s.staff.find((x) => x.id === id);
    if (!member) return false;
    const orders = s.workOrders.filter((w) =>
      (w.responsibleIds ?? []).includes(id) || w.services.some((l) => l.executorId === id)
    );
    const tasks = s.tasks.filter((t) => t.assigneeId === id || t.responsibleId === id);
    const accruals = (s.salaryAccruals ?? []).filter((a) => a.staffId === id).length;
    const others = s.staff.filter((x) => x.id !== id && !x.deleted);
    const hasLinks = orders.length > 0 || tasks.length > 0;
    const res = await ask({
      title: 'Удалить сотрудника «' + member.name + '»?',
      confirmLabel: 'Удалить',
      description:
        'Сотрудник будет перенесён в архив удалённых, откуда его можно восстановить. ' +
        (hasLinks
          ? 'Связано: ' + countLabel(orders.length, ['заказ-наряд', 'заказ-наряда', 'заказ-нарядов']) + ', ' +
            countLabel(tasks.length, ['задача', 'задачи', 'задач']) + '. Документы останутся. '
          : 'Заказ-нарядов и задач у сотрудника нет. ') +
        (accruals ? 'Начисления зарплаты (' + accruals + ') сохранятся.' : ''),
      choice: hasLinks ? {
        label: 'Что сделать со связанными заказами и задачами',
        value: '__none__',
        options: [
          { value: '__none__', label: 'Снять назначение — «Не назначен»' },
          { value: '__keep__', label: 'Оставить имя сотрудника в истории' },
          ...others.map((o) => ({ value: o.id, label: 'Передать: ' + o.name })),
        ],
      } : undefined,
    });
    if (res.result !== 'confirm') return false;
    runDeletion(() => {
      handleDeleteStaff(id);
      if (hasLinks && res.choice !== '__keep__') {
        const target = others.find((o) => o.id === res.choice);
        const nextId = target?.id ?? '';
        const nextName = target?.name ?? 'Не назначен';
        setCrm((prev) => {
          const nextTasks = prev.tasks.map((t) => ({
            ...t,
            ...(t.assigneeId === id ? { assigneeId: nextId, assigneeName: nextName } : {}),
            ...(t.responsibleId === id ? { responsibleId: nextId, responsibleName: nextName } : {}),
          }));
          const nextOrders = prev.workOrders.map((w) => ({
            ...w,
            ...(w.responsibleIds ? {
              responsibleIds: Array.from(new Set(w.responsibleIds.flatMap((r) => (r === id ? (nextId ? [nextId] : []) : [r])))),
            } : {}),
            services: w.services.map((l) => (l.executorId === id ? { ...l, executorId: nextId, executorName: nextName } : l)),
          }));
          return { ...prev, tasks: nextTasks, workOrders: mirrorTasksIntoOrders(nextOrders, nextTasks) };
        });
      }
    }, 'Удалено: сотрудник «' + member.name + '» перенесён в архив');
    return true;
  };

  const requestDeleteTask = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const t = s.tasks.find((x) => x.id === id);
    if (!t) return false;
    const ok = await confirm({
      title: 'Удалить задачу «' + t.title + '»?',
      description: t.workOrderId
        ? 'Задача исчезнет из задачника и из заказ-наряда №' + (t.workOrderNumber || '') + '. Сам заказ-наряд останется.'
        : 'Задача исчезнет из задачника. Другие документы не изменятся.',
    });
    if (!ok) return false;
    runDeletion(() => handleDeleteTask(id));
    return true;
  };

  const requestDeleteService = async (id: string): Promise<boolean> => {
    const s = crmRef.current;
    const svc = s.services.find((x) => x.id === id);
    if (!svc) return false;
    const orders = s.workOrders.filter((w) => w.services.some((l) => l.serviceId === id)).length;
    const linked = s.services.filter((x) => x.id !== id && (x.linkedServiceIds ?? []).includes(id)).length;
    if (orders || linked) {
      const others = s.services.filter((x) => x.id !== id);
      const usage = [
        orders ? countLabel(orders, ['заказ-наряд', 'заказ-наряда', 'заказ-нарядов']) : '',
        linked ? countLabel(linked, ['связанная услуга', 'связанные услуги', 'связанных услуг']) : '',
      ].filter(Boolean).join(', ');
      if (!others.length) {
        await ask({
          kind: 'blocked',
          title: 'Нельзя удалить услугу «' + svc.name + '»',
          description: 'Услуга используется: ' + usage + '. Создайте другую услугу, чтобы перенести на неё связи.',
        });
        return false;
      }
      const res = await ask({
        title: 'Удалить услугу «' + svc.name + '»?',
        description: 'Услуга используется: ' + usage + '. Просто удалить её нельзя. Выберите услугу, на которую перенести связи: строки заказ-нарядов сохранят количество и цену, но получат название выбранной услуги.',
        confirmLabel: 'Перенести и удалить',
        choice: {
          label: 'Перенести связи на услугу',
          value: '',
          required: true,
          options: [{ value: '', label: 'Выберите услугу…' }, ...others.map((o) => ({ value: o.id, label: o.name }))],
        },
      });
      if (res.result !== 'confirm' || !res.choice) return false;
      runDeletion(() => {
        setCrm((prev) => {
          const merged = mergeServices(prev.services, prev.workOrders, id, res.choice);
          return { ...prev, services: merged.services, workOrders: merged.workOrders };
        });
      });
      return true;
    }
    const ok = await confirm({
      title: 'Удалить услугу «' + svc.name + '»?',
      description: 'Услуга не используется в заказ-нарядах. Она будет удалена из справочника. После закрытия уведомления удаление нельзя отменить.',
    });
    if (!ok) return false;
    runDeletion(() => handleDeleteService(id));
    return true;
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
          startHour * 60,
          Math.min(endHour * 60 - duration, slotStartMin)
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
    currentDate === todayISO && nowMin >= startHour * 60 && nowMin <= endHour * 60;
  const nowLinePct = ((nowMin - startHour * 60) / totalMins) * 100;

  const weekStartISO = getWeekStart(currentDate);
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStartISO, i)),
    [weekStartISO]
  );

  const monthCells = useMemo(() => getMonthGrid(currentDate), [currentDate]);

  return (
    <CalendarSettingsProvider value={crm.settings.calendarSettings}>
    <div className={"app-shell density-" + (crm.settings.interfaceSettings?.density || "normal")}>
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
          <div className="brand" onClick={() => navigateTo('calendar')}>
            <span className="brand-badge">
              <TruckLogoIcon />
            </span>
            {crm.settings.companyLogo ? <img className="brand-logo" src={crm.settings.companyLogo} alt="" /> : null}<span className="brand-name">{crm.settings.companyName || 'ГАЗ-Сервис №1'}</span>
          </div>
          <nav className="topbar-nav" aria-label="Основное меню">
            {NAV_ITEMS.filter((it) => canAccessSection(crm.settings.activeRoleId, it.id, crm.settings)).map((item) => (
              <button
                key={item.id}
                type="button"
                className={`topbar-link ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => navigateTo(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>
        </div>

        <div className="topbar-right">
          <select
            aria-label="Предпросмотр роли доступа"
            title="Переключатель роли для предпросмотра прав доступа Splus"
            className="topbar-backup-btn desktop-only"
            style={{ paddingRight: 10 }}
            value={crm.settings.activeRoleId ?? 'admin'}
            onChange={(e) => {
              const nextRole = e.target.value as RoleId;
              handleUpdateSettings({ ...crm.settings, activeRoleId: nextRole });
              showToast(`Роль предпросмотра: ${ROLE_LABELS[nextRole]}`);
            }}
          >
            {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
              <option key={r} value={r} style={{ color: '#0f172a' }}>
                Роль: {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="topbar-backup-btn"
            title="Глобальные настройки CRM (Splus)"
            onClick={() => openSettings('general')}
          >
            ⚙ Настройки
          </button>
          <button
            type="button"
            className="topbar-backup-btn desktop-only"
            onClick={() => setBackupOpen(true)}
          >
            Бэкап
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
            <label className="mobile-drawer-role">
              <span>Роль доступа</span>
              <select
                aria-label="Предпросмотр роли доступа"
                value={crm.settings.activeRoleId ?? 'admin'}
                onChange={(e) => {
                  const nextRole = e.target.value as RoleId;
                  handleUpdateSettings({ ...crm.settings, activeRoleId: nextRole });
                }}
              >
                {(Object.keys(ROLE_LABELS) as RoleId[]).map((r) => (
                  <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                ))}
              </select>
            </label>
            <div className="mobile-drawer-links">
              {NAV_ITEMS.filter((it) => canAccessSection(crm.settings.activeRoleId, it.id, crm.settings)).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`drawer-item ${active ? 'active' : ''}`}
                    onClick={() => {
                      navigateTo(item.id);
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
          {NAV_ITEMS.filter((it) => canAccessSection(crm.settings.activeRoleId, it.id, crm.settings)).map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                className={`sidebar-item ${active ? 'active' : ''}`}
                onClick={() => navigateTo(item.id)}
              >
                <Icon active={active} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Main Content */}
        <main className="main-content">
          {!canEditSection(crm.settings.activeRoleId, activeTab, crm.settings) && (
            <div className="section-readonly-banner" role="status">Только просмотр: у текущей роли нет права изменять этот раздел.</div>
          )}
          <fieldset className="section-fieldset" disabled={!canEditSection(crm.settings.activeRoleId, activeTab, crm.settings)}>
          {activeTab === 'settings' && (
            <SettingsSection
              crm={crm}
              initialGroup={settingsGroup}
              onSave={(next) => setCrm(next)}
              onRestore={(restored) => {
                setCrm(restored);
                showToast('База CRM восстановлена из резервной копии JSON');
              }}
              onResetDemo={handleResetDemo}
              onDeleteOrderStatus={handleDeleteOrderStatus}
            />
          )}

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
              onDeleteWorkOrder={requestDeleteWorkOrder}
              onChangeWorkOrderStatus={requestChangeWorkOrderStatus}
              onOpenSettings={() => openSettings('orders')}
            />
          )}

          {activeTab === 'sales' && (
            <SalesTab
              sales={crm.sales}
              customerOrders={crm.customerOrders ?? []}
              clients={crm.clients}
              warehouse={crm.warehouse}
              settings={crm.settings}
              onSaveSale={handleSaveSale}
              onDeleteSale={requestDeleteSale}
              onSaveCustomerOrder={handleSaveCustomerOrder}
              onDeleteCustomerOrder={requestDeleteCustomerOrder}
              onConvertOrderToSale={handleConvertOrderToSale}
            />
          )}

          {activeTab === 'warehouse' && (
            <WarehouseTab
              warehouse={crm.warehouse}
              workOrders={crm.workOrders}
              receipts={crm.receipts}
              adjustments={crm.adjustments}
              transfers={crm.transfers ?? []}
              supplierOrders={crm.supplierOrders}
              stockLots={crm.stockLots ?? []}
              settings={crm.settings}
              categories={crm.warehouseCategories ?? []}
              onAddCategory={(name, parentPath) => {
                const res = addCategory(
                  crm.warehouseCategories ?? [],
                  crm.warehouse.map((w) => w.category),
                  name,
                  parentPath ?? null
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({ ...prev, warehouseCategories: res.categories }));
                showToast('Сохранено: категория «' + name.trim() + '»');
                return null;
              }}
              onRenameCategory={(path, newName) => {
                const res = renameCategory(
                  crm.warehouseCategories ?? [],
                  crm.warehouse.map((w) => w.category),
                  path,
                  newName
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({
                  ...prev,
                  warehouseCategories: res.categories,
                  warehouse: prev.warehouse.map((w, i) => ({
                    ...w,
                    category: res.itemCategories[i] ?? w.category,
                  })),
                }));
                showToast('Сохранено: категория «' + newName.trim() + '»');
                return null;
              }}
              onDeleteCategory={(path) => {
                const res = deleteCategory(
                  crm.warehouseCategories ?? [],
                  crm.warehouse.map((w) => w.category),
                  path
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({
                  ...prev,
                  warehouseCategories: res.categories,
                  warehouse: prev.warehouse.map((w, i) => ({
                    ...w,
                    category: res.itemCategories[i] ?? w.category,
                  })),
                }));
                return null;
              }}
              onSaveItem={handleSaveWarehouseItem}
              onDeleteItem={requestDeleteWarehouseItem}
              onRestoreItem={handleRestoreWarehouseItem}
              onPermanentDeleteItem={requestPermanentDeleteWarehouseItem}
              onAddReceipt={handleAddReceipt}
              onAddMultiAdjustment={handleAddMultiAdjustment}
              onAddTransfer={handleAddTransfer}
              onCreateSupplierOrder={handleCreateSupplierOrder}
              onReceiveSupplierOrder={handleReceiveSupplierOrder}
            />
          )}

          {activeTab === 'services' && (
            <ServicesTab
              services={crm.services}
              warehouse={crm.warehouse}
              staff={crm.staff}
              settings={crm.settings}
              categories={crm.serviceCategories ?? []}
              complexities={crm.settings.complexities}
              onAddCategory={(name, parentPath) => {
                const res = addCategory(
                  crm.serviceCategories ?? [],
                  crm.services.map((s) => s.category),
                  name,
                  parentPath ?? null
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({ ...prev, serviceCategories: res.categories }));
                showToast('Сохранено: категория «' + name.trim() + '»');
                return null;
              }}
              onRenameCategory={(path, newName) => {
                const res = renameCategory(
                  crm.serviceCategories ?? [],
                  crm.services.map((s) => s.category),
                  path,
                  newName
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({
                  ...prev,
                  serviceCategories: res.categories,
                  services: prev.services.map((s, i) => ({
                    ...s,
                    category: res.itemCategories[i] ?? s.category,
                  })),
                }));
                showToast('Сохранено: категория «' + newName.trim() + '»');
                return null;
              }}
              onDeleteCategory={(path) => {
                const res = deleteCategory(
                  crm.serviceCategories ?? [],
                  crm.services.map((s) => s.category),
                  path
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({
                  ...prev,
                  serviceCategories: res.categories,
                  services: prev.services.map((s, i) => ({
                    ...s,
                    category: res.itemCategories[i] ?? s.category,
                  })),
                }));
                return null;
              }}
              onSaveService={handleSaveService}
              onDeleteService={requestDeleteService}
              onMergeServices={handleMergeServices}
            />
          )}

          {activeTab === 'clients' && (
            <ContractorsTab
              clients={crm.clients}
              workOrders={crm.workOrders}
              sales={crm.sales}
              discountCards={crm.settings.discountCards}
              settings={crm.settings}
              categories={crm.contractorCategories ?? []}
              onAddCategory={(name, parentPath) => {
                const res = addCategory(
                  ['Клиенты', 'Корпоративные клиенты', 'Поставщики', ...(crm.contractorCategories ?? [])],
                  crm.clients.map((c) => c.category || 'Клиенты'),
                  name,
                  parentPath ?? null
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({ ...prev, contractorCategories: res.categories }));
                showToast('Сохранено: категория «' + name.trim() + '»');
                return null;
              }}
              onRenameCategory={(path, newName) => {
                const res = renameCategory(
                  ['Клиенты', 'Корпоративные клиенты', 'Поставщики', ...(crm.contractorCategories ?? [])],
                  crm.clients.map((c) => c.category || 'Клиенты'),
                  path,
                  newName
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({
                  ...prev,
                  contractorCategories: res.categories,
                  clients: prev.clients.map((c, i) => ({
                    ...c,
                    category: res.itemCategories[i] ?? c.category,
                  })),
                }));
                showToast('Сохранено: категория «' + newName.trim() + '»');
                return null;
              }}
              onDeleteCategory={(path) => {
                const res = deleteCategory(
                  ['Клиенты', 'Корпоративные клиенты', 'Поставщики', ...(crm.contractorCategories ?? [])],
                  crm.clients.map((c) => c.category || 'Клиенты'),
                  path
                );
                if (!res.ok) return res.error;
                setCrm((prev) => ({
                  ...prev,
                  contractorCategories: res.categories,
                  clients: prev.clients.map((c, i) => ({
                    ...c,
                    category: res.itemCategories[i] ?? c.category,
                  })),
                }));
                return null;
              }}
              onSaveClient={handleSaveClient}
              onDeleteClient={requestDeleteClient}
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
            <StaffTab
              staff={crm.staff}
              workOrders={crm.workOrders}
              sales={crm.sales}
              services={crm.services}
              settings={crm.settings}
              salaryAccruals={crm.salaryAccruals ?? []}
              salaryPayouts={crm.salaryPayouts ?? []}
              timesheets={crm.timesheets ?? []}
              onSaveStaff={handleSaveStaff}
              onDeleteStaff={requestDeleteStaff}
              onRestoreStaff={handleRestoreStaff}
              onAddAccrual={handleAddAccrual}
              onAddPayout={handleAddPayout}
              onUpdateTimesheetCell={handleUpdateTimesheetCell}
            />
          )}

          {activeTab === 'tasks' && (
            <TasksTab
              tasks={crm.tasks}
              staff={crm.staff}
              workOrders={crm.workOrders}
              clients={crm.clients}
              taskSettings={
                crm.taskSettings ?? {
                  types: ['Согласование', 'Заказ запчастей', 'Звонок клиенту', 'Контроль качества', 'Общая'],
                  templates: [],
                  messages: [],
                }
              }
              onSaveTask={handleSaveTask}
              onDeleteTask={requestDeleteTask}
              onUpdateTaskSettings={handleUpdateTaskSettings}
              onOpenWorkOrder={(wo) => {
                setEditingWorkOrder(wo);
                setWoModalOpen(true);
              }}
            />
          )}

          {activeTab === 'reports' && (
            <ReportsTab
              warehouse={crm.warehouse}
              workOrders={crm.workOrders}
              sales={crm.sales}
              clients={crm.clients}
              staff={crm.staff}
              tasks={crm.tasks}
              receipts={crm.receipts}
              adjustments={crm.adjustments}
              transfers={crm.transfers ?? []}
              salaryAccruals={crm.salaryAccruals ?? []}
              timesheets={crm.timesheets ?? []}
              services={crm.services}
              supplierOrders={crm.supplierOrders}
              customerOrders={crm.customerOrders ?? []}
              settings={crm.settings}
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

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 13, cursor: 'pointer', padding: '5px 10px', borderRadius: 8, border: '1px solid var(--border)', background: showCalendarTasks ? '#eff6ff' : '#fff' }}>
                    <input
                      type="checkbox"
                      checked={showCalendarTasks}
                      onChange={(e) => setShowCalendarTasks(e.target.checked)}
                    />
                    <span>Показать задачи</span>
                  </label>
                  <button
                    type="button"
                    className="btn-outline"
                    title="Настройки календаря (рабочие часы, интервал, посты)"
                    onClick={() => openSettings('calendar')}
                  >
                    ⚙ Календарь ({crm.settings.calendarSettings?.dayStepMinutes ?? 30}м)
                  </button>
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
              {showCalendarTasks && (() => {
                const calTasks = crm.tasks.filter(
                  (t) => !t.cancelled && (view === 'day' ? t.dueDate === currentDate : true)
                );
                return (
                  <div style={{ padding: '8px 12px', marginBottom: 10, borderRadius: 8, background: '#eff6ff', border: '1px solid #bfdbfe', display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                    <strong style={{ fontSize: 12, color: '#1e40af' }}>Задачи ({calTasks.length}):</strong>
                    {calTasks.length === 0 ? (
                      <span style={{ fontSize: 12, color: '#64748b' }}>На выбранную дату задач нет</span>
                    ) : (
                      calTasks.slice(0, 6).map((t) => (
                        <span
                          key={t.id}
                          style={{ fontSize: 12, padding: '2px 8px', borderRadius: 6, background: t.done ? '#dcfce7' : '#fff', border: '1px solid #cbd5e1', color: '#0f172a' }}
                        >
                          {t.done ? '✓ ' : '• '}{t.title}{t.dueDate ? ` (${t.dueDate})` : ''}
                        </span>
                      ))
                    )}
                  </div>
                );
              })()}

              {view === 'day' && (
                <>
                  <div className="day-grid-wrap desktop-only">
                    <div className="day-grid">
                      {/* Header row */}
                      <div className="day-grid-header">
                        <div className="post-col-head">Посты</div>
                        <div className="hours-head-track">
                          {hours.map((h) => (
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
                                  {hours.map((h) =>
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
                                              endMin: Math.min(endHour * 60, slotMin + 120),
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
                                  const leftPct = ((b.startMin - startHour * 60) / totalMins) * 100;
                                  const widthPct = ((b.endMin - b.startMin) / totalMins) * 100;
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
                                      {formatMin(b.startMin)} {b.vehicle} ({b.plate})
                                    </div>
                                    <div className="week-card-line2">{b.client}</div>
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
          </fieldset>
        </main>
      </div>

      {/* Quick Booking Modal */}
      <BookingModal
        open={modalOpen}
        posts={activePosts}
        statuses={activeStatuses}
        vehicleModels={crm.settings.vehicleModels}
        onConfigureStatuses={() => openStatusSettings('booking')}
        mode={modalMode}
        initial={modalInitial}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveBooking}
        onDelete={requestDeleteBooking}
        onOpenWorkOrder={(b) => openWorkOrderFromBooking(crmRef.current.bookings.find((x) => x.id === b.id) ?? b)}
      />

      {/* Full Relational Work Order Modal */}
      <WorkOrderModal
        open={woModalOpen}
        allWorkOrders={crm.workOrders}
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
        onDelete={requestDeleteWorkOrder}
        onQuickCreateClient={handleAddClient}
        onConfigureStatuses={() => openStatusSettings('orders')}
      />

      {/* Orders & CRM Settings Modal */}
      {false && <OrderSettingsModal
        open={settingsModalOpen}
        initialSection={settingsSection}
        initialStatusFocus={settingsStatusFocus}
        statusUsage={{ bookings: crm.bookings, workOrders: crm.workOrders }}
        crmData={crm}
        onDeleteOrderStatus={handleDeleteOrderStatus}
        settings={crm.settings}
        clients={crm.clients}
        onClose={() => setSettingsModalOpen(false)}
        onUpdateSettings={handleUpdateSettings}
        onAddVehicleToFirstClient={handleAddVehicleToFirstClient}
      />}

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
    </div>
    </CalendarSettingsProvider>
  );
};

export default App;
