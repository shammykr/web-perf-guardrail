export type Metric = 'lcp' | 'cls' | 'inp';

export const METRICS: Metric[] = ['lcp', 'cls', 'inp'];

export const METRIC_LABELS: Record<Metric, string> = {
  lcp: 'Largest Contentful Paint',
  cls: 'Cumulative Layout Shift',
  inp: 'Interaction to Next Paint',
};

export function fmt(metric: Metric, value: number | null | undefined): string {
  if (value === null || value === undefined) return 'n/a';
  return metric === 'cls' ? value.toFixed(3) : `${Math.round(value)} ms`;
}
