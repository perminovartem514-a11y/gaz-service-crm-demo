import { CrmState } from '../types';

/** Restore only the parts changed by a deletion. Returns null if those parts changed afterwards. */
export function restoreDeletedState(before: CrmState, after: CrmState, current: CrmState): CrmState | null {
  if (current === after) return before;
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]) as Set<keyof CrmState>;
  const next: CrmState = { ...current };
  for (const key of keys) {
    if (before[key] === after[key]) continue;
    if (current[key] !== after[key]) return null;
    Object.assign(next, { [key]: before[key] });
  }
  return next;
}
