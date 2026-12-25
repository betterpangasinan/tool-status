import { access, copyFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const REPORTS_DIR = path.resolve(process.cwd(), 'reports');
const PAGES_DIR = path.resolve(process.cwd(), 'dist-pages');

const REDIRECTS = `/overview    /index.html   200
/history     /index.html   200
/projects    /index.html   200
/betterlgu   /index.html   200
/api         /index.html   200
/cso         /index.html   200
/csos        /index.html   200
/api/report  /report.json  200
`;

const HEADERS = `/index.html
  Cache-Control: public, max-age=60

/report.json
  Cache-Control: public, max-age=60
  Access-Control-Allow-Origin: *

/history.json
  Cache-Control: public, max-age=60
  Access-Control-Allow-Origin: *
`;

async function exists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  const htmlPath = path.join(REPORTS_DIR, 'report.html');
  const jsonPath = path.join(REPORTS_DIR, 'report.json');
  const mdPath = path.join(REPORTS_DIR, 'report.md');
  const historyPath = path.join(REPORTS_DIR, 'history.json');

  if (!(await exists(htmlPath)) || !(await exists(jsonPath))) {
    throw new Error('Missing reports/report.html or reports/report.json. Run `npm run scan` first.');
  }

  await mkdir(PAGES_DIR, { recursive: true });
  await copyFile(htmlPath, path.join(PAGES_DIR, 'index.html'));
  await copyFile(jsonPath, path.join(PAGES_DIR, 'report.json'));
  if (await exists(mdPath)) {
    await copyFile(mdPath, path.join(PAGES_DIR, 'report.md'));
  }
  if (await exists(historyPath)) {
    await copyFile(historyPath, path.join(PAGES_DIR, 'history.json'));
  }

  await writeFile(path.join(PAGES_DIR, '_redirects'), REDIRECTS, 'utf8');
  await writeFile(path.join(PAGES_DIR, '_headers'), HEADERS, 'utf8');

  console.log(`Cloudflare Pages static bundle written to ${PAGES_DIR}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
