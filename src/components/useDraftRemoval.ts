import React, { useEffect, useRef } from 'react';
import { useConfirm } from './ConfirmDialog';

export interface DraftRemoval<T> {
  title: string;
  name: string;
  description?: string;
  blocked?: string;
  remove: (current: T) => T;
}

/** Confirms removal of a nested item from an unsaved draft and offers undo. */
export function useDraftRemoval<T>(
  current: T,
  setCurrent: React.Dispatch<React.SetStateAction<T>>
) {
  const { ask, notify } = useConfirm();
  const latest = useRef(current);
  latest.current = current;
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  return async (options: DraftRemoval<T>): Promise<boolean> => {
    if (options.blocked) {
      await ask({
        kind: 'blocked',
        title: 'Нельзя удалить «' + options.name + '»',
        description: options.blocked,
      });
      return false;
    }
    const answer = await ask({
      title: options.title,
      description:
        options.description ??
        'Изменение вступит в силу после сохранения формы. Если закрыть форму без сохранения, данные останутся прежними.',
    });
    if (answer.result !== 'confirm' || !mounted.current) return false;
    const before = latest.current;
    if (before === null) return false;
    const after = options.remove(before);
    latest.current = after;
    setCurrent(after);
    notify('Удалено: «' + options.name + '»', {
      tone: 'info',
      duration: 6000,
      undo: () => {
        if (!mounted.current || latest.current !== after) {
          notify('Не удалось отменить: форма закрыта или после удаления её изменили', { tone: 'error' });
          return;
        }
        latest.current = before;
        setCurrent(before);
        notify('Удаление отменено, данные восстановлены');
      },
    });
    return true;
  };
}
