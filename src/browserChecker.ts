import { chromium, type Browser } from 'playwright';
import type { BrowserCheckResult } from './types.ts';

const CRASH_SCREEN_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  {
    pattern: /Application error:\s*a client-side exception has occurred/i,
    label: 'Next.js client-side crash',
  },
  {
    pattern: /Unexpected Application Error!/i,
    label: 'React Router error boundary',
  },
  {
    pattern: /Something went wrong\.\s*(Try again|Reload)/i,
    label: 'Runtime error boundary triggered',
  },
  {
    pattern: /\[vite\]\s*Internal Server Error/i,
    label: 'Vite error overlay',
  },
];

export function detectCrashScreen(visibleText: string): string | null {
  for (const { pattern, label } of CRASH_SCREEN_PATTERNS) {
    if (pattern.test(visibleText)) return label;
  }
  return null;
}

export class BrowserRunner {
  private browser: Browser | null = null;

  async init(): Promise<void> {
    if (this.browser) return;
    try {
      this.browser = await chromium.launch({
        channel: 'chrome',
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
      });
    } catch {
      this.browser = await chromium.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-dev-shm-usage'],
      });
    }
  }

  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
    }
  }

  async checkUrl(url: string, timeoutMs = 20000): Promise<BrowserCheckResult> {
    if (!this.browser) {
      await this.init();
    }
    const browser = this.browser!;
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      ignoreHTTPSErrors: false,
    });

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const failedRequests: Array<{ url: string; status: number | null; reason: string }> = [];

    const start = Date.now();
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(timeoutMs);

      const targetOrigin = new URL(url).origin;

      page.on('pageerror', (err) => {
        pageErrors.push(err.message || String(err));
      });

      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const text = msg.text();
          if (!/favicon\.ico/i.test(text)) {
            consoleErrors.push(text.slice(0, 300));
          }
        }
      });

      page.on('requestfailed', (req) => {
        const reqUrl = req.url();
        const failure = req.failure()?.errorText ?? 'failed';
        if (/favicon\.ico/i.test(reqUrl) || failure === 'net::ERR_ABORTED') return;
        const type = req.resourceType();
        if (
          reqUrl.startsWith(targetOrigin) ||
          type === 'script' ||
          type === 'stylesheet' ||
          type === 'document'
        ) {
          failedRequests.push({ url: reqUrl, status: null, reason: failure });
        }
      });

      page.on('response', (res) => {
        const status = res.status();
        if (status < 400) return;
        const resUrl = res.url();
        if (/favicon\.ico/i.test(resUrl)) return;
        const type = res.request().resourceType();
        if (
          resUrl.startsWith(targetOrigin) ||
          type === 'script' ||
          type === 'stylesheet'
        ) {
          failedRequests.push({
            url: resUrl,
            status,
            reason: `HTTP ${status}`,
          });
        }
      });

      const navResponse = await page.goto(url, {
        waitUntil: 'domcontentloaded',
        timeout: timeoutMs,
      });

      // Give SPAs a chance to settle network requests & hydrate without failing on streaming apps
      await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
      await page.waitForTimeout(500);

      const loadTimeMs = Date.now() - start;
      const finalUrl = page.url();
      const statusCode = navResponse ? navResponse.status() : null;

      const snapshot = await page.evaluate(() => {
        const title = document.title?.trim() || null;
        const text = (document.body?.innerText || '').replace(/\s+/g, ' ').trim();
        return {
          title,
          visibleTextLength: text.length,
          visibleTextSample: text.slice(0, 240),
        };
      });

      const crashScreen = detectCrashScreen(snapshot.visibleTextSample);

      return {
        url,
        ok:
          (statusCode === null || (statusCode >= 200 && statusCode < 400)) &&
          snapshot.visibleTextLength > 0 &&
          !crashScreen,
        finalUrl,
        statusCode,
        loadTimeMs,
        title: snapshot.title,
        visibleTextLength: snapshot.visibleTextLength,
        visibleTextSample: snapshot.visibleTextSample,
        pageErrors: pageErrors.slice(0, 10),
        consoleErrors: consoleErrors.slice(0, 10),
        failedRequests: failedRequests.slice(0, 10),
        crashScreen,
        error: null,
      };
    } catch (err) {
      const loadTimeMs = Date.now() - start;
      return {
        url,
        ok: false,
        finalUrl: null,
        statusCode: null,
        loadTimeMs,
        title: null,
        visibleTextLength: 0,
        visibleTextSample: '',
        pageErrors: pageErrors.slice(0, 10),
        consoleErrors: consoleErrors.slice(0, 10),
        failedRequests: failedRequests.slice(0, 10),
        crashScreen: null,
        error: err instanceof Error ? err.message : String(err),
      };
    } finally {
      await context.close().catch(() => {});
    }
  }
}
