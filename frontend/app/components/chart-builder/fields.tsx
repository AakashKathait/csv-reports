'use client'
import { useId } from 'react';
import type { ColumnInfo, ColumnKind, Lib } from '@/lib/api';

export const inputClass =
  'w-full px-2.5 py-1.5 text-sm bg-surface border border-input rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';

/** Tags a control with the library that does its work; `why` explains it on hover. */
export function LibBadge({ lib, why }: { lib: Lib; why?: string }) {
  return (
    <span
      title={why ? `${lib}: ${why}` : lib === 'pandas' ? 'pandas prepares the data' : 'plotly draws the chart'}
      className={`px-1.5 font-mono text-[10px] font-medium leading-4 rounded ${
        lib === 'pandas' ? 'bg-accent text-accent-foreground' : 'bg-primary text-primary-foreground'
      }`}
    >
      {lib}
    </span>
  );
}

export function Field({
  label,
  hint,
  lib,
  why,
  children,
}: {
  label: string;
  hint?: string;
  // Several when both libraries use the control; `why` says what pandas does with it
  lib?: Lib | Lib[];
  why?: string;
  children: (id: string) => React.ReactNode;
}) {
  const id = useId();
  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1">
        <label htmlFor={id} className="text-xs font-medium text-muted-foreground">
          {label}
        </label>
        {lib && (
          <span className="flex gap-1">
            {(Array.isArray(lib) ? lib : [lib]).map((l) => (
              <LibBadge key={l} lib={l} why={l === 'pandas' ? why : undefined} />
            ))}
          </span>
        )}
      </div>
      {children(id)}
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function Select<T extends string>({
  label,
  hint,
  lib,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  lib?: Lib;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <Field label={label} hint={hint} lib={lib}>
      {(id) => (
        <select id={id} className={inputClass} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

const KIND_GROUPS: { kind: ColumnKind; label: string }[] = [
  { kind: 'number', label: 'Numbers' },
  { kind: 'datetime', label: 'Dates' },
  { kind: 'category', label: 'Categories' },
  { kind: 'boolean', label: 'True / false' },
  { kind: 'text', label: 'Text' },
];

export function ColumnSelect({
  label,
  hint,
  lib,
  why,
  value,
  columns,
  accepts = () => true,
  optional = false,
  onChange,
}: {
  label: string;
  hint?: string;
  lib?: Lib | Lib[];
  why?: string;
  value: string | null;
  columns: ColumnInfo[];
  accepts?: (c: ColumnInfo) => boolean;
  optional?: boolean;
  onChange: (value: string | null) => void;
}) {
  const allowed = columns.filter(accepts);
  // Keep a chosen column visible even if it no longer fits, so the
  // select doesn't silently show a different value
  const current = columns.find((c) => c.name === value);
  const misfit = current && !allowed.includes(current);

  return (
    <Field label={label} lib={lib} why={why} hint={misfit ? `'${value}' doesn't fit here; pick another column.` : hint}>
      {(id) => (
        <select
          id={id}
          className={inputClass}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value || null)}
        >
          <option value="">{optional ? 'None' : 'Choose a column…'}</option>
          {misfit && <option value={current.name}>{current.name}</option>}
          {KIND_GROUPS.map(({ kind, label }) => {
            const group = allowed.filter((c) => c.kind === kind);
            return (
              group.length > 0 && (
                <optgroup key={kind} label={label}>
                  {group.map((c) => (
                    <option key={c.name} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                </optgroup>
              )
            );
          })}
        </select>
      )}
    </Field>
  );
}

export function NumberInput({
  label,
  hint,
  lib,
  value,
  min,
  max,
  step,
  placeholder,
  onChange,
}: {
  label: string;
  hint?: string;
  lib?: Lib;
  value: number | null;
  min?: number;
  max?: number;
  step?: number;
  placeholder?: string;
  onChange: (value: number | null) => void;
}) {
  return (
    <Field label={label} hint={hint} lib={lib}>
      {(id) => (
        <input
          id={id}
          type="number"
          className={inputClass}
          value={value ?? ''}
          min={min}
          max={max}
          step={step}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value === '' ? null : Number(e.target.value))}
          onBlur={() => {
            // The API rejects out-of-range values; clamp once the user is done
            // typing, since clamping per keystroke turns "1" into "2" while typing "10"
            if (value === null) return;
            const clamped = Math.min(max ?? value, Math.max(min ?? value, Math.round(value)));
            if (clamped !== value) onChange(clamped);
          }}
        />
      )}
    </Field>
  );
}

export function TextInput({
  label,
  lib,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  lib?: Lib;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label} lib={lib}>
      {(id) => (
        <input
          id={id}
          type="text"
          className={inputClass}
          value={value}
          placeholder={placeholder}
          maxLength={200}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}

export function Slider({
  label,
  lib,
  value,
  min,
  max,
  step,
  format = String,
  onChange,
}: {
  label: string;
  lib?: Lib;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (value: number) => string;
  onChange: (value: number) => void;
}) {
  return (
    <Field label={`${label}: ${format(value)}`} lib={lib}>
      {(id) => (
        <input
          id={id}
          type="range"
          className="w-full accent-primary-strong"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
        />
      )}
    </Field>
  );
}

export function Toggle({
  label,
  lib,
  checked,
  onChange,
}: {
  label: string;
  lib?: Lib;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm cursor-pointer">
      <input
        type="checkbox"
        className="size-4 accent-primary-strong"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
      {lib && (
        <span className="ml-auto">
          <LibBadge lib={lib} />
        </span>
      )}
    </label>
  );
}

export function Section({
  title,
  lib,
  defaultOpen = true,
  children,
}: {
  title: string;
  // Set when every control in the section belongs to one library
  lib?: Lib;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details open={defaultOpen} className="group px-4 py-3">
      <summary className="flex items-center justify-between cursor-pointer list-none text-sm font-semibold select-none [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-2">
          {title}
          {lib && <LibBadge lib={lib} />}
        </span>
        <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-90">
          ›
        </span>
      </summary>
      <div className="mt-3 space-y-3">{children}</div>
    </details>
  );
}
