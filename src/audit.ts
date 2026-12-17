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
  // Pick the first control that is actually on screen. The first match in the DOM is
  // often a skip link positioned off-screen until focused, and clicking it throws
  // "Node is either not clickable or not an Element".
  const handle = await page.evaluateHandle(() => {
    const candidates = document.querySelectorAll<HTMLElement>('button, [role="button"], input, a');
    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const onScreen = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 &&
        r.top < innerHeight && r.left < innerWidth;
      if (onScreen && style.visibility !== 'hidden' && style.pointerEvents !== 'none') return el;
    }
    return null;
  });
  const target = handle.asElement() as import('puppeteer').ElementHandle<Element> | null;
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
