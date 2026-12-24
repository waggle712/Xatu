'use client';

import Link from 'next/link';
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { calendarDay } from '@/lib/client/format';

export interface Point {
  day: string;
  value: number;
}

/** A round top value and the lines under it, so the axis reads 0, 50, 100 and not 0, 37, 74. */
export function axis(max: number, steps = 4): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / steps;
  const unit = 10 ** Math.floor(Math.log10(rough));
  // Counts never get a half step below 1.
  const step = Math.max(1, ([1, 2, 2.5, 5, 10].find((m) => m * unit >= rough) ?? 10) * unit);
  const top = Math.ceil(max / step) * step;
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step);
}

/**
 * One measure over days: a 2px line with a light fill. Move over it (or use the arrow keys) for
 * the exact figure of a day; the same numbers are in a table for screen readers.
 */
export function TrendChart(props: {
  points: Point[];
  label: string;
  format: (v: number) => string;
  axisFormat?: (v: number) => string;
  height?: number;
  /** Small version: only the shape, no axis. */
  mini?: boolean;
}) {
  const { points, mini } = props;
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const seen = new ResizeObserver(([e]) => e && setWidth(Math.max(120, e.contentRect.width)));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const height = props.height ?? (mini ? 72 : 240);
  const pad = mini
    ? { top: 6, right: 4, bottom: 6, left: 4 }
    : { top: 10, right: 12, bottom: 26, left: 52 };
  const ticks = axis(Math.max(0, ...points.map((p) => p.value)));
  const top = ticks[ticks.length - 1]!;
  const w = width - pad.left - pad.right;
  const h = height - pad.top - pad.bottom;
  const x = (i: number) => pad.left + (points.length < 2 ? w / 2 : (i / (points.length - 1)) * w);
  const y = (v: number) => pad.top + h - (v / top) * h;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`);
  const area = points.length
    ? `${line.join('')}L${x(points.length - 1).toFixed(1)} ${y(0)}L${x(0).toFixed(1)} ${y(0)}Z`
    : '';
  const every = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(w / 80))));
  const hit = at === null ? null : points[at];

  const move = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - pad.left;
    const i = Math.round((px / w) * (points.length - 1));
    setAt(Math.min(points.length - 1, Math.max(0, i)));
  };

  return (
    <div className="chart" ref={box}>
      <svg
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`${props.label}, by day. Use the arrow keys to read each day.`}
        tabIndex={0}
        onPointerMove={move}
        onPointerDown={move}
        onPointerLeave={() => setAt(null)}
        onBlur={() => setAt(null)}
        onKeyDown={(e) => {
          const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
          if (!step) return;
          e.preventDefault();
          setAt((i) =>
            i === null ? points.length - 1 : Math.min(points.length - 1, Math.max(0, i + step)),
          );
        }}
      >
        {!mini &&
          ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={width - pad.right} y1={y(t)} y2={y(t)} stroke="var(--grid)" />
              <text x={pad.left - 8} y={y(t) + 4} textAnchor="end">
                {(props.axisFormat ?? props.format)(t)}
              </text>
            </g>
          ))}
        {!mini &&
          points.map((p, i) =>
            // Counted back from today, so the last day always has its label.
            (points.length - 1 - i) % every === 0 ? (
              <text key={p.day} x={x(i)} y={height - 6} textAnchor={i === 0 ? 'start' : 'middle'}>
                {calendarDay(p.day)}
              </text>
            ) : null,
          )}
        <path d={area} fill="var(--chart-fill)" />
        <path
          d={line.join('')}
          fill="none"
          stroke="var(--chart)"
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        {hit && at !== null && (
          <>
            <line
              x1={x(at)}
              x2={x(at)}
              y1={pad.top}
              y2={pad.top + h}
              stroke="var(--field-line)"
              strokeDasharray="3 3"
            />
            <circle
              cx={x(at)}
              cy={y(hit.value)}
              r={5}
              fill="var(--chart)"
              stroke="var(--card)"
              strokeWidth={2}
            />
          </>
        )}
      </svg>
      {hit && at !== null && (
        <div
          className="chart-tip"
          role="status"
          style={x(at) > width / 2 ? { right: width - x(at) + 12 } : { left: x(at) + 12 }}
        >
          <strong>{props.format(hit.value)}</strong>
          {calendarDay(hit.day, true)}
        </div>
      )}
    </div>
  );
}

export function TrendTable(props: {
  points: Point[];
  label: string;
  format: (v: number) => string;
}) {
  return (
    <div className="chart-table" tabIndex={0} role="region" aria-label={`${props.label} by day`}>
      <table>
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col">{props.label}</th>
          </tr>
        </thead>
        <tbody>
          {props.points.toReversed().map((p) => (
            <tr key={p.day}>
              <td>{calendarDay(p.day, true)}</td>
              <td>{props.format(p.value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Compares named things by one number: the name, the number, and a bar from zero. */
export function BarList(props: {
  rows: { key: string; name: ReactNode; value: number; text: string; href?: string }[];
}) {
  const max = Math.max(1, ...props.rows.map((r) => r.value));
  return (
    <ul className="bars">
      {props.rows.map((r) => {
        const body = (
          <>
            <span className="name">{r.name}</span>
            <span className="val">{r.text}</span>
            <span className="track" aria-hidden>
              {r.value > 0 && (
                <span
                  className="fill"
                  style={{ display: 'block', width: `${(r.value / max) * 100}%` }}
                />
              )}
            </span>
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? (
              <Link className="bar-row" href={r.href}>
                {body}
              </Link>
            ) : (
              <div className="bar-row">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
