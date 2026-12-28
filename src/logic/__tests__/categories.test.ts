import { describe, expect, it } from 'vitest';
import {
  UNCATEGORIZED,
  addCategory,
  collectCategoryPaths,
  deleteCategory,
  previewDeleteCategory,
  renameCategory,
} from '../categories';

describe('Category rename / delete / add', () => {
  it('renames a category and updates every item that references it, including subcategories', () => {
    const stored = ['Фильтры', 'Фильтры / Масляные', 'Масла и ГСМ'];
    const items = ['Фильтры', 'Фильтры / Масляные', 'Масла и ГСМ', 'Фильтры'];
    const res = renameCategory(stored, items, 'Фильтры', 'Фильтры ГАЗ');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.categories).toContain('Фильтры ГАЗ');
    expect(res.categories).toContain('Фильтры ГАЗ / Масляные');
    expect(res.categories).not.toContain('Фильтры');
    expect(res.itemCategories).toEqual([
      'Фильтры ГАЗ',
      'Фильтры ГАЗ / Масляные',
      'Масла и ГСМ',
      'Фильтры ГАЗ',
    ]);
  });

  it('rejects empty rename and duplicate names among siblings', () => {
    const stored = ['Фильтры', 'Масла и ГСМ'];
    const empty = renameCategory(stored, [], 'Фильтры', '   ');
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.error).toMatch(/Введите название/);

    const dup = renameCategory(stored, [], 'Фильтры', 'масла и гсм');
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.error).toMatch(/уже есть/);

    const added = addCategory(['Фильтры'], [], 'Фильтры', null);
    expect(added.ok).toBe(false);
  });

  it('allows the same subcategory name under different parents', () => {
    const stored = ['Фильтры', 'Масла'];
    const a = addCategory(stored, [], 'Оригинал', 'Фильтры');
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    const b = addCategory(a.categories, [], 'Оригинал', 'Масла');
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.categories).toContain('Фильтры / Оригинал');
    expect(b.categories).toContain('Масла / Оригинал');

    const dupChild = addCategory(b.categories, [], 'оригинал', 'Фильтры');
    expect(dupChild.ok).toBe(false);
  });

  it('deletes a root category, moves its items to «Без категории», and lifts subcategories', () => {
    const stored = ['Фильтры', 'Фильтры / Масляные', 'Электрика'];
    const items = ['Фильтры', 'Фильтры', 'Фильтры / Масляные', 'Электрика'];
    const preview = previewDeleteCategory(stored, items, 'Фильтры');
    expect('error' in preview).toBe(false);
    if ('error' in preview) return;
    expect(preview.itemCount).toBe(3);
    expect(preview.childCount).toBe(1);
    expect(preview.destination).toBe(UNCATEGORIZED);

    const res = deleteCategory(stored, items, 'Фильтры');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.categories).not.toContain('Фильтры');
    expect(res.categories).toContain('Масляные');
    expect(res.categories).toContain(UNCATEGORIZED);
    expect(res.itemCategories).toEqual([UNCATEGORIZED, UNCATEGORIZED, 'Масляные', 'Электрика']);
    expect(res.itemCategories).toHaveLength(items.length);
  });

  it('deletes a nested category, moves its items to the parent, and lifts child subcategories', () => {
    const stored = ['Фильтры', 'Фильтры / Масляные', 'Фильтры / Масляные / Оригинал'];
    const items = ['Фильтры / Масляные', 'Фильтры / Масляные / Оригинал', 'Фильтры'];
    const res = deleteCategory(stored, items, 'Фильтры / Масляные');
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.categories).not.toContain('Фильтры / Масляные');
    expect(res.categories).toContain('Фильтры / Оригинал');
    expect(res.itemCategories).toEqual(['Фильтры', 'Фильтры / Оригинал', 'Фильтры']);
  });

  it('forbids renaming and deleting the system category «Без категории»', () => {
    const stored = collectCategoryPaths(['Фильтры'], []);
    expect(stored).toContain(UNCATEGORIZED);
    const renamed = renameCategory(stored, [UNCATEGORIZED], UNCATEGORIZED, 'Прочее');
    expect(renamed.ok).toBe(false);
    if (!renamed.ok) expect(renamed.error).toMatch(/нельзя переименовать/);
    const deleted = deleteCategory(stored, [UNCATEGORIZED], UNCATEGORIZED);
    expect(deleted.ok).toBe(false);
    if (!deleted.ok) expect(deleted.error).toMatch(/нельзя удалить/);
  });
});
