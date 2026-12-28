import React, { useRef } from 'react';

export interface TabItem<T extends string> {
  id: T;
  label: string;
  count?: number;
}

interface TabsProps<T extends string> {
  items: readonly TabItem<T>[];
  value: T;
  onChange: (id: T) => void;
  ariaLabel: string;
  variant?: 'page' | 'modal';
  className?: string;
}

function splitCount(label: string): { text: string; count?: number } {
  const m = label.match(/^(.*?)\s*\((\d+)\)\s*$/);
  if (!m) return { text: label };
  return { text: m[1], count: Number(m[2]) };
}

export function Tabs<T extends string>({ items, value, onChange, ariaLabel, variant = 'page', className = '' }: TabsProps<T>) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = -1;
    if (e.key === 'ArrowRight') next = (index + 1) % items.length;
    else if (e.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    if (next < 0) return;
    e.preventDefault();
    const item = items[next];
    if (!item) return;
    onChange(item.id);
    refs.current[next]?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={'crm-tabs crm-tabs-' + variant + (className ? ' ' + className : '')}
    >
      {items.map((item, index) => {
        const parsed = item.count === undefined ? splitCount(item.label) : { text: item.label, count: item.count };
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => { refs.current[index] = el; }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            className={'crm-tab' + (active ? ' active' : '')}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKeyDown(e, index)}
          >
            <span>{parsed.text}</span>
            {parsed.count !== undefined && <span className="crm-tab-count">{parsed.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
