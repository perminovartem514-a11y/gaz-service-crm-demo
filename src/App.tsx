import React, { useState, useEffect, useMemo } from 'react';
import {
  Booking,
  CalendarView,
  END_HOUR,
  NavTab,
  POSTS,
  START_HOUR,
  STATUSES,
  STATUS_MAP,
  StatusId,
  addDays,
  formatDateISO,
  formatDayTitle,
  formatMin,
  formatMonthTitle,
  formatWeekTitle,
  getWeekStart,
  parseDateISO,
} from './types';
import { buildDemoBookings } from './demoData';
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
import { OtherTabs } from './components/OtherTabs';

const STORAGE_KEY = 'gaz_service_crm_demo_v1';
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

function loadInitialBookings(): Booking[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return buildDemoBookings();
}

function getMonthGrid(anchorISO: string): { date: string; inMonth: boolean; dayNum: number }[] {
  const d = parseDateISO(anchorISO);
  const year = d.getFullYear();
  const month = d.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday = 0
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
  let cursor = 9 * 60; // show free gaps starting from 09:00 or between bookings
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

export const App: React.FC = () => {
  const todayISO = useMemo(() => formatDateISO(new Date()), []);
  const [bookings, setBookings] = useState<Booking[]>(loadInitialBookings);
  const [activeTab, setActiveTab] = useState<NavTab>('calendar');
  const [view, setView] = useState<CalendarView>('day');
  const [currentDate, setCurrentDate] = useState<string>(todayISO);
  const [search, setSearch] = useState('');
  const [postFilter, setPostFilter] = useState<number>(0); // 0 = all
  const [statusFilter, setStatusFilter] = useState<StatusId | 'all'>('all');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Drag & drop state
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverKey, setDragOverKey] = useState<string | null>(null);

  // Toast notification
  const [toast, setToast] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [modalInitial, setModalInitial] = useState<Partial<Booking>>({});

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
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bookings));
    } catch {
      // ignore
    }
  }, [bookings]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2800);
  };

  // Filtered bookings across whole dataset (for «Показано: N» and all views)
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

  const visiblePosts = useMemo(
    () => (postFilter === 0 ? POSTS : POSTS.filter((p) => p.id === postFilter)),
    [postFilter]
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
      postId: (postFilter || 1) as 1 | 2 | 3,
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

  const handleSaveBooking = (data: Omit<Booking, 'id' | 'orderNumber'>, existingId?: string) => {
    if (existingId) {
      setBookings((prev) =>
        prev.map((b) => (b.id === existingId ? { ...b, ...data } : b))
      );
      showToast('Запись обновлена');
    } else {
      const nextNum = 104 + bookings.length;
      const newBooking: Booking = {
        ...data,
        id: `b-${Date.now()}`,
        orderNumber: `ЗН-0${nextNum}`,
      };
      setBookings((prev) => [...prev, newBooking]);
      showToast(`Создана запись ${newBooking.orderNumber} (${newBooking.vehicle})`);
    }
    setModalOpen(false);
  };

  const handleQuickStatus = (id: string, status: StatusId) => {
    setBookings((prev) => prev.map((b) => (b.id === id ? { ...b, status } : b)));
    showToast(`Статус изменён: ${STATUS_MAP[status].label}`);
  };

  const handleDeleteBooking = (id: string) => {
    setBookings((prev) => prev.filter((b) => b.id !== id));
    setModalOpen(false);
    showToast('Запись удалена');
  };

  const handleResetDemo = () => {
    const fresh = buildDemoBookings(todayISO);
    setBookings(fresh);
    setCurrentDate(todayISO);
    setSearch('');
    setPostFilter(0);
    setStatusFilter('all');
    localStorage.removeItem(STORAGE_KEY);
    showToast('Демо-данные сброшены');
  };

  // Drag & Drop handlers on Desktop Day Grid
  const handleDropOnCell = (postId: 1 | 2 | 3, slotStartMin: number) => {
    if (!draggingId) return;
    setBookings((prev) =>
      prev.map((b) => {
        if (b.id !== draggingId) return b;
        const duration = Math.max(30, b.endMin - b.startMin);
        const clampedStart = Math.max(START_HOUR * 60, Math.min(END_HOUR * 60 - duration, slotStartMin));
        const newEnd = clampedStart + duration;
        showToast(`Перенесено: Пост №${postId}, ${formatMin(clampedStart)}–${formatMin(newEnd)}`);
        return {
          ...b,
          postId,
          date: currentDate,
          startMin: clampedStart,
          endMin: newEnd,
          master: POSTS.find((p) => p.id === postId)?.master || b.master,
        };
      })
    );
    setDraggingId(null);
    setDragOverKey(null);
  };

  const dateTitle =
    view === 'day'
      ? formatDayTitle(currentDate)
      : view === 'week'
      ? formatWeekTitle(currentDate)
      : formatMonthTitle(currentDate);

  // Current time line position in Day Grid
  const showNowLine =
    currentDate === todayISO && nowMin >= START_HOUR * 60 && nowMin <= END_HOUR * 60;
  const nowLinePct = ((nowMin - START_HOUR * 60) / TOTAL_MINS) * 100;

  // Week days
  const weekStartISO = getWeekStart(currentDate);
  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDays(weekStartISO, i)),
    [weekStartISO]
  );

  // Month grid
  const monthCells = useMemo(() => getMonthGrid(currentDate), [currentDate]);

  return (
    <div className="app-shell">
      {/* Top Dark Header */}
      <header className="topbar">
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
            </div>
          </div>
        </div>
      )}

      <div className="app-body">
        {/* Desktop Left Sidebar */}
        <aside className="sidebar" aria-label="Боковая панель">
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
          {activeTab !== 'calendar' ? (
            <OtherTabs
              tab={activeTab}
              bookings={bookings}
              onEditBooking={openEdit}
              onQuickStatus={handleQuickStatus}
              onCreateNew={() => openCreate()}
            />
          ) : (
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
                  {([
                    { id: 'day', label: 'День' },
                    { id: 'week', label: 'Неделя' },
                    { id: 'month', label: 'Месяц' },
                  ] as const).map((v) => (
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

                  {/* Desktop post dropdown */}
                  <select
                    className="post-select desktop-only"
                    value={postFilter}
                    onChange={(e) => setPostFilter(Number(e.target.value))}
                    aria-label="Фильтр по посту"
                  >
                    <option value={0}>Все посты</option>
                    {POSTS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>

                  {/* Mobile status dropdown */}
                  <select
                    className="status-select mobile-only"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as StatusId | 'all')}
                    aria-label="Фильтр по статусу"
                  >
                    <option value="all">Все статусы</option>
                    {STATUSES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="actions-right">
                  <button type="button" className="btn-primary" onClick={() => openCreate()}>
                    + Новая запись
                  </button>
                  <button type="button" className="btn-outline" onClick={handleResetDemo}>
                    Сбросить демо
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
                {POSTS.map((p) => (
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
                {STATUSES.map((s) => {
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
                                  const st = STATUS_MAP[b.status];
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
                              const st = STATUS_MAP[b.status];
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
                                const st = STATUS_MAP[b.status];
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
                                style={{ backgroundColor: STATUS_MAP[b.status].color }}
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

      {/* Booking Modal */}
      <BookingModal
        open={modalOpen}
        mode={modalMode}
        initial={modalInitial}
        onClose={() => setModalOpen(false)}
        onSave={handleSaveBooking}
        onQuickStatus={handleQuickStatus}
        onDelete={handleDeleteBooking}
      />

      {/* Toast */}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
};

export default App;
