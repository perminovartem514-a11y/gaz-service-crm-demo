import { createContext, useContext, useEffect, useId, useRef } from 'react';

export interface InlineEditApi {
  dirty: boolean;
  valid: boolean;
  commit: () => boolean;
  cancel: () => void;
}

export interface SettingsDraftContextValue {
  register: (id: string, api: InlineEditApi | null) => void;
  removeDraft?: (name: string, patch: Record<string, unknown>) => void;
}

export const SettingsDraftContext = createContext<SettingsDraftContextValue | null>(null);

export function useSettingsInlineEdit(api: InlineEditApi) {
  const ctx = useContext(SettingsDraftContext);
  const id = useId();
  const ref = useRef(api);
  ref.current = api;

  useEffect(() => {
    if (!ctx) return;
    ctx.register(id, {
      get dirty() { return ref.current.dirty; },
      get valid() { return ref.current.valid; },
      commit: () => ref.current.commit(),
      cancel: () => ref.current.cancel(),
    });
    return () => ctx.register(id, null);
  }, [ctx, id, api.dirty, api.valid]);

  return ctx;
}
