'use client';

/** A status filter (select). An empty value means "all". */
export function StatusFilter(props: {
  label: string;
  value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  all?: boolean;
}) {
  return (
    <label>
      {props.label}
      <select value={props.value} onChange={(e) => props.onChange(e.target.value)}>
        {props.all !== false && <option value="">All</option>}
        {props.options.map((o) => (
          <option key={o} value={o}>
            {o.replaceAll('_', ' ')}
          </option>
        ))}
      </select>
    </label>
  );
}
