import { CrmTask, TaskBoardColumn, TaskPriority, TaskStatus, WorkOrder, WorkOrderTask } from '../types';

export function nowLocalIso(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function todayIso(now: Date = new Date()): string {
  return nowLocalIso(now).slice(0, 10);
}

export function isTaskDone(t: Pick<CrmTask, 'done' | 'status'>): boolean {
  return t.done || t.status === 'Выполнена';
}

export function isTaskOverdue(t: CrmTask, today: string = todayIso()): boolean {
  if (!t.dueDate || isTaskDone(t)) return false;
  return t.dueDate < today;
}

export function toWorkOrderTask(t: CrmTask): WorkOrderTask {
  return {
    id: t.id,
    title: t.title,
    assigneeId: t.assigneeId,
    assigneeName: t.assigneeName,
    done: isTaskDone(t),
    createdAt: t.createdAt,
    status: t.status,
    qty: t.qty ?? 1,
    price: t.price ?? 0,
  };
}

export function tasksForOrder(tasks: CrmTask[], orderId: string): WorkOrderTask[] {
  return tasks.filter((t) => t.workOrderId === orderId).map(toWorkOrderTask);
}

/** Keep legacy wo.tasks mirror in sync with the global task list. */
export function mirrorTasksIntoOrders(orders: WorkOrder[], tasks: CrmTask[]): WorkOrder[] {
  return orders.map((wo) => ({ ...wo, tasks: tasksForOrder(tasks, wo.id) }));
}

/**
 * Replace all tasks linked to an order with the list edited in WorkOrderModal.
 * Extra fields from Задачник (priority, due date, counterparty) are preserved by id.
 */
export function replaceOrderTasks(
  tasks: CrmTask[],
  order: Pick<WorkOrder, 'id' | 'clientId'>,
  draftTasks: WorkOrderTask[]
): CrmTask[] {
  const prevById = new Map(tasks.filter((t) => t.workOrderId === order.id).map((t) => [t.id, t]));
  const kept = tasks.filter((t) => t.workOrderId !== order.id);
  const next: CrmTask[] = draftTasks.map((dt) => {
    const prev = prevById.get(dt.id);
    const status: TaskStatus = dt.status ?? (dt.done ? 'Выполнена' : prev?.status ?? 'Новая');
    const done = dt.done || status === 'Выполнена';
    const merged: CrmTask = {
      id: dt.id,
      title: dt.title,
      assigneeId: dt.assigneeId,
      assigneeName: dt.assigneeName,
      status: done ? 'Выполнена' : status,
      done,
      priority: prev?.priority ?? 'normal',
      createdAt: dt.createdAt ?? prev?.createdAt ?? nowLocalIso(),
      workOrderId: order.id,
      qty: dt.qty ?? prev?.qty ?? 1,
      price: dt.price ?? prev?.price ?? 0,
    };
    const clientId = prev?.clientId ?? order.clientId;
    if (clientId) merged.clientId = clientId;
    if (prev?.dueDate) merged.dueDate = prev.dueDate;
    return merged;
  });
  return [...kept, ...next];
}

/** Build global tasks from tasks embedded in work orders (v3 -> v4 migration). */
export function collectTasksFromOrders(orders: WorkOrder[]): CrmTask[] {
  const out: CrmTask[] = [];
  const seen = new Set<string>();
  for (const wo of orders) {
    for (const t of wo.tasks ?? []) {
      if (seen.has(t.id)) continue;
      seen.add(t.id);
      const status: TaskStatus = t.status ?? (t.done ? 'Выполнена' : 'Новая');
      const task: CrmTask = {
        id: t.id,
        title: t.title,
        assigneeId: t.assigneeId ?? '',
        assigneeName: t.assigneeName ?? '',
        status: t.done ? 'Выполнена' : status,
        done: Boolean(t.done) || status === 'Выполнена',
        priority: 'normal',
        createdAt: t.createdAt ?? wo.createdAt ?? wo.startDateTime,
        workOrderId: wo.id,
        qty: t.qty ?? 1,
        price: t.price ?? 0,
      };
      if (wo.clientId) task.clientId = wo.clientId;
      out.push(task);
    }
  }
  return out;
}

export interface TaskFilter {
  search: string;
  status: TaskStatus | 'all' | 'open';
  assigneeId: string | 'all';
  priority: TaskPriority | 'all';
  overdueOnly: boolean;
  link: 'all' | 'order' | 'client' | 'none';
}

export function filterTasks(
  tasks: CrmTask[],
  f: TaskFilter,
  ctx: { orderNumbers?: Record<string, string>; clientNames?: Record<string, string>; today?: string } = {}
): CrmTask[] {
  const q = f.search.trim().toLowerCase();
  const today = ctx.today ?? todayIso();
  return tasks.filter((t) => {
    if (f.status === 'open' && isTaskDone(t)) return false;
    if (f.status !== 'all' && f.status !== 'open' && t.status !== f.status) return false;
    if (f.assigneeId !== 'all' && t.assigneeId !== f.assigneeId) return false;
    if (f.priority !== 'all' && t.priority !== f.priority) return false;
    if (f.overdueOnly && !isTaskOverdue(t, today)) return false;
    if (f.link === 'order' && !t.workOrderId) return false;
    if (f.link === 'client' && !t.clientId) return false;
    if (f.link === 'none' && (t.workOrderId || t.clientId)) return false;
    if (q) {
      const hay = [
        t.title,
        t.assigneeName,
        t.workOrderId ? ctx.orderNumbers?.[t.workOrderId] ?? '' : '',
        t.clientId ? ctx.clientNames?.[t.clientId] ?? '' : '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

const PRIORITY_ORDER: Record<TaskPriority, number> = { high: 0, normal: 1, low: 2 };

/** Open first, overdue first, then by due date, then priority. */
export function sortTasks(tasks: CrmTask[], today: string = todayIso()): CrmTask[] {
  return [...tasks].sort((a, b) => {
    const da = isTaskDone(a) ? 1 : 0;
    const db = isTaskDone(b) ? 1 : 0;
    if (da !== db) return da - db;
    const oa = isTaskOverdue(a, today) ? 0 : 1;
    const ob = isTaskOverdue(b, today) ? 0 : 1;
    if (oa !== ob) return oa - ob;
    const dueA = a.dueDate ?? '9999';
    const dueB = b.dueDate ?? '9999';
    if (dueA !== dueB) return dueA.localeCompare(dueB);
    if (PRIORITY_ORDER[a.priority] !== PRIORITY_ORDER[b.priority]) {
      return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    }
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export function toggleTaskDone(t: CrmTask): CrmTask {
  const done = !isTaskDone(t);
  return { ...t, done, status: done ? 'Выполнена' : 'Новая' };
}

export function getTaskBoardColumn(t: CrmTask, today: string = todayIso()): TaskBoardColumn {
  if (t.cancelled) return 'cancelled';
  if (isTaskDone(t)) return 'done';
  if (t.dueDate && t.dueDate < today) return 'overdue';
  return 'todo';
}

export function moveTaskToBoardColumn(
  t: CrmTask,
  col: TaskBoardColumn,
  today: string = todayIso()
): CrmTask {
  if (col === 'cancelled') {
    return { ...t, cancelled: true, done: false };
  }
  if (col === 'done') {
    return { ...t, cancelled: false, done: true, status: 'Выполнена' };
  }
  if (col === 'overdue') {
    const yesterday = new Date(today + 'T12:00:00');
    yesterday.setDate(yesterday.getDate() - 1);
    const yIso = yesterday.toISOString().slice(0, 10);
    return {
      ...t,
      cancelled: false,
      done: false,
      status: t.status === 'Выполнена' ? 'В работе' : t.status,
      dueDate: t.dueDate && t.dueDate < today ? t.dueDate : yIso,
    };
  }
  // todo
  const nextDue = t.dueDate && t.dueDate < today ? today : t.dueDate;
  return {
    ...t,
    cancelled: false,
    done: false,
    status: t.status === 'Выполнена' ? 'Новая' : t.status,
    ...(nextDue ? { dueDate: nextDue } : {}),
  };
}

export interface SplusTaskFilter {
  search: string;
  taskType: string | 'all';
  responsibleId: string | 'all';
  assigneeId: string | 'all';
  dateFrom: string;
  dateTo: string;
  myOnly: boolean;
  currentUserId?: string;
}

export function filterTasksSplus(
  tasks: CrmTask[],
  f: SplusTaskFilter,
  ctx: {
    orderNumbers?: Record<string, string>;
    orderPlates?: Record<string, string>;
    orderVins?: Record<string, string>;
    clientNames?: Record<string, string>;
    clientPhones?: Record<string, string>;
  } = {}
): CrmTask[] {
  const q = f.search.trim().toLowerCase();
  return tasks.filter((t) => {
    if (f.taskType !== 'all' && (t.taskType || 'Общая') !== f.taskType) return false;
    if (f.responsibleId !== 'all' && (t.responsibleId || '') !== f.responsibleId) return false;
    if (f.assigneeId !== 'all' && t.assigneeId !== f.assigneeId) return false;
    if (f.myOnly && f.currentUserId && t.assigneeId !== f.currentUserId && t.responsibleId !== f.currentUserId) {
      return false;
    }
    const due = t.dueDate ?? '';
    if (f.dateFrom && (!due || due < f.dateFrom)) return false;
    if (f.dateTo && (!due || due > f.dateTo)) return false;
    if (q) {
      const hay = [
        t.title,
        t.details ?? '',
        t.taskType ?? '',
        t.assigneeName,
        t.responsibleName ?? '',
        t.clientName ?? (t.clientId ? ctx.clientNames?.[t.clientId] ?? '' : ''),
        t.clientPhone ?? (t.clientId ? ctx.clientPhones?.[t.clientId] ?? '' : ''),
        t.vehiclePlate ?? (t.workOrderId ? ctx.orderPlates?.[t.workOrderId] ?? '' : ''),
        t.vehicleVin ?? (t.workOrderId ? ctx.orderVins?.[t.workOrderId] ?? '' : ''),
        t.workOrderNumber ?? (t.workOrderId ? ctx.orderNumbers?.[t.workOrderId] ?? '' : ''),
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
