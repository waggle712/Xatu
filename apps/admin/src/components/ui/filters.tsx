'use client';

import { Search, X } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';

/**
 * A list's filters, kept in the page address: Back returns to the same list, and a filtered list
 * can be bookmarked or sent to another staff member. Empty values are left out.
 */
export function useFilters<K extends string>(keys: readonly K[]) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const values = Object.fromEntries(keys.map((k) => [k, params.get(k) ?? ''])) as Record<K, string>;
  const set = useCallback(
    (change: Partial<Record<K, string>>) => {
      const next = new URLSearchParams(window.location.search);
      for (const [k, v] of Object.entries(change) as [K, string][]) {
        if (v) next.set(k, v);
        else next.delete(k);
      }
      router.replace(`${path}${next.size ? `?${next}` : ''}`, { scroll: false });
    },
    [router, path],
  );
  return { values, set, any: keys.some((k) => values[k] !== '') };
}

/** `path?a=1&b=2` from the values that are set. */
export function withQuery(path: string, values: Record<string, string | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(values)) if (v) q.set(k, v);
  return q.size ? `${path}?${q}` : path;
}

/** Searches while typing, after a short pause. */
export function SearchField(props: {
  label: string;
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const { value, onChange } = props;
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text.trim() === value) return;
    const t = setTimeout(() => onChange(text.trim()), 350);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    <label className="field grow">
      {props.label}
      <span className="search-field">
        <Search size={17} aria-hidden />
        <input
          type="search"
          className="input"
          placeholder={props.placeholder}
          value={text}
          maxLength={80}
          onChange={(e) => setText(e.target.value)}
        />
        {text && (
          <button type="button" aria-label="Clear the search" onClick={() => setText('')}>
            <X size={16} aria-hidden />
          </button>
        )}
      </span>
    </label>
  );
}

export function SelectField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: readonly (readonly [value: string, label: string])[];
  hint?: ReactNode;
}) {
  return (
    <label className="field">
      {props.label}
      <select
        className="input"
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
      >
        {props.options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
      {props.hint && <span className="hint">{props.hint}</span>}
    </label>
  );
}

export function DateField(props: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  max?: string;
  min?: string;
}) {
  return (
    <label className="field">
      {props.label}
      <input
        type="date"
        className="input"
        value={props.value}
        min={props.min}
        max={props.max}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </label>
  );
}
