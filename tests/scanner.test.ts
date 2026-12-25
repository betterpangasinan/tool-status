import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { detectCrashScreen } from '../src/browserChecker.ts';
import { classifyTarget, rollupEntryStatus } from '../src/classifier.ts';
import { normalizeHttpUrl } from '../src/directory.ts';
import {
  checkHttpUrl,
  detectBotProtection,
  detectSoftError,
  detectSpaShell,
  extractHtmlTitle,
} from '../src/httpChecker.ts';
import { onRequestPost } from '../functions/api/refresh.ts';
import { appendHistorySnapshot } from '../src/history.ts';
import { formatMarkdownReport } from '../src/reporter.ts';
import type { BrowserCheckResult, HttpCheckResult, ScanReport } from '../src/types.ts';

function makeHttp(overrides: Partial<HttpCheckResult> = {}): HttpCheckResult {
  return {
    url: 'https://example.ph',
    ok: true,
    statusCode: 200,
    finalUrl: 'https://example.ph',
    redirected: false,
    latencyMs: 120,
    contentType: 'text/html; charset=utf-8',
    title: 'Example Tool',
    bodyBytes: 4096,
    isSpaShell: false,
    botProtected: false,
    softError: null,
    error: null,
    ...overrides,
  };
}

function makeBrowser(overrides: Partial<BrowserCheckResult> = {}): BrowserCheckResult {
  return {
    url: 'https://example.ph',
    ok: true,
    finalUrl: 'https://example.ph',
    statusCode: 200,
    loadTimeMs: 850,
    title: 'Example Tool',
    visibleTextLength: 450,
    visibleTextSample: 'Welcome to Example Tool...',
    pageErrors: [],
    consoleErrors: [],
    failedRequests: [],
    crashScreen: null,
    error: null,
    ...overrides,
  };
}

describe('normalizeHttpUrl', () => {
  it('normalizes bare domains and rejects non-http schemes', () => {
    assert.equal(normalizeHttpUrl('bettergov.ph'), 'https://bettergov.ph/');
    assert.equal(normalizeHttpUrl('https://civictech.ph/civictools'), 'https://civictech.ph/civictools');
    assert.equal(normalizeHttpUrl('javascript:alert(1)'), null);
    assert.equal(normalizeHttpUrl('   '), null);
  });
});

describe('HTML & anomaly detectors', () => {
  it('extracts title and detects SPA shells', () => {
    const spa = '<!doctype html><html><head><title>  My   App </title></head><body><div id="root"></div><script type="module" src="/src/main.tsx"></script></body></html>';
    assert.equal(extractHtmlTitle(spa), 'My App');
    assert.equal(detectSpaShell(spa), true);
  });

  it('detects hosting provider soft errors on HTTP 200', () => {
    assert.equal(detectSoftError('<html><body>404: NOT_FOUND Code: DEPLOYMENT_NOT_FOUND</body></html>'), 'Vercel deployment not found');
    assert.equal(detectSoftError("<h1>There isn't a GitHub Pages site here.</h1>"), 'GitHub Pages site not found');
    assert.equal(detectSoftError('<h1>Welcome to Open Data PH</h1>'), null);
  });

  it('detects Cloudflare and Vercel bot protection', () => {
    const cfHeaders = new Headers({ 'cf-mitigated': 'challenge' });
    assert.equal(detectBotProtection(403, cfHeaders, ''), true);
    assert.equal(detectBotProtection(429, new Headers(), ''), true);
    assert.equal(detectBotProtection(200, new Headers(), '<html>ok</html>'), false);
  });

  it('detects runtime crash screens', () => {
    assert.equal(
      detectCrashScreen('Application error: a client-side exception has occurred (see the browser console).'),
      'Next.js client-side crash'
    );
    assert.equal(detectCrashScreen('Normal civic data dashboard'), null);
  });
});

describe('checkHttpUrl', () => {
  it('flags soft-404 Vercel deployment as not ok even on HTTP 200', async () => {
    const mockFetch: typeof fetch = async () =>
      new Response('<html><body>DEPLOYMENT_NOT_FOUND</body></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      });

    const res = await checkHttpUrl('https://dead-app.vercel.app', 5000, mockFetch);
    assert.equal(res.ok, false);
    assert.equal(res.statusCode, 200);
    assert.equal(res.softError, 'Vercel deployment not found');
  });
});

describe('classifyTarget & rollupEntryStatus', () => {
  it('marks blank rendered SPA as broken', () => {
    const result = classifyTarget(
      'website',
      makeHttp({ isSpaShell: true }),
      makeBrowser({ visibleTextLength: 0, visibleTextSample: '' })
    );
    assert.equal(result.status, 'broken');
    assert.match(result.reasons[0], /blank or nearly empty/i);
  });

  it('marks page with uncaught JS error but rendered content as degraded', () => {
    const result = classifyTarget(
      'website',
      makeHttp(),
      makeBrowser({ pageErrors: ['TypeError: Cannot read properties of undefined'] })
    );
    assert.equal(result.status, 'degraded');
    assert.match(result.reasons[0], /uncaught JS page error/i);
  });

  it('marks bot-protected target as blocked', () => {
    const result = classifyTarget(
      'website',
      makeHttp({ ok: false, statusCode: 403, botProtected: true, error: 'Bot protection challenge (HTTP 403)' })
    );
    assert.equal(result.status, 'blocked');
  });

  it('rolls up missing_url when no targets exist', () => {
    const rollup = rollupEntryStatus([]);
    assert.equal(rollup.overallStatus, 'missing_url');
  });
});

describe('formatMarkdownReport', () => {
  it('renders summary counts and broken section', () => {
    const report: ScanReport = {
      source: 'https://civictech.ph/api/directory',
      generatedAt: '2026-12-26T00:00:00.000Z',
      browserEnabled: true,
      summary: {
        totalEntries: 1,
        scannedEntries: 1,
        healthy: 0,
        degraded: 0,
        broken: 1,
        blocked: 0,
        missingUrl: 0,
        repoBroken: 0,
        durationMs: 1200,
      },
      results: [
        {
          slug: 'broken-tool',
          title: 'Broken Tool',
          kind: 'project',
          declaredStatus: 'stable',
          sectors: ['Transparency & Procurement'],
          overallStatus: 'broken',
          reasons: ['HTTP 500 Internal Server Error'],
          targets: [
            {
              targetType: 'website',
              url: 'https://broken.example.ph',
              status: 'broken',
              reasons: ['HTTP 500 Internal Server Error'],
              http: makeHttp({ ok: false, statusCode: 500, error: 'HTTP 500 Internal Server Error' }),
            },
          ],
          checkedAt: '2026-12-26T00:00:00.000Z',
        },
      ],
    };

    const md = formatMarkdownReport(report);
    assert.match(md, /# CivicTools Health Scan Report/);
    assert.match(md, /Broken Tool/);
    assert.match(md, /HTTP 500 Internal Server Error/);
  });
});

describe('appendHistorySnapshot', () => {
  it('appends new snapshot and prunes expired snapshots', () => {
    const oldDate = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    const history = {
      version: 1 as const,
      retentionDays: 30,
      snapshots: [
        {
          t: oldDate,
          summary: { scanned: 1, healthy: 1, degraded: 0, broken: 0, blocked: 0, missingUrl: 0 },
          tools: { old: { s: 'healthy' as const, ms: 100 } },
        },
      ],
    };
    const report: ScanReport = {
      source: 'https://civictech.ph/api/directory',
      generatedAt: new Date().toISOString(),
      browserEnabled: true,
      summary: {
        totalEntries: 1,
        scannedEntries: 1,
        healthy: 1,
        degraded: 0,
        broken: 0,
        blocked: 0,
        missingUrl: 0,
        repoBroken: 0,
        durationMs: 500,
      },
      results: [
        {
          slug: 'fresh-tool',
          title: 'Fresh Tool',
          kind: 'project',
          declaredStatus: 'stable',
          sectors: [],
          overallStatus: 'healthy',
          reasons: [],
          targets: [
            {
              targetType: 'website',
              url: 'https://fresh.ph',
              status: 'healthy',
              reasons: [],
              http: makeHttp({ latencyMs: 210 }),
            },
          ],
          checkedAt: new Date().toISOString(),
        },
      ],
    };

    const next = appendHistorySnapshot(history, report, 30);
    assert.equal(next.snapshots.length, 1);
    assert.equal(next.snapshots[0].tools['fresh-tool'].ms, 210);
  });
});

describe('Cloudflare Pages /api/refresh function', () => {
  it('returns 503 when REFRESH_PASSWORD is not configured', async () => {
    const req = new Request('https://example.pages.dev/api/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'test' }),
    });
    const res = await onRequestPost({ request: req, env: {} });
    assert.equal(res.status, 503);
  });

  it('returns 401 on wrong password', async () => {
    const req = new Request('https://example.pages.dev/api/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'wrong' }),
    });
    const res = await onRequestPost({
      request: req,
      env: { REFRESH_PASSWORD: 'secret-pw', GITHUB_TRIGGER_TOKEN: 'tok' },
    });
    assert.equal(res.status, 401);
  });
});
