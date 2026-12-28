import { describe, expect, it } from 'vitest';
import {
  deleteBlockReason,
  isSystemStatus,
  moveStatus,
  reassignStatus,
  validateStatusLabel,
} from '../statusCatalog';

const list = [
  { id: 'preliminary', label: 'Предварительный', color: '#2563eb' },
  { id: 'custom_a', label: 'Ждёт звонка', color: '#d97706' },
  { id: 'custom_b', label: 'Перезвонить', color: '#0891b2' },
  { id: 'completed_paid', label: 'Завершен, оплачен полностью', color: '#16a34a' },
];

describe('status catalog', () => {
  it('rejects empty and duplicate names', () => {
    expect(validateStatusLabel(list, '   ')).toBeTruthy();
    expect(validateStatusLabel(list, 'ждёт звонка')).toBeTruthy();
    expect(validateStatusLabel(list, 'Новый статус')).toBeNull();
    expect(validateStatusLabel(list, 'Ждёт звонка', 'custom_a')).toBeNull();
  });

  it('moves status up and down', () => {
    const down = moveStatus(list, 'custom_a', 1);
    expect(down.map((s) => s.id)).toEqual(['preliminary', 'custom_b', 'custom_a', 'completed_paid']);
    const up = moveStatus(list, 'custom_a', -1);
    expect(up.map((s) => s.id)).toEqual(['custom_a', 'preliminary', 'custom_b', 'completed_paid']);
    expect(moveStatus(list, 'preliminary', -1)).toBe(list);
  });

  it('blocks deleting system and last status', () => {
    expect(isSystemStatus('orders', 'completed_paid')).toBe(true);
    expect(isSystemStatus('orders', 'preliminary')).toBe(true);
    expect(deleteBlockReason('orders', list, 'completed_paid')).toMatch(/Системный/);
    expect(deleteBlockReason('orders', list, 'custom_a')).toBeNull();
    expect(deleteBlockReason('orders', [{ id: 'custom_a' }], 'custom_a')).toMatch(/последний/);
  });

  it('moves bookings and orders to the chosen status', () => {
    const bookings = [{ status: 'custom_a' }, { status: 'preliminary' }, { status: 'custom_a' }];
    const moved = reassignStatus(bookings, 'custom_a', 'preliminary');
    expect(moved.moved).toBe(2);
    expect(moved.items.map((b) => b.status)).toEqual(['preliminary', 'preliminary', 'preliminary']);
  });
});
