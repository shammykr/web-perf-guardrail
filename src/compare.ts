import type { RunRow } from './db.js';
import { METRICS, fmt, type Metric } from './format.js';

export interface MetricDelta {
  metric: Metric;
  base: number | null;
  head: number | null;
  delta: number | null; // head - base (positive = slower / worse)
  pct: number | null;
}

export function compareRuns(base: RunRow, head: RunRow): MetricDelta[] {
  return METRICS.map((metric) => {
    const b = base[metric];
    const h = head[metric];
    const delta = b !== null && h !== null ? h - b : null;
    const pct = delta !== null && b ? (delta / b) * 100 : null;
    return { metric, base: b, head: h, delta, pct };
  });
}

/** Renders the comparison as a Markdown table (readable in a terminal and pasteable into a PR). */
export function formatComparison(base: RunRow, head: RunRow, deltas: MetricDelta[]): string {
  const signed = (m: Metric, d: number) => (d > 0 ? '+' : d < 0 ? '-' : '±') + fmt(m, Math.abs(d));
  const lines = [
    `Base: ${base.label} (run #${base.id}, ${base.created_at})`,
    `Head: ${head.label} (run #${head.id}, ${head.created_at})`,
    '',
    '| Metric | Base | Head | Delta | Change |',
    '|--------|------|------|-------|--------|',
  ];
  for (const d of deltas) {
    const change =
      d.delta === null ? 'n/a' : d.delta > 0 ? 'worse' : d.delta < 0 ? 'better' : 'same';
    const pct = d.pct === null ? '' : ` (${d.pct > 0 ? '+' : ''}${d.pct.toFixed(1)}%)`;
    lines.push(
      `| ${d.metric.toUpperCase()} | ${fmt(d.metric, d.base)} | ${fmt(d.metric, d.head)} | ` +
        `${d.delta === null ? 'n/a' : signed(d.metric, d.delta) + pct} | ${change} |`,
    );
  }
  return lines.join('\n');
}
