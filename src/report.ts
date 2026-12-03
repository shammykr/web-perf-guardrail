import type { RunRow } from './db.js';
import type { Budget } from './budget.js';
import { METRICS, METRIC_LABELS, fmt, type Metric } from './format.js';

const W = 640;
const H = 220;
const PAD = { top: 20, right: 16, bottom: 32, left: 76 };

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** Renders one metric's history as an inline SVG line chart, with an optional budget line. */
function trendChart(runs: RunRow[], metric: Metric, limit?: number): string {
  const points = runs
    .filter((r) => r[metric] !== null)
    .map((r) => ({ run: r, t: Date.parse(r.created_at), v: r[metric] as number }));
  if (points.length === 0) return '<p class="empty">No data recorded for this metric.</p>';

  const tMin = points[0].t;
  const tMax = points[points.length - 1].t;
  const vMax = Math.max(...points.map((p) => p.v), limit ?? 0) * 1.15 || 1;

  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + (tMax === tMin ? plotW / 2 : ((t - tMin) / (tMax - tMin)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / vMax) * plotH;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * vMax);
  const grid = ticks
    .map(
      (v) =>
        `<line class="grid" x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(v)}" y2="${y(v)}"/>` +
        `<text class="axis" x="${PAD.left - 8}" y="${y(v) + 4}" text-anchor="end">${esc(fmt(metric, v))}</text>`,
    )
    .join('');

  const dateLabel = (t: number) => new Date(t).toISOString().slice(0, 16).replace('T', ' ');
  const xLabels =
    `<text class="axis" x="${x(tMin)}" y="${H - 8}" text-anchor="${tMax === tMin ? 'middle' : 'start'}">${dateLabel(tMin)}</text>` +
    (tMax !== tMin
      ? `<text class="axis" x="${x(tMax)}" y="${H - 8}" text-anchor="end">${dateLabel(tMax)}</text>`
      : '');

  const budgetLine =
    limit !== undefined
      ? `<line class="budget" x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(limit)}" y2="${y(limit)}"/>` +
        `<text class="budget-label" x="${W - PAD.right}" y="${y(limit) - 6}" text-anchor="end">budget ${esc(fmt(metric, limit))}</text>`
      : '';

  const path = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const dots = points
    .map((p) => {
      const over = limit !== undefined && p.v > limit;
      const tip = `${fmt(metric, p.v)} · ${p.run.label ?? 'unlabeled'} · ${p.run.created_at}`;
      return `<circle class="dot${over ? ' over' : ''}" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="4"><title>${esc(tip)}</title></circle>`;
    })
    .join('');

  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(METRIC_LABELS[metric])} trend">
    ${grid}${xLabels}${budgetLine}
    <path class="line" d="${path}"/>
    ${dots}
  </svg>`;
}

function runsTable(runs: RunRow[]): string {
  const rows = runs
    .slice(-20)
    .reverse()
    .map(
      (r) => `<tr><td>${r.id}</td><td>${esc(r.created_at)}</td><td>${esc(r.label ?? '')}</td>` +
        METRICS.map((m) => `<td>${esc(fmt(m, r[m]))}</td>`).join('') +
        `<td>${r.perf_score ?? 'n/a'}</td></tr>`,
    )
    .join('');
  return `<table><thead><tr><th>#</th><th>Time (UTC)</th><th>Label</th><th>LCP</th><th>CLS</th><th>INP</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>`;
}

export function renderReport(runs: RunRow[], budget: Budget = {}): string {
  const byUrl = new Map<string, RunRow[]>();
  for (const r of runs) byUrl.set(r.url, [...(byUrl.get(r.url) ?? []), r]);

  const sections = [...byUrl.entries()]
    .map(([url, urlRuns]) => {
      const charts = METRICS.map(
        (m) => `<div class="card"><h3>${METRIC_LABELS[m]} <span>(${m.toUpperCase()})</span></h3>${trendChart(urlRuns, m, budget[m])}</div>`,
      ).join('');
      return `<section><h2>${esc(url)}</h2><p class="meta">${urlRuns.length} run(s)</p>
        <div class="charts">${charts}</div>
        <details><summary>Recent runs</summary>${runsTable(urlRuns)}</details></section>`;
    })
    .join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Web Perf Guardrail Report</title>
<style>
  :root { --fg:#1f2328; --muted:#656d76; --border:#d0d7de; --bg:#f6f8fa; --line:#0969da; --bad:#cf222e; }
  body { font: 14px/1.5 system-ui, -apple-system, sans-serif; color: var(--fg); margin: 0; padding: 24px; background: #fff; }
  h1 { margin: 0 0 4px; } h2 { margin: 32px 0 0; font-size: 18px; word-break: break-all; }
  h3 { margin: 0 0 8px; font-size: 14px; } h3 span { color: var(--muted); font-weight: normal; }
  .meta, .empty { color: var(--muted); margin: 4px 0 12px; }
  .charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 16px; }
  .card { border: 1px solid var(--border); border-radius: 8px; padding: 12px; background: var(--bg); }
  svg { width: 100%; height: auto; display: block; }
  .grid { stroke: var(--border); stroke-width: 1; }
  .axis { fill: var(--muted); font-size: 14px; }
  .line { fill: none; stroke: var(--line); stroke-width: 2; }
  .dot { fill: var(--line); stroke: #fff; stroke-width: 1.5; } .dot.over { fill: var(--bad); }
  .budget { stroke: var(--bad); stroke-width: 1.5; stroke-dasharray: 6 4; }
  .budget-label { fill: var(--bad); font-size: 14px; }
  table { border-collapse: collapse; margin-top: 8px; width: 100%; }
  th, td { border-bottom: 1px solid var(--border); padding: 4px 8px; text-align: left; font-variant-numeric: tabular-nums; }
  details { margin-top: 12px; }
</style>
</head>
<body>
<h1>Web Perf Guardrail</h1>
<p class="meta">Generated ${new Date().toISOString()} · ${runs.length} run(s) across ${byUrl.size} URL(s)</p>
${sections || '<p class="empty">No runs recorded yet. Run <code>wpg audit &lt;url&gt;</code> first.</p>'}
</body>
</html>
`;
}
