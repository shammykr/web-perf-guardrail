#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { runAudit } from './audit.js';
import { writeFileSync } from 'node:fs';
import { openDb, insertRun, listRuns, latestRunForLabel } from './db.js';
import { compareRuns, formatComparison } from './compare.js';
import { renderReport } from './report.js';
import { METRICS, fmt } from './format.js';
import { loadBudget, checkBudget } from './budget.js';

const USAGE = `Usage: wpg <command> [options]

Commands:
  audit <url>   Run a Lighthouse audit and store LCP, CLS and INP
  report        Write an HTML dashboard with trend charts from stored runs
  compare <base-label> <head-label>
                Compare the latest runs of two labels and report deltas

Common options:
  --db <path>       SQLite database file (default: perf.db)
  --label <name>    Run label, e.g. a branch name (audit)
  --budget <path>   Budget JSON; exit 1 if any metric exceeds it (audit),
                    or draw budget lines on charts (report)
  --url <url>       Only include runs for this URL (report, compare)
  --out <path>      Output HTML file (report, default: perf-report.html)
`;

async function cmdAudit(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      db: { type: 'string', default: 'perf.db' },
      label: { type: 'string' },
      budget: { type: 'string' },
    },
  });
  const url = positionals[0];
  if (!url) {
    console.error('audit: missing <url>\n\n' + USAGE);
    return 2;
  }

  // Load the budget up front so a bad config fails before a slow audit.
  const budget = values.budget ? loadBudget(values.budget) : undefined;

  console.log(`Auditing ${url}${values.label ? ` [${values.label}]` : ''} ...`);
  const vitals = await runAudit(url);

  const db = openDb(values.db!);
  const run = insertRun(db, {
    url,
    label: values.label ?? null,
    lcp: vitals.lcp,
    cls: vitals.cls,
    inp: vitals.inp,
    perf_score: vitals.perfScore,
  });
  db.close();

  console.log(`Stored run #${run.id} at ${run.created_at}`);
  for (const m of METRICS) console.log(`  ${m.toUpperCase().padEnd(4)} ${fmt(m, run[m])}`);
  console.log(`  Performance score: ${run.perf_score ?? 'n/a'}`);

  if (!budget) return 0;

  const checks = checkBudget(run, budget);
  console.log(`\nBudget check (${values.budget}):`);
  for (const c of checks) {
    const tag = c.status === 'pass' ? 'PASS' : c.status === 'fail' ? 'FAIL' : 'WARN';
    const note = c.status === 'missing' ? ' (metric not measured)' : '';
    console.log(`  [${tag}] ${c.metric.toUpperCase().padEnd(4)} ${fmt(c.metric, c.value)} / budget ${fmt(c.metric, c.budget)}${note}`);
  }
  const failed = checks.filter((c) => c.status === 'fail');
  if (failed.length) {
    console.error(`\nPerformance regression: ${failed.map((c) => c.metric.toUpperCase()).join(', ')} over budget`);
    return 1;
  }
  console.log('\nAll metrics within budget.');
  return 0;
}

function cmdReport(args: string[]): number {
  const { values } = parseArgs({
    args,
    options: {
      db: { type: 'string', default: 'perf.db' },
      budget: { type: 'string' },
      url: { type: 'string' },
      out: { type: 'string', default: 'perf-report.html' },
    },
  });
  const db = openDb(values.db!);
  const runs = listRuns(db, values.url);
  db.close();
  const budget = values.budget ? loadBudget(values.budget) : {};
  writeFileSync(values.out!, renderReport(runs, budget));
  console.log(`Wrote ${values.out} (${runs.length} runs)`);
  return 0;
}

function cmdCompare(args: string[]): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      db: { type: 'string', default: 'perf.db' },
      url: { type: 'string' },
    },
  });
  const [baseLabel, headLabel] = positionals;
  if (!baseLabel || !headLabel) {
    console.error('compare: expected <base-label> <head-label>\n\n' + USAGE);
    return 2;
  }
  const db = openDb(values.db!);
  const base = latestRunForLabel(db, baseLabel, values.url);
  const head = latestRunForLabel(db, headLabel, values.url);
  db.close();
  for (const [label, run] of [[baseLabel, base], [headLabel, head]] as const) {
    if (!run) {
      console.error(`No runs found for label "${label}"${values.url ? ` and URL ${values.url}` : ''}`);
      return 2;
    }
  }
  if (base!.url !== head!.url) {
    console.warn(`Warning: comparing different URLs (${base!.url} vs ${head!.url}); pass --url to pin one.\n`);
  }
  console.log(formatComparison(base!, head!, compareRuns(base!, head!)));
  return 0;
}

async function main(): Promise<number> {
  const [command, ...rest] = process.argv.slice(2);
  switch (command) {
    case 'audit':
      return cmdAudit(rest);
    case 'report':
      return cmdReport(rest);
    case 'compare':
      return cmdCompare(rest);
    case undefined:
    case '-h':
    case '--help':
      console.log(USAGE);
      return 0;
    default:
      console.error(`Unknown command: ${command}\n\n${USAGE}`);
      return 2;
  }
}

main().then(
  (code) => process.exit(code),
  (err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  },
);
