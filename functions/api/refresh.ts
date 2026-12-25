interface PagesEnv {
  REFRESH_PASSWORD?: string;
  GITHUB_TRIGGER_TOKEN?: string;
  GITHUB_REPO?: string;
  GITHUB_WORKFLOW?: string;
}

function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  const len = Math.max(ab.length, bb.length);
  let diff = ab.length ^ bb.length;
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

export async function onRequestPost(context: {
  request: Request;
  env: PagesEnv;
}): Promise<Response> {
  const { request, env } = context;

  if (!env.REFRESH_PASSWORD) {
    return Response.json(
      { ok: false, error: 'REFRESH_PASSWORD is not configured in Cloudflare Pages.' },
      { status: 503 }
    );
  }

  let password = '';
  try {
    const body = (await request.json()) as { password?: string };
    password = String(body?.password ?? '');
  } catch {
    return Response.json({ ok: false, error: 'Invalid JSON body' }, { status: 400 });
  }

  if (!password || !timingSafeEqual(password, env.REFRESH_PASSWORD)) {
    return Response.json({ ok: false, error: 'Incorrect password' }, { status: 401 });
  }

  if (!env.GITHUB_TRIGGER_TOKEN) {
    return Response.json(
      { ok: false, error: 'GITHUB_TRIGGER_TOKEN is not configured in Cloudflare Pages.' },
      { status: 503 }
    );
  }

  const repo = env.GITHUB_REPO || 'betterpangasinan/tool-status';
  const workflow = env.GITHUB_WORKFLOW || 'scan-and-deploy.yml';

  const ghRes = await fetch(
    `https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.GITHUB_TRIGGER_TOKEN}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'CivicTools-Scanner-Pages/1.0',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ref: 'main' }),
    }
  );

  if (!ghRes.ok) {
    const errText = await ghRes.text().catch(() => '');
    return Response.json(
      {
        ok: false,
        error: `GitHub dispatch failed (HTTP ${ghRes.status}): ${errText.slice(0, 200)}`,
      },
      { status: 502 }
    );
  }

  return Response.json(
    {
      ok: true,
      message: 'Scan workflow triggered. Dashboard will update automatically in ~2–3 minutes.',
    },
    { status: 202 }
  );
}
