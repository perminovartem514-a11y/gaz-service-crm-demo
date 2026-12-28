/** Управление категориями склада, услуг и контрагентов.
 *  Категории хранятся как пути: «Родитель / Подкатегория».
 *  Плоские категории из старых данных — это корни без разделителя.
 */

export const UNCATEGORIZED = 'Без категории';
export const CATEGORY_SEP = ' / ';
export const CATEGORY_NAME_MAX = 60;

export function splitCategoryPath(path: string): string[] {
  return path
    .split(CATEGORY_SEP)
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
}

export function joinCategoryPath(parentPath: string | null, name: string): string {
  const leaf = name.trim();
  if (!parentPath) return leaf;
  return parentPath + CATEGORY_SEP + leaf;
}

export function parentCategoryPath(path: string): string | null {
  const parts = splitCategoryPath(path);
  if (parts.length <= 1) return null;
  return parts.slice(0, -1).join(CATEGORY_SEP);
}

export function leafCategoryName(path: string): string {
  const parts = splitCategoryPath(path);
  return parts[parts.length - 1] ?? path;
}

export function categoryDepth(path: string): number {
  return Math.max(0, splitCategoryPath(path).length - 1);
}

export function isSystemCategory(path: string): boolean {
  return path.trim() === UNCATEGORIZED;
}

export function isSameOrDescendant(path: string, ancestor: string): boolean {
  if (path === ancestor) return true;
  return path.startsWith(ancestor + CATEGORY_SEP);
}

export function normalizeCategoryName(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

export function validateCategoryName(raw: string): string | null {
  const name = normalizeCategoryName(raw);
  if (!name) return 'Введите название категории.';
  if (name.length > CATEGORY_NAME_MAX) {
    return `Название слишком длинное (максимум ${CATEGORY_NAME_MAX} символов).`;
  }
  if (name.includes('/')) {
    return 'В названии нельзя использовать символ «/».';
  }
  return null;
}

function sameName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase('ru-RU') === b.trim().toLocaleLowerCase('ru-RU');
}

/** Все пути, включая предков, плюс системная «Без категории». */
export function collectCategoryPaths(stored: string[], itemCategories: string[]): string[] {
  const set = new Set<string>();
  const addWithAncestors = (raw: string) => {
    const parts = splitCategoryPath(raw);
    if (parts.length === 0) return;
    for (let i = 1; i <= parts.length; i++) {
      set.add(parts.slice(0, i).join(CATEGORY_SEP));
    }
  };
  for (const c of stored) addWithAncestors(c);
  for (const c of itemCategories) addWithAncestors(c);
  set.add(UNCATEGORIZED);
  return sortCategoryPaths(Array.from(set));
}

export function sortCategoryPaths(paths: string[]): string[] {
  return paths.slice().sort((a, b) => {
    const aSys = isSystemCategory(a);
    const bSys = isSystemCategory(b);
    if (aSys !== bSys) return aSys ? 1 : -1;
    return a.localeCompare(b, 'ru');
  });
}

export interface CategoryTreeNode {
  path: string;
  name: string;
  depth: number;
  children: CategoryTreeNode[];
}

export function buildCategoryTree(paths: string[]): CategoryTreeNode[] {
  const nodes = new Map<string, CategoryTreeNode>();
  for (const path of sortCategoryPaths(paths)) {
    nodes.set(path, {
      path,
      name: leafCategoryName(path),
      depth: categoryDepth(path),
      children: [],
    });
  }
  const roots: CategoryTreeNode[] = [];
  for (const node of nodes.values()) {
    const parent = parentCategoryPath(node.path);
    if (parent && nodes.has(parent)) {
      nodes.get(parent)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  const sortNodes = (list: CategoryTreeNode[]) => {
    list.sort((a, b) => {
      const aSys = isSystemCategory(a.path);
      const bSys = isSystemCategory(b.path);
      if (aSys !== bSys) return aSys ? 1 : -1;
      return a.name.localeCompare(b.name, 'ru');
    });
    for (const n of list) sortNodes(n.children);
  };
  sortNodes(roots);
  return roots;
}

export function flattenCategoryTree(nodes: CategoryTreeNode[]): CategoryTreeNode[] {
  const out: CategoryTreeNode[] = [];
  const walk = (list: CategoryTreeNode[]) => {
    for (const n of list) {
      out.push(n);
      walk(n.children);
    }
  };
  walk(nodes);
  return out;
}

function siblingPaths(paths: string[], parentPath: string | null): string[] {
  return paths.filter((p) => parentCategoryPath(p) === parentPath);
}

export type CategoryMutation =
  | { ok: true; categories: string[]; itemCategories: string[] }
  | { ok: false; error: string };

export function addCategory(
  stored: string[],
  itemCategories: string[],
  name: string,
  parentPath: string | null
): CategoryMutation {
  const nameError = validateCategoryName(name);
  if (nameError) return { ok: false, error: nameError };
  const leaf = normalizeCategoryName(name);
  const paths = collectCategoryPaths(stored, itemCategories);
  if (parentPath && !paths.includes(parentPath)) {
    return { ok: false, error: 'Родительская категория не найдена.' };
  }
  if (parentPath && isSystemCategory(parentPath)) {
    return { ok: false, error: 'В системную категорию «Без категории» нельзя добавлять подкатегории.' };
  }
  const siblings = siblingPaths(paths, parentPath);
  if (siblings.some((p) => sameName(leafCategoryName(p), leaf))) {
    return { ok: false, error: 'Категория с таким названием уже есть на этом уровне.' };
  }
  if (!parentPath && sameName(leaf, UNCATEGORIZED)) {
    return { ok: false, error: 'Название «Без категории» зарезервировано системой.' };
  }
  const nextPath = joinCategoryPath(parentPath, leaf);
  return {
    ok: true,
    categories: sortCategoryPaths([...paths, nextPath]),
    itemCategories: itemCategories.slice(),
  };
}

function rewritePrefix(value: string, fromPath: string, toPath: string): string {
  if (value === fromPath) return toPath;
  if (value.startsWith(fromPath + CATEGORY_SEP)) {
    return toPath + value.slice(fromPath.length);
  }
  return value;
}

export function renameCategory(
  stored: string[],
  itemCategories: string[],
  path: string,
  newName: string
): CategoryMutation {
  if (isSystemCategory(path)) {
    return { ok: false, error: 'Системную категорию «Без категории» нельзя переименовать.' };
  }
  const nameError = validateCategoryName(newName);
  if (nameError) return { ok: false, error: nameError };
  const leaf = normalizeCategoryName(newName);
  const paths = collectCategoryPaths(stored, itemCategories);
  if (!paths.includes(path)) {
    return { ok: false, error: 'Категория не найдена.' };
  }
  const parent = parentCategoryPath(path);
  if (!parent && sameName(leaf, UNCATEGORIZED)) {
    return { ok: false, error: 'Название «Без категории» зарезервировано системой.' };
  }
  const siblings = siblingPaths(paths, parent).filter((p) => p !== path);
  if (siblings.some((p) => sameName(leafCategoryName(p), leaf))) {
    return { ok: false, error: 'Категория с таким названием уже есть на этом уровне.' };
  }
  const nextPath = joinCategoryPath(parent, leaf);
  if (nextPath === path) {
    return { ok: true, categories: paths, itemCategories: itemCategories.slice() };
  }
  const categories = sortCategoryPaths(
    paths.map((p) => (isSameOrDescendant(p, path) ? rewritePrefix(p, path, nextPath) : p))
  );
  const nextItems = itemCategories.map((c) =>
    isSameOrDescendant(c, path) ? rewritePrefix(c, path, nextPath) : c
  );
  return { ok: true, categories, itemCategories: nextItems };
}

export interface DeleteCategoryPreview {
  itemCount: number;
  childCount: number;
  destination: string;
  destinationLabel: string;
}

export function previewDeleteCategory(
  stored: string[],
  itemCategories: string[],
  path: string
): DeleteCategoryPreview | { error: string } {
  if (isSystemCategory(path)) {
    return { error: 'Системную категорию «Без категории» нельзя удалить.' };
  }
  const paths = collectCategoryPaths(stored, itemCategories);
  if (!paths.includes(path)) return { error: 'Категория не найдена.' };
  const parent = parentCategoryPath(path);
  const destination = parent ?? UNCATEGORIZED;
  const itemCount = itemCategories.filter((c) => isSameOrDescendant(c || UNCATEGORIZED, path)).length;
  const childCount = paths.filter((p) => p !== path && isSameOrDescendant(p, path)).length;
  return {
    itemCount,
    childCount,
    destination,
    destinationLabel: destination,
  };
}

/**
 * Удаляет категорию.
 * Позиции самой категории переносятся в «Без категории» (корень) или к родителю (вложенная).
 * Подкатегории поднимаются к родителю удаляемой категории (или становятся корневыми).
 * Позиции внутри подкатегорий остаются в своих подкатегориях.
 */
export function deleteCategory(
  stored: string[],
  itemCategories: string[],
  path: string
): CategoryMutation {
  if (isSystemCategory(path)) {
    return { ok: false, error: 'Системную категорию «Без категории» нельзя удалить.' };
  }
  const paths = collectCategoryPaths(stored, itemCategories);
  if (!paths.includes(path)) {
    return { ok: false, error: 'Категория не найдена.' };
  }
  const parent = parentCategoryPath(path);
  const itemDestination = parent ?? UNCATEGORIZED;

  const liftChildPath = (childPath: string): string => {
    const suffix = childPath.slice(path.length + CATEGORY_SEP.length);
    return parent ? parent + CATEGORY_SEP + suffix : suffix;
  };

  const nextCategories = new Set<string>();
  for (const p of paths) {
    if (p === path) continue;
    if (isSameOrDescendant(p, path)) {
      nextCategories.add(liftChildPath(p));
    } else {
      nextCategories.add(p);
    }
  }
  nextCategories.add(UNCATEGORIZED);
  if (parent) nextCategories.add(parent);

  const nextItems = itemCategories.map((raw) => {
    const c = raw || UNCATEGORIZED;
    if (c === path) return itemDestination;
    if (isSameOrDescendant(c, path)) return liftChildPath(c);
    return raw;
  });

  return {
    ok: true,
    categories: sortCategoryPaths(Array.from(nextCategories)),
    itemCategories: nextItems,
  };
}

export function categoryMatchesSelection(itemCategory: string, selected: string, fallback = UNCATEGORIZED): boolean {
  if (selected === 'all') return true;
  const value = itemCategory || fallback;
  return isSameOrDescendant(value, selected);
}

export function countItemsInCategory(itemCategories: string[], path: string, fallback = UNCATEGORIZED): number {
  return itemCategories.filter((c) => isSameOrDescendant(c || fallback, path)).length;
}
