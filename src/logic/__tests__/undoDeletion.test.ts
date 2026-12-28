import { describe, expect, it } from 'vitest';
import { restoreDeletedState } from '../undoDeletion';
import { buildDemoState } from '../../demoData';

describe('restoreDeletedState', () => {
  it('restores deleted data and keeps unrelated later changes', () => {
    const before = buildDemoState();
    const after = { ...before, bookings: before.bookings.slice(1) };
    const current = { ...after, settings: { ...after.settings, companyName: 'Другое название' } };
    const restored = restoreDeletedState(before, after, current);
    expect(restored?.bookings).toEqual(before.bookings);
    expect(restored?.settings.companyName).toBe('Другое название');
  });

  it('does not overwrite conflicting later changes', () => {
    const before = buildDemoState();
    const after = { ...before, bookings: before.bookings.slice(1) };
    const current = { ...after, bookings: after.bookings.slice(1) };
    expect(restoreDeletedState(before, after, current)).toBeNull();
  });
});
