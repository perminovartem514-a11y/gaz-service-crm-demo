import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { useConfirm } from './ConfirmDialog';

type SaveResult = boolean | void | Promise<boolean | void>;

export type FieldErrors = Record<string, string | false | null | undefined>;

export interface UnsavedOptions {
  id: string;
  open: boolean;
  name: string;
  value: unknown;
  session?: string | number | boolean | null;
  initial?: unknown;
  valid?: boolean;
  /** New documents that are prefilled with valid defaults may be posted without edits. */
  allowPristineSave?: boolean;
  save: () => SaveResult;
  close: () => void;
  errors?: FieldErrors;
  /** Do not close automatically after saving from the unsaved-changes dialog. */
  keepOpenAfterSave?: boolean;
  onInvalid?: () => void;
}

interface Entry {
  key: string;
  options: UnsavedOptions;
  dirty: boolean;
  touched: boolean;
  requestClose: (after?: () => void) => Promise<boolean>;
  resolveLeave: () => Promise<boolean>;
}

const entries = new Map<string, Entry>();
let installed = false;

function modalElements(): HTMLElement[] {
  return Array.from(document.querySelectorAll<HTMLElement>('.modal-backdrop, .print-modal-backdrop'))
    .filter((el) => el.getClientRects().length > 0);
}

function topModal(): HTMLElement | null {
  const all = modalElements();
  return all.length ? all[all.length - 1] : null;
}

function entryForModal(modal: HTMLElement | null): Entry | undefined {
  if (!modal) return undefined;
  const key = modal.getAttribute('data-unsaved-key');
  if (key) return entries.get(key);
  return undefined;
}

function installGlobalListeners() {
  if (installed || typeof window === 'undefined') return;
  installed = true;

  const mark = (e: Event) => {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;
    if (target.closest('[data-crm-confirm], .crm-toast')) return;
    const modal = target.closest<HTMLElement>('[data-unsaved-key]');
    if (modal) {
      const entry = entries.get(modal.getAttribute('data-unsaved-key') ?? '');
      if (entry) entry.touched = true;
      return;
    }
    // Inline forms and nested controls: mark entries whose inline root contains the target.
    for (const entry of entries.values()) {
      const roots = document.querySelectorAll<HTMLElement>('[data-unsaved-inline]');
      for (const root of Array.from(roots)) {
        if (root.getAttribute('data-unsaved-inline') === entry.key && root.contains(target)) {
          entry.touched = true;
        }
      }
    }
  };
  for (const type of ['pointerdown', 'keydown', 'input', 'change', 'click', 'drop']) {
    window.addEventListener(type, mark, true);
  }

  window.addEventListener('beforeunload', (e) => {
    if (hasUnsavedChanges()) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    if (document.querySelector('[data-crm-confirm]')) return;
    if (document.querySelector('.category-context-menu, [role="menu"]')) return;
    const modal = topModal();
    if (!modal) {
      // Close an inline editor if one is active.
      const inline = Array.from(entries.values()).reverse().find((entry) =>
        document.querySelector('[data-unsaved-inline="' + entry.key + '"]')
      );
      if (inline) {
        e.preventDefault();
        void inline.requestClose();
      }
      return;
    }
    const entry = entryForModal(modal);
    if (entry) {
      e.preventDefault();
      e.stopPropagation();
      void entry.requestClose();
      return;
    }
    const close = modal.querySelector<HTMLButtonElement>('.modal-close');
    if (close) {
      e.preventDefault();
      close.click();
    }
  });
}

export function hasUnsavedChanges(): boolean {
  for (const entry of entries.values()) {
    if (entry.options.open && entry.dirty) return true;
  }
  return false;
}

function orderedEntries(): Entry[] {
  const list = Array.from(entries.values()).filter((e) => e.options.open);
  const modals = modalElements();
  const position = (e: Entry) => {
    const idx = modals.findIndex((m) => m.getAttribute('data-unsaved-key') === e.key);
    return idx < 0 ? modals.length : idx;
  };
  return list.sort((a, b) => position(b) - position(a));
}

let leaving = false;

/** Ask about every dirty form before leaving the current section. */
export async function leaveAllForms(action: () => void): Promise<boolean> {
  if (leaving) return false;
  leaving = true;
  try {
    const list = orderedEntries();
    for (const entry of list) {
      if (!entries.has(entry.key)) continue;
      if (entry.dirty) {
        const ok = await entry.resolveLeave();
        if (!ok) return false;
      } else {
        entry.options.close();
      }
    }
    action();
    return true;
  } finally {
    leaving = false;
  }
}

function serialize(value: unknown): string {
  try {
    return JSON.stringify(value, (_k, v) => (typeof v === 'number' && !Number.isFinite(v) ? String(v) : v)) ?? '';
  } catch {
    return String(value);
  }
}

export function useUnsavedChanges(options: UnsavedOptions) {
  const { ask } = useConfirm();
  const reactId = useId();
  const key = options.id + '-' + reactId.replace(/:/g, '');
  const [submitted, setSubmitted] = useState(false);
  const current = options.open ? serialize(options.value) : '';

  const entryRef = useRef<Entry | null>(null);
  const base = useRef({
    open: false,
    session: options.session,
    value: '',
  });

  if (!entryRef.current) {
    entryRef.current = {
      key,
      options,
      dirty: false,
      touched: false,
      requestClose: async () => true,
      resolveLeave: async () => true,
    };
  }
  const entry = entryRef.current;
  entry.options = options;

  if (!options.open) {
    base.current.open = false;
    entry.touched = false;
    entry.dirty = false;
  } else {
    if (!base.current.open || base.current.session !== options.session) {
      base.current = { open: true, session: options.session, value: current };
      entry.touched = false;
    } else if (!entry.touched) {
      // Forms may initialize their draft in an effect after the first render.
      base.current.value = current;
    }
    const baseline = options.initial !== undefined ? serialize(options.initial) : base.current.value;
    entry.dirty = current !== baseline;
  }

  const dirty = options.open && entry.dirty;
  const hasErrors = Boolean(options.errors && Object.values(options.errors).some(Boolean));
  const valid = options.valid !== false && !hasErrors;
  const validRef = useRef(valid);
  validRef.current = valid;
  const busy = useRef(false);
  const saving = useRef(false);

  const markSaved = useCallback(() => {
    const e = entryRef.current!;
    base.current.value = serialize(e.options.value);
    e.dirty = false;
  }, []);

  const save = useCallback(async (): Promise<boolean> => {
    const e = entryRef.current!;
    if (saving.current) return false;
    if (!validRef.current) {
      setSubmitted(true);
      e.options.onInvalid?.();
      return false;
    }
    saving.current = true;
    try {
      const result = await e.options.save();
      if (result === false) {
        setSubmitted(true);
        return false;
      }
      e.dirty = false;
      base.current.value = serialize(e.options.value);
      return true;
    } finally {
      saving.current = false;
    }
  }, []);

  const resolveLeave = useCallback(async (): Promise<boolean> => {
    const e = entryRef.current!;
    if (busy.current) return false;
    if (!e.options.open || !e.dirty) {
      e.options.close();
      return true;
    }
    busy.current = true;
    try {
      const name = e.options.name;
      const answer = await ask({
        kind: 'unsaved',
        title: 'Сохранить изменения в «' + name + '»?',
        description: validRef.current
          ? 'В форме есть несохранённые изменения. Если закрыть её без сохранения, они будут потеряны.'
          : 'В форме есть несохранённые изменения и ошибки. Продолжите редактирование, чтобы исправить поля, или закройте форму без сохранения.',
        confirmLabel: 'Сохранить',
        alternativeLabel: 'Не сохранять',
        cancelLabel: 'Продолжить редактирование',
      });
      if (answer.result === 'cancel') return false;
      if (answer.result === 'alternative') {
        e.dirty = false;
        e.options.close();
        return true;
      }
      const ok = await save();
      if (!ok) return false;
      if (!e.options.keepOpenAfterSave) e.options.close();
      return true;
    } finally {
      busy.current = false;
    }
  }, [ask, save]);

  const requestClose = useCallback(async (after?: () => void): Promise<boolean> => {
    const ok = await resolveLeave();
    if (ok) after?.();
    return ok;
  }, [resolveLeave]);

  entry.requestClose = requestClose;
  entry.resolveLeave = resolveLeave;

  useEffect(() => {
    installGlobalListeners();
    if (!options.open) return;
    entries.set(key, entry);
    return () => {
      if (entries.get(key) === entry) entries.delete(key);
    };
  }, [key, options.open, entry]);

  useEffect(() => {
    if (!options.open) setSubmitted(false);
  }, [options.open, options.session]);

  // Show validation messages directly beside the corresponding fields.
  const errors = options.errors ?? {};
  const showErrors = options.open && (dirty || submitted);
  const errorSignature = showErrors ? serialize(errors) : '';
  useEffect(() => {
    if (!options.open) return;
    const root =
      document.querySelector<HTMLElement>('[data-unsaved-key="' + key + '"]') ??
      document.querySelector<HTMLElement>('[data-unsaved-inline="' + key + '"]');
    if (!root) return;

    const render = () => {
      const fields = Array.from(root.querySelectorAll<HTMLElement>('[data-field]'));
      const wanted = new Map<HTMLElement, string>();
      if (showErrors) {
        for (const field of fields) {
          const name = field.getAttribute('data-field') ?? '';
          const message = errors[name];
          if (message && !Array.from(wanted.values()).includes('\u0000')) {
            wanted.set(field, message);
          }
        }
      }
      const hidden: string[] = [];
      if (showErrors) {
        for (const [name, message] of Object.entries(errors)) {
          if (message && !fields.some((f) => f.getAttribute('data-field') === name)) hidden.push(message);
        }
      }
      const hiddenText = hidden.join(' ');
      const existingHidden = root.querySelector<HTMLElement>('[data-field-error="__hidden"]');
      if (existingHidden && existingHidden.textContent !== hiddenText) existingHidden.remove();

      for (const old of Array.from(root.querySelectorAll<HTMLElement>('[data-field-error]'))) {
        const owner = old.getAttribute('data-field-error');
        if (owner === '__hidden') continue;
        const still = Array.from(wanted.entries()).some(([f, m]) => f.getAttribute('data-field') === owner && m === old.textContent);
        if (!still) old.remove();
      }
      for (const field of fields) {
        const message = wanted.get(field);
        const control = field.matches('input, select, textarea')
          ? field
          : field.querySelector<HTMLElement>('input, select, textarea');
        if (message) {
          control?.setAttribute('aria-invalid', 'true');
          control?.classList.add('crm-field-invalid');
          const name = field.getAttribute('data-field') ?? '';
          const exists = Array.from(root.querySelectorAll<HTMLElement>('[data-field-error]'))
            .some((el) => el.getAttribute('data-field-error') === name);
          if (!exists) {
            const el = document.createElement('span');
            el.className = 'crm-field-error';
            el.setAttribute('role', 'alert');
            el.setAttribute('data-field-error', name);
            el.textContent = message;
            const container = field.closest<HTMLElement>('label, .form-field, td') ;
            if (container && root.contains(container)) container.appendChild(el);
            else field.insertAdjacentElement('afterend', el);
          }
        } else {
          control?.removeAttribute('aria-invalid');
          control?.classList.remove('crm-field-invalid');
        }
      }
      if (hiddenText && !root.querySelector('[data-field-error="__hidden"]')) {
        const el = document.createElement('div');
        el.className = 'crm-field-error crm-field-error-summary';
        el.setAttribute('role', 'alert');
        el.setAttribute('data-field-error', '__hidden');
        el.textContent = hiddenText;
        const footer = root.querySelector<HTMLElement>('.modal-footer, .wo-splus-footer, .wo-footer');
        if (footer) footer.insertAdjacentElement('beforebegin', el);
        else (root.firstElementChild ?? root).appendChild(el);
      }
    };
    render();
    const observer = new MutationObserver((mutations) => {
      const relevant = mutations.some((m) => {
        const nodes = [...Array.from(m.addedNodes), ...Array.from(m.removedNodes)];
        return nodes.some((n) => !(n instanceof HTMLElement && n.hasAttribute('data-field-error')));
      });
      if (relevant) render();
    });
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
    // The signature captures the content of errors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, options.open, errorSignature, showErrors]);

  const canSave = valid && (dirty || Boolean(options.allowPristineSave));

  return {
    dirty,
    valid,
    canSave,
    save,
    markSaved,
    requestClose,
    close: () => {
      void requestClose();
    },
    rootProps: {
      'data-unsaved-form': options.id,
      'data-unsaved-key': key,
      'data-dirty': dirty ? 'true' : 'false',
    },
    inlineProps: {
      'data-unsaved-form': options.id,
      'data-unsaved-inline': key,
      'data-dirty': dirty ? 'true' : 'false',
    },
  };
}

export function errorCount(errors: FieldErrors): number {
  return Object.values(errors).filter(Boolean).length;
}
