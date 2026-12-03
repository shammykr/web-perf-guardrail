import puppeteer, { type Page } from 'puppeteer';
import { startFlow } from 'lighthouse';

export interface VitalsResult {
  lcp: number | null; // ms
  cls: number | null; // unitless
  inp: number | null; // ms
  perfScore: number | null; // 0-100
}

function numeric(lhr: any, auditId: string): number | null {
  const audit = lhr?.audits?.[auditId];
  return typeof audit?.numericValue === 'number' ? audit.numericValue : null;
}

// Simulate a few user interactions so Lighthouse has something to measure INP against.
async function interact(page: Page): Promise<void> {
  const { width, height } = page.viewport() ?? { width: 412, height: 823 };
  const target = await page.$('button, [role="button"], input, a');
  if (target) {
    // Prevent navigation away from the page if the target is a link.
    await page.evaluate(() =>
      document.addEventListener('click', (e) => e.preventDefault(), { capture: true }),
    );
    await target.click();
  }
  await page.mouse.click(width / 2, height / 2);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await new Promise((r) => setTimeout(r, 500));
}

/**
 * Runs a Lighthouse user flow against `url`:
 *   1. a navigation step (LCP, CLS, performance score)
 *   2. a timespan step with scripted interactions (INP)
 * Lab navigations alone cannot measure INP, which needs real input events.
 */
export async function runAudit(url: string): Promise<VitalsResult> {
  const browser = await puppeteer.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage();
    const flow = await startFlow(page, { name: 'web-perf-guardrail' });

    await flow.navigate(url, { name: 'navigation' });

    await flow.startTimespan({ name: 'interaction' });
    await interact(page);
    await flow.endTimespan();

    const result = await flow.createFlowResult();
    const [nav, span] = result.steps.map((s) => s.lhr);

    const score = nav.categories?.performance?.score;
    return {
      lcp: numeric(nav, 'largest-contentful-paint'),
      cls: numeric(nav, 'cumulative-layout-shift'),
      inp: numeric(span, 'interaction-to-next-paint'),
      perfScore: typeof score === 'number' ? Math.round(score * 100) : null,
    };
  } finally {
    await browser.close();
  }
}
