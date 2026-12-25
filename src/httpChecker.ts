import type { HttpCheckResult, RepoCheckResult } from './types.ts';

const USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 CivicToolsScanner/1.0';

const SOFT_ERROR_PATTERNS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /DEPLOYMENT_NOT_FOUND/i, label: 'Vercel deployment not found' },
  { pattern: /The deployment could not be found on Vercel/i, label: 'Vercel deployment not found' },
  { pattern: /There isn't a GitHub Pages site here/i, label: 'GitHub Pages site not found' },
  { pattern: /Netlify.*Page Not Found|Looks like you've followed a broken link/i, label: 'Netlify page not found' },
  { pattern: /Heroku\s*\|\s*No such app|There's nothing here, yet\.\s*Build something amazing/i, label: 'Heroku app not found' },
  { pattern: /Application failed to respond|Railway.*404/i, label: 'Railway app failed to respond' },
  { pattern: /Error\s+1016\b.*Origin DNS error/is, label: 'Cloudflare Error 1016 (Origin DNS)' },
  { pattern: /Error\s+521\b.*Web server is down/is, label: 'Cloudflare Error 521 (Origin down)' },
  { pattern: /Error\s+522\b.*Connection timed out/is, label: 'Cloudflare Error 522 (Timeout)' },
  { pattern: /This domain (is for sale|has expired|may be for sale)/i, label: 'Parked or expired domain' },
  { pattern: /Account Suspended|This site has been suspended/i, label: 'Hosting account suspended' },
];

const BOT_PROTECTION_BODY_PATTERNS: RegExp[] = [
  /Just a moment\.\.\./i,
  /Checking your browser before accessing/i,
  /cf-browser-verification/i,
  /Attention Required!\s*\|\s*Cloudflare/i,
  /Verify you are human/i,
];

export function extractHtmlTitle(html: string): string | null {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return null;
  return match[1].replace(/\s+/g, ' ').trim() || null;
}

export function detectSpaShell(html: string): boolean {
  const hasRootMount =
    /<div[^>]+id=["'](?:root|app|__next|__nuxt)["'][^>]*>\s*<\/div>/i.test(html) ||
    /<div[^>]+id=["'](?:root|app)["'][^>]*><\/div>/i.test(html);
  const hasModuleScript = /<script[^>]+(?:type=["']module["']|src=)/i.test(html);
  const strippedText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return hasRootMount && hasModuleScript && strippedText.length < 180;
}

export function detectSoftError(html: string): string | null {
  for (const { pattern, label } of SOFT_ERROR_PATTERNS) {
    if (pattern.test(html)) return label;
  }
  return null;
}

export function detectBotProtection(
  status: number,
  headers: Headers,
  htmlSnippet: string
): boolean {
  if (status === 429) return true;
  if (headers.get('cf-mitigated')?.toLowerCase() === 'challenge') return true;
  if (headers.get('x-vercel-mitigated')) return true;
  if (headers.has('x-vercel-challenge-token')) return true;
  if (status === 403 || status === 503) {
    for (const pat of BOT_PROTECTION_BODY_PATTERNS) {
      if (pat.test(htmlSnippet)) return true;
    }
  }
  return false;
}

export async function checkHttpUrl(
  url: string,
  timeoutMs = 15000,
  fetchImpl: typeof fetch = fetch
): Promise<HttpCheckResult> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
    });

    const contentType = response.headers.get('content-type');
    const isTextLike =
      !contentType ||
      /text\/|application\/(?:xhtml\+xml|json|xml)/i.test(contentType);

    let bodyText = '';
    let bodyBytes = 0;

    if (isTextLike) {
      const raw = await response.text();
      bodyBytes = Buffer.byteLength(raw, 'utf8');
      // Only inspect first 256KB for patterns to stay fast
      bodyText = raw.slice(0, 262_144);
    } else {
      // Drain/cancel non-HTML binary responses
      await response.body?.cancel();
      const cl = response.headers.get('content-length');
      bodyBytes = cl ? Number(cl) || 0 : 0;
    }

    const latencyMs = Date.now() - start;
    const statusOk = response.status >= 200 && response.status < 400;
    const botProtected = detectBotProtection(response.status, response.headers, bodyText);
    const softError = isTextLike ? detectSoftError(bodyText) : null;
    const title = isTextLike ? extractHtmlTitle(bodyText) : null;
    const isSpaShell = isTextLike ? detectSpaShell(bodyText) : false;

    const emptyHtml =
      isTextLike &&
      /text\/html/i.test(contentType ?? 'text/html') &&
      bodyBytes < 80;

    const effectiveSoftError =
      softError ?? (emptyHtml ? `Near-empty HTML response (${bodyBytes} bytes)` : null);

    return {
      url,
      ok: statusOk && !effectiveSoftError && !botProtected,
      statusCode: response.status,
      finalUrl: response.url || url,
      redirected: Boolean(response.redirected),
      latencyMs,
      contentType,
      title,
      bodyBytes,
      isSpaShell,
      botProtected,
      softError: effectiveSoftError,
      error: statusOk
        ? effectiveSoftError
        : botProtected
          ? `Bot protection challenge (HTTP ${response.status})`
          : `HTTP ${response.status} ${response.statusText}`.trim(),
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    const cause = err instanceof Error && 'cause' in err ? String((err as { cause?: unknown }).cause ?? '') : '';
    const rawMsg =
      err instanceof Error
        ? err.name === 'AbortError'
          ? `Timeout after ${timeoutMs}ms`
          : err.message
        : 'Unknown network error';
    const error = cause && !rawMsg.includes(cause) ? `${rawMsg} (${cause})` : rawMsg;

    return {
      url,
      ok: false,
      statusCode: null,
      finalUrl: null,
      redirected: false,
      latencyMs,
      contentType: null,
      title: null,
      bodyBytes: 0,
      isSpaShell: false,
      botProtected: false,
      softError: null,
      error,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkRepoUrl(
  url: string,
  timeoutMs = 10000,
  fetchImpl: typeof fetch = fetch
): Promise<RepoCheckResult> {
  const start = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let response = await fetchImpl(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: { 'User-Agent': 'CivicTools-Scanner/1.0' },
    });
    if (response.status === 405 || response.status === 501) {
      response = await fetchImpl(url, {
        method: 'GET',
        redirect: 'follow',
        signal: controller.signal,
        headers: { 'User-Agent': 'CivicTools-Scanner/1.0' },
      });
    }
    const latencyMs = Date.now() - start;
    const ok = response.status >= 200 && response.status < 400;
    return {
      url,
      ok,
      statusCode: response.status,
      latencyMs,
      error: ok ? null : `HTTP ${response.status} ${response.statusText}`.trim(),
    };
  } catch (err) {
    const latencyMs = Date.now() - start;
    return {
      url,
      ok: false,
      statusCode: null,
      latencyMs,
      error:
        err instanceof Error
          ? err.name === 'AbortError'
            ? `Timeout after ${timeoutMs}ms`
            : err.message
          : 'Unknown error',
    };
  } finally {
    clearTimeout(timer);
  }
}
