# Web Perf Guardrail

A command-line tool that runs Lighthouse on a web page, stores its Core Web Vitals (LCP, CLS, INP) in a local SQLite database, checks them against a JSON performance budget, and builds an HTML dashboard with trend charts. It's meant to run in CI so frontend teams catch performance regressions before they merge.

## Features

- **`wpg audit <url>`** runs a Lighthouse user flow and saves LCP, CLS, INP and the Lighthouse performance score to SQLite, with a timestamp and an optional `--label` (for example a branch name).
- **Performance budgets**: with `--budget budgets.json`, each metric is checked against its limit. If any metric is over its limit, the command exits with code `1`.
- **`wpg report`** writes a self-contained HTML dashboard. It has one inline-SVG trend chart per Web Vital for each URL, budget lines are drawn on the charts, and points over budget are highlighted.
- **`wpg compare <base> <head>`** compares the latest runs of two labels and prints the absolute and percentage change for each metric as a Markdown table, ready to paste into a PR.
- **GitHub Actions workflow** (`.github/workflows/perf.yml`) serves a sample page, audits it against `budgets.json`, fails the job if any budget is exceeded, and uploads the report as a build artifact.

## Architecture

```
                 ┌──────────────────────────── wpg (src/cli.ts) ────────────────────────────┐
                 │                                                                          │
  URL ──► audit ─┼─► audit.ts ──► Puppeteer + Lighthouse user flow                          │
                 │                 ├─ navigation step ──► LCP, CLS, perf score               │
                 │                 └─ timespan step (scripted clicks/keys) ──► INP           │
                 │        │                                                                 │
                 │        ├─► db.ts ──► perf.db (SQLite: runs table)                        │
                 │        └─► budget.ts ◄── budgets.json ──► PASS / FAIL (exit 1)           │
                 │                                                                          │
       report ───┼─► db.ts ──► report.ts ──► perf-report.html (inline SVG charts)           │
       compare ──┼─► db.ts ──► compare.ts ──► Markdown delta table                          │
                 └──────────────────────────────────────────────────────────────────────────┘
```

| Module | Responsibility |
|---|---|
| `src/cli.ts` | Argument parsing (`node:util` `parseArgs`) and the command handlers |
| `src/audit.ts` | Launches headless Chrome and runs the Lighthouse flow, then pulls out the metrics |
| `src/db.ts` | SQLite schema and queries (`better-sqlite3`) |
| `src/budget.ts` | Loads and validates the budget file and compares each metric to its limit |
| `src/report.ts` | Builds the HTML dashboard and SVG charts (no charting library) |
| `src/compare.ts` | Computes deltas between two runs and formats them as Markdown |

### A note on INP

A Lighthouse navigation audit can't measure INP because nothing interacts with the page. Instead, after the navigation step the tool starts a Lighthouse **timespan** step. In that step it clicks the first button, link or input on the page, clicks the middle of the viewport, presses Tab and Enter, and then reads Lighthouse's `interaction-to-next-paint` audit. This is a lab measurement of scripted interactions and won't match field INP from real users. If a page has nothing to interact with, INP is saved as `NULL` and the budget check shows a warning instead of failing.

## How to run

Requires Node.js 20+. Puppeteer downloads its own Chrome when you run `npm install`.

```bash
npm install
npm run build

# Audit a page and save the result
node dist/cli.js audit https://example.com --label main

# Audit against a budget (exits 1 on regression)
node dist/cli.js audit https://example.com --label feature/login --budget budgets.json

# Compare two branches before merging
node dist/cli.js compare main feature/login --url https://example.com

# Build the dashboard
node dist/cli.js report --budget budgets.json --out perf-report.html
```

All commands accept `--db <path>` (default `perf.db`).

### Budget file

Each budget is a maximum value. LCP and INP are in milliseconds and CLS has no unit. Leave out a metric to skip checking it.

```json
{
  "lcp": 2500,
  "cls": 0.1,
  "inp": 200
}
```

The defaults in `budgets.json` are Google's "good" thresholds for Core Web Vitals.

### CI

`.github/workflows/perf.yml` runs on pushes to `main` and on pull requests. It serves `sample/index.html` with `python3 -m http.server`, audits it with the branch name as the label, and fails the job if any budget is exceeded. `perf-report.html` and `perf.db` are uploaded as the `perf-report` artifact. To use it on your own site, replace the URL in the audit step.

## Results

Example output from a local run against the bundled sample page:

```
$ node dist/cli.js audit http://localhost:8099/ --label main --budget budgets.json
Auditing http://localhost:8099/ [main] ...
Stored run #1 at 2026-12-03T21:59:59.474Z
  LCP  611 ms
  CLS  0.000
  INP  45 ms
  Performance score: 100

Budget check (budgets.json):
  [PASS] LCP  611 ms / budget 2500 ms
  [PASS] CLS  0.000 / budget 0.100
  [PASS] INP  45 ms / budget 200 ms

All metrics within budget.
```

With a stricter budget (`"lcp": 500`), the same kind of run fails:

```
Budget check (tight.json):
  [FAIL] LCP  901 ms / budget 500 ms
  [PASS] CLS  0.000 / budget 0.100
  [PASS] INP  28 ms / budget 200 ms

Performance regression: LCP over budget      (exit code 1)
```

Branch comparison:

```
$ node dist/cli.js compare main feature-x
| Metric | Base | Head | Delta | Change |
|--------|------|------|-------|--------|
| LCP | 942 ms | 901 ms | -41 ms (-4.4%) | better |
| CLS | 0.000 | 0.000 | ±0.000 | same |
| INP | 42 ms | 28 ms | -14 ms (-33.4%) | better |
```

These numbers come from a laptop and will vary between machines and runs. Lighthouse uses simulated mobile throttling by default.

## License

MIT
