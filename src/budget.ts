import { readFileSync } from 'node:fs';
import { METRICS, type Metric } from './format.js';

/** Maximum allowed value per metric. LCP/INP in ms, CLS unitless. */
export type Budget = Partial<Record<Metric, number>>;

export interface BudgetCheck {
  metric: Metric;
  value: number | null;
  budget: number;
  status: 'pass' | 'fail' | 'missing';
}

export function loadBudget(path: string): Budget {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  const budget: Budget = {};
  for (const m of METRICS) {
    if (raw[m] === undefined) continue;
    if (typeof raw[m] !== 'number' || raw[m] < 0) {
      throw new Error(`Invalid budget for "${m}" in ${path}: expected a non-negative number`);
    }
    budget[m] = raw[m];
  }
  const unknown = Object.keys(raw).filter((k) => !METRICS.includes(k as Metric));
  if (unknown.length) throw new Error(`Unknown budget keys in ${path}: ${unknown.join(', ')}`);
  return budget;
}

export function checkBudget(
  values: Record<Metric, number | null>,
  budget: Budget,
): BudgetCheck[] {
  return METRICS.filter((m) => budget[m] !== undefined).map((metric) => {
    const value = values[metric];
    const limit = budget[metric]!;
    const status = value === null ? 'missing' : value > limit ? 'fail' : 'pass';
    return { metric, value, budget: limit, status };
  });
}
