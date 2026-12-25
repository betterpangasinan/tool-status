# CivicTools Scanner

Automated health and functional scanner for every tool listed on [`https://civictech.ph/civictools`](https://civictech.ph/civictools), styled in compliance with the BETTERGOV.PH Design System (`design.md`).

## What it checks

1. **Directory sync**: Fetches live entries from `https://civictech.ph/api/directory` (or a local JSON file).
2. **HTTP & content anomalies**: Status codes, redirects, latency, TLS/DNS errors, hosting provider soft-404s (Vercel, GitHub Pages, Netlify, Heroku, Railway, Cloudflare), bot protection (`429`, Cloudflare/Vercel challenges), and SPA shell detection.
3. **Headless browser functional verification (Playwright + Chrome/Chromium)**: Renders each page, verifies non-empty visible text, detects runtime crash screens, and captures uncaught `pageerror`, `console.error`, and failed asset/API requests.
4. **Repository link check**: Verifies `repoUrl` (GitHub/GitLab) reachability.
5. **Reports & History**: Outputs `report.json`, `report.md`, mobile-first `report.html` (with `/overview`, `/projects`, `/betterlgu`, `/api`, `/cso` views), and optional rolling 30-day `history.json`.

## Local Usage

```bash
npm install
npm test
npm run typecheck

# Full scan (HTTP + headless Chrome/Chromium)
npm run scan

# Start local dashboard at http://localhost:4173
npm run serve
```

## Cloudflare Pages Deployment (Zero D1/KV Limits)

This project deploys as a **pure static site** on Cloudflare Pages (unlimited static reads/bandwidth, \$0/month) updated every 2 hours by [`.github/workflows/scan-and-deploy.yml`](.github/workflows/scan-and-deploy.yml):

1. In your GitHub repository **Settings → Secrets and variables → Actions**:
   - Add **Secrets**:
     - `CLOUDFLARE_API_TOKEN` (Cloudflare API token with *Cloudflare Pages: Edit* permission)
     - `CLOUDFLARE_ACCOUNT_ID`
   - Optional **Variables**:
     - `CLOUDFLARE_PAGES_PROJECT` (defaults to `tool-status`)
     - `CLOUDFLARE_PAGES_URL` (defaults to `https://tool-status.pages.dev`)
2. **Password-protected manual Refresh button (Cloudflare Pages):**
   - In Cloudflare Pages → **Settings → Environment variables** (Production & Preview), add:
     - `REFRESH_PASSWORD` (encrypted/secret — the password required when clicking **Run Fresh Scan** in the deployed UI)
     - `GITHUB_TRIGGER_TOKEN` (encrypted/secret — GitHub PAT with `actions:write` / `workflow` scope on your repo)
     - `GITHUB_REPO` (optional, defaults to `betterpangasinan/tool-status`)
3. Manual local deploy:
   ```bash
   npm run build:pages
   npx wrangler pages deploy dist-pages --project-name=tool-status
   ```
