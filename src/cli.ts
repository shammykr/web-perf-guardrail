#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { runAudit } from './audit.js';
import { openDb, insertRun } from './db.js';
import { METRICS, fmt } from './format.js';

const USAGE = `Usage: wpg <command> [options]

Commands:
  audit <url>   Run a Lighthouse audit and store LCP, CLS and INP

Common options:
  --db <path>       SQLite database file (default: perf.db)
  --label <name>    Run label, e.g. a branch name (audit)
`;

async function cmdAudit(args: string[]): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      db: { type: 'string', default: 'perf.db' },
      label: { type: 'string' },
    },
  });
  const url = positionals[0];
  if (!url) {
    console.error('audit: missing <url>\n\n' + USAGE);
    return 2;
  }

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
  return 0;
}

async function main(): Promise<number> {
  const [command, ...rest] = process.argv.slice(2);
  switch (command) {
    case 'audit':
      return cmdAudit(rest);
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
