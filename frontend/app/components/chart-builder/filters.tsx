'use client'
import type { ColumnInfo } from '@/lib/api';
import { FILTER_OP_LABELS, filterOpsFor, type Filter, type FilterOp } from './config';
import { inputClass } from './fields';

export function Filters({
  filters,
  columns,
  onChange,
}: {
  filters: Filter[];
  columns: ColumnInfo[];
  onChange: (filters: Filter[]) => void;
}) {
  const update = (id: number, patch: Partial<Filter>) =>
    onChange(filters.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const add = () => {
    const column = columns[0];
    onChange([
      ...filters,
      { id: Date.now(), column: column?.name ?? '', op: filterOpsFor(column)[0], value: '' },
    ]);
  };

  return (
    <div className="space-y-3">
      {filters.length === 0 && (
        <p className="text-xs text-muted-foreground">Using every row. Add a filter to narrow it down.</p>
      )}
      {filters.map((f) => {
        const column = columns.find((c) => c.name === f.column);
        const ops = filterOpsFor(column);
        return (
          <div key={f.id} className="p-2.5 space-y-2 bg-surface-muted border border-border rounded-md">
            <div className="flex gap-2">
              <select
                aria-label="Filter column"
                className={inputClass}
                value={f.column}
                onChange={(e) => {
                  const next = columns.find((c) => c.name === e.target.value);
                  const nextOps = filterOpsFor(next);
                  update(f.id, {
                    column: e.target.value,
                    op: nextOps.includes(f.op) ? f.op : nextOps[0],
                    value: '',
                  });
                }}
              >
                {columns.map((c) => (
                  <option key={c.name} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                aria-label={`Remove filter on ${f.column}`}
                className="px-2 text-muted-foreground rounded-md hover:bg-surface hover:text-danger"
                onClick={() => onChange(filters.filter((other) => other.id !== f.id))}
              >
                ✕
              </button>
            </div>
            <select
              aria-label="Condition"
              className={inputClass}
              value={f.op}
              onChange={(e) => {
                const op = e.target.value as FilterOp;
                const multi = op === 'in' || op === 'not_in';
                update(f.id, { op, value: multi ? [] : Array.isArray(f.value) ? '' : f.value });
              }}
            >
              {ops.map((op) => (
                <option key={op} value={op}>
                  {FILTER_OP_LABELS[op]}
                </option>
              ))}
            </select>
            <FilterValue filter={f} column={column} onChange={(value) => update(f.id, { value })} />
          </div>
        );
      })}
      <button
        type="button"
        className="w-full py-1.5 text-sm font-medium text-primary-strong border border-dashed border-border rounded-md hover:bg-surface-muted"
        onClick={add}
      >
        + Add filter
      </button>
    </div>
  );
}

function FilterValue({
  filter,
  column,
  onChange,
}: {
  filter: Filter;
  column: ColumnInfo | undefined;
  onChange: (value: string | string[]) => void;
}) {
  const { op, value } = filter;
  if (op === 'is_null' || op === 'not_null') return null;

  const options = column?.values?.map(String);

  if (op === 'in' || op === 'not_in') {
    const selected = Array.isArray(value) ? value : [];
    return (
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Values">
        {options?.map((v) => {
          const on = selected.includes(v);
          return (
            <button
              key={v}
              type="button"
              aria-pressed={on}
              className={`px-2 py-0.5 text-xs border rounded-full ${
                on
                  ? 'bg-primary text-primary-foreground border-primary'
                  : 'bg-surface border-border hover:bg-surface-muted'
              }`}
              onClick={() => onChange(on ? selected.filter((s) => s !== v) : [...selected, v])}
            >
              {v}
            </button>
          );
        })}
      </div>
    );
  }

  const text = Array.isArray(value) ? '' : value;
  if (options && (op === 'eq' || op === 'ne')) {
    return (
      <select aria-label="Value" className={inputClass} value={text} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose a value…</option>
        {options.map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    );
  }

  const type = column?.kind === 'number' ? 'number' : column?.kind === 'datetime' ? 'date' : 'text';
  const range = column?.min !== undefined ? `${String(column.min).slice(0, 10)} – ${String(column.max).slice(0, 10)}` : 'Value';
  return (
    <input
      aria-label="Value"
      type={type}
      className={inputClass}
      value={text}
      placeholder={type === 'text' ? 'Value' : range}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
