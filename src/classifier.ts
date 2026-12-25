import type {
  BrowserCheckResult,
  HttpCheckResult,
  TargetCheckResult,
  ToolHealthStatus,
} from './types.ts';

const SLOW_LATENCY_MS = 6000;

export function classifyTarget(
  targetType: 'website' | 'demo',
  http: HttpCheckResult,
  browser?: BrowserCheckResult
): TargetCheckResult {
  const reasons: string[] = [];

  if (http.botProtected) {
    reasons.push(http.error ?? 'Bot protection challenge prevented automated verification');
    return { targetType, url: http.url, status: 'blocked', reasons, http, browser };
  }

  if (http.statusCode === null) {
    reasons.push(http.error ?? 'Network or TLS connection failed');
    return { targetType, url: http.url, status: 'broken', reasons, http, browser };
  }

  if (http.statusCode >= 400) {
    reasons.push(http.error ?? `HTTP ${http.statusCode}`);
    return { targetType, url: http.url, status: 'broken', reasons, http, browser };
  }

  if (http.softError) {
    reasons.push(http.softError);
    return { targetType, url: http.url, status: 'broken', reasons, http, browser };
  }

  if (browser) {
    if (browser.error) {
      reasons.push(`Browser load failed: ${browser.error}`);
      return { targetType, url: http.url, status: 'broken', reasons, http, browser };
    }

    if (browser.crashScreen) {
      reasons.push(`Crash screen detected: ${browser.crashScreen}`);
      return { targetType, url: http.url, status: 'broken', reasons, http, browser };
    }

    if (browser.visibleTextLength < 20) {
      reasons.push(
        `Rendered page is blank or nearly empty (${browser.visibleTextLength} chars of visible text)`
      );
      return { targetType, url: http.url, status: 'broken', reasons, http, browser };
    }

    // Degraded signals: page renders, but has runtime errors or failed critical assets
    if (browser.pageErrors.length > 0) {
      reasons.push(`${browser.pageErrors.length} uncaught JS page error(s)`);
    }
    if (browser.failedRequests.length > 0) {
      const serverFails = browser.failedRequests.filter(
        (r) => r.status === null || r.status >= 500
      );
      const clientFails = browser.failedRequests.filter(
        (r) => r.status !== null && r.status >= 400 && r.status < 500
      );
      if (serverFails.length > 0) {
        reasons.push(`${serverFails.length} failed/5xx asset or API request(s)`);
      } else if (clientFails.length > 0) {
        reasons.push(`${clientFails.length} 4xx asset or API request(s)`);
      }
    }
    if (browser.consoleErrors.length > 0 && browser.pageErrors.length === 0) {
      reasons.push(`${browser.consoleErrors.length} console error(s)`);
    }
  } else if (http.isSpaShell) {
    reasons.push('SPA shell detected (JS execution not verified in HTTP-only mode)');
  }

  if (http.latencyMs > SLOW_LATENCY_MS) {
    reasons.push(`Slow HTTP response (${http.latencyMs}ms)`);
  }

  const hasDegraded =
    reasons.length > 0 &&
    !(reasons.length === 1 && reasons[0].startsWith('SPA shell detected'));

  return {
    targetType,
    url: http.url,
    status: hasDegraded ? 'degraded' : 'healthy',
    reasons,
    http,
    browser,
  };
}

export function rollupEntryStatus(targets: TargetCheckResult[]): {
  overallStatus: ToolHealthStatus;
  reasons: string[];
} {
  if (targets.length === 0) {
    return { overallStatus: 'missing_url', reasons: ['No website or demo URL listed'] };
  }

  const statuses = targets.map((t) => t.status);
  const reasons = targets.flatMap((t) =>
    t.reasons.map((r) => (targets.length > 1 ? `[${t.targetType}] ${r}` : r))
  );

  // If any target is broken, entry is broken (unless another target is healthy? Better to flag broken if primary/any target is broken)
  if (statuses.includes('broken')) {
    return { overallStatus: 'broken', reasons };
  }
  if (statuses.includes('degraded')) {
    return { overallStatus: 'degraded', reasons };
  }
  if (statuses.every((s) => s === 'blocked')) {
    return { overallStatus: 'blocked', reasons };
  }
  if (statuses.includes('blocked') && statuses.includes('healthy')) {
    return { overallStatus: 'degraded', reasons };
  }
  return { overallStatus: 'healthy', reasons };
}
