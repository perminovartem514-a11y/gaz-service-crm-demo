import { SettingsSelect } from './SettingsControls';
import React, { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export type ConfirmResult = 'confirm' | 'alternative' | 'cancel';

export interface ConfirmChoice {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  required?: boolean;
}

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  details?: React.ReactNode;
  kind?: 'delete' | 'unsaved' | 'action' | 'blocked';
  confirmLabel?: string;
  cancelLabel?: string;
  alternativeLabel?: string;
  choice?: ConfirmChoice;
  onChoiceChange?: (value: string) => void;
  /** Render extra content that can update a choice. */
  renderChoice?: (value: string, setValue: (v: string) => void) => React.ReactNode;
}

export interface ConfirmDialogProps extends ConfirmOptions {
  onResolve: (result: ConfirmResult, choice?: string) => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  title,
  description,
  details,
  kind = 'delete',
  confirmLabel,
  cancelLabel,
  alternativeLabel,
  choice,
  renderChoice,
  onResolve,
}) => {
  const titleId = useId();
  const descId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const [choiceValue, setChoiceValue] = useState(choice?.value ?? '');
  const resolved = useRef(false);
  const resolveRef = useRef(onResolve);
  resolveRef.current = onResolve;

  const finish = useCallback((result: ConfirmResult, value?: string) => {
    if (resolved.current) return;
    resolved.current = true;
    resolveRef.current(result, value);
  }, []);

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    cancelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        finish('cancel');
        return;
      }
      if (e.key === 'Enter') {
        const target = e.target as HTMLElement | null;
        // Enter never confirms a destructive or irreversible action.
        if (target && target.closest('[data-confirm-action="confirm"]')) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          return;
        }
        if (target && target.tagName === 'SELECT') {
          e.stopPropagation();
          return;
        }
        e.stopPropagation();
        return;
      }
      if (e.key === 'Tab') {
        const root = dialogRef.current;
        if (!root) return;
        const focusable = Array.from(
          root.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])')
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        } else if (!root.contains(document.activeElement)) {
          e.preventDefault();
          first.focus();
        }
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (previous && document.contains(previous)) previous.focus({ preventScroll: true });
    };
  }, [finish]);

  const blocked = kind === 'blocked';
  const unsaved = kind === 'unsaved';
  const primaryLabel = confirmLabel ?? (unsaved ? 'Сохранить' : kind === 'action' ? 'Продолжить' : 'Удалить');
  const choiceMissing = Boolean(choice?.required && !choiceValue);

  return createPortal(
    <div
      className="crm-confirm-backdrop no-print"
      data-crm-confirm="true"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) finish('cancel');
      }}
    >
      <div
        ref={dialogRef}
        className="crm-confirm settings-controls"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <div className="crm-confirm-handle" aria-hidden="true" />
        <div className="crm-confirm-body">
          <div className={'crm-confirm-icon crm-confirm-icon-' + kind} aria-hidden="true">
            {unsaved ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9" /><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" /></svg>
            ) : blocked ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            ) : kind === 'action' ? (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 9v4" /><path d="M12 17h.01" /><path d="M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" /></svg>
            ) : (
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 6h18" /><path d="M8 6V4h8v2" /><path d="M19 6l-1 14H6L5 6" /><path d="M10 11v6M14 11v6" /></svg>
            )}
          </div>
          <div className="crm-confirm-text">
            <h2 id={titleId}>{title}</h2>
            <div id={descId} className="crm-confirm-description">
              {description}
              {details}
            </div>
            {choice && (
              <label className="crm-confirm-choice">
                <span>{choice.label}</span>
                <SettingsSelect value={choiceValue} onChange={(e) => setChoiceValue(e.target.value)}>
                  {choice.options.map((o) => (
                    <option key={o.value} value={o.value}>{o.label}</option>
                  ))}
                </SettingsSelect>
              </label>
            )}
            {renderChoice && renderChoice(choiceValue, setChoiceValue)}
          </div>
        </div>
        <div className={'crm-confirm-actions' + (unsaved ? ' crm-confirm-actions-unsaved' : '')}>
          <button
            ref={cancelRef}
            type="button"
            className="crm-confirm-btn crm-confirm-cancel"
            onClick={() => finish('cancel')}
          >
            {cancelLabel ?? (unsaved ? 'Продолжить редактирование' : blocked ? 'Понятно' : 'Отмена')}
          </button>
          {alternativeLabel && (
            <button
              type="button"
              className="crm-confirm-btn crm-confirm-alternative"
              onClick={() => finish('alternative', choiceValue)}
            >
              {alternativeLabel}
            </button>
          )}
          {!blocked || confirmLabel ? (
            <button
              type="button"
              data-confirm-action="confirm"
              className={'crm-confirm-btn ' + (kind === 'delete' ? 'crm-confirm-danger' : 'crm-confirm-primary')}
              disabled={choiceMissing}
              onClick={() => finish('confirm', choiceValue)}
            >
              {primaryLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>,
    document.body
  );
};

export interface CrmToast {
  id: number;
  message: string;
  tone: 'success' | 'info' | 'error';
  undo?: () => void;
}

interface ConfirmContextValue {
  ask: (options: ConfirmOptions) => Promise<{ result: ConfirmResult; choice: string }>;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  notify: (message: string, options?: { tone?: CrmToast['tone']; undo?: () => void; duration?: number }) => void;
  registerUndoTracker: (tracker: ((label?: string) => void) | null) => void;
  trackUndo: (label?: string) => void;
  isDialogOpen: () => boolean;
}

const ConfirmContext = createContext<ConfirmContextValue | null>(null);

interface QueueItem {
  id: number;
  options: ConfirmOptions;
  resolve: (v: { result: ConfirmResult; choice: string }) => void;
}

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [toast, setToast] = useState<CrmToast | null>(null);
  const seq = useRef(0);
  const timer = useRef<number | null>(null);
  const tracker = useRef<((label?: string) => void) | null>(null);
  const openRef = useRef(false);
  openRef.current = queue.length > 0;

  const ask = useCallback((options: ConfirmOptions) => {
    return new Promise<{ result: ConfirmResult; choice: string }>((resolve) => {
      seq.current += 1;
      const id = seq.current;
      setQueue((q) => {
        // Ignore repeated clicks on the same action while its dialog is open.
        if (q.some((item) => item.options.title === options.title)) {
          resolve({ result: 'cancel', choice: '' });
          return q;
        }
        return [...q, { id, options, resolve }];
      });
    });
  }, []);

  const confirm = useCallback(async (options: ConfirmOptions) => {
    const res = await ask(options);
    return res.result === 'confirm';
  }, [ask]);

  const notify = useCallback((message: string, options?: { tone?: CrmToast['tone']; undo?: () => void; duration?: number }) => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    seq.current += 1;
    const id = seq.current;
    setToast({ id, message, tone: options?.tone ?? 'success', undo: options?.undo });
    timer.current = window.setTimeout(() => {
      setToast((t) => (t && t.id === id ? null : t));
      timer.current = null;
    }, options?.duration ?? (options?.undo ? 6000 : 3200));
  }, []);

  const registerUndoTracker = useCallback((fn: ((label?: string) => void) | null) => {
    tracker.current = fn;
  }, []);
  const trackUndo = useCallback((label?: string) => {
    tracker.current?.(label);
  }, []);
  const isDialogOpen = useCallback(() => openRef.current, []);

  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  const value = useMemo(
    () => ({ ask, confirm, notify, registerUndoTracker, trackUndo, isDialogOpen }),
    [ask, confirm, notify, registerUndoTracker, trackUndo, isDialogOpen]
  );

  const current = queue[0];

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {current && (
        <ConfirmDialog
          key={current.id}
          {...current.options}
          onResolve={(result, choice = '') => {
            setQueue((q) => q.filter((item) => item.id !== current.id));
            current.resolve({ result, choice });
          }}
        />
      )}
      {toast && createPortal(
        <div className={'crm-toast crm-toast-' + toast.tone + ' no-print'} role="status" aria-live="polite" key={toast.id}>
          <span className="crm-toast-dot" aria-hidden="true">
            {toast.tone === 'error' ? '!' : '✓'}
          </span>
          <span className="crm-toast-message">{toast.message}</span>
          {toast.undo && (
            <button
              type="button"
              className="crm-toast-undo"
              onClick={() => {
                const undo = toast.undo;
                setToast(null);
                if (timer.current !== null) window.clearTimeout(timer.current);
                undo?.();
              }}
            >
              Отменить
            </button>
          )}
          <button
            type="button"
            className="crm-toast-close"
            aria-label="Закрыть уведомление"
            onClick={() => setToast(null)}
          >
            ✕
          </button>
        </div>,
        document.body
      )}
    </ConfirmContext.Provider>
  );
};

export function useConfirm(): ConfirmContextValue {
  const ctx = useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm must be used inside ConfirmProvider');
  return ctx;
}

export function plural(n: number, forms: [string, string, string]): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last === 1) return forms[0];
  if (last >= 2 && last <= 4) return forms[1];
  return forms[2];
}

export function countLabel(n: number, forms: [string, string, string]): string {
  return n + ' ' + plural(n, forms);
}
