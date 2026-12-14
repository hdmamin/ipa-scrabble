// TURN connectivity probe — run with: npx tsx scripts/test-turn.mts
//
// Serves the repo root, opens two headless pages that join the same Trystero
// room with iceTransportPolicy:'relay' (connection succeeds ONLY via TURN),
// and reports whether each candidate TURN server works.

import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 4174;
const ROOT = process.cwd();

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
};

function serve(): http.Server {
  return http.createServer((req, res) => {
    const filePath = path.join(ROOT, decodeURIComponent((req.url ?? '/').split('?')[0]));
    if (!filePath.startsWith(ROOT) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] ?? 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
}

const CANDIDATES: { name: string; cfg: Record<string, unknown> }[] = [
  { name: 'openrelay turn:80 (anon)', cfg: { urls: 'turn:openrelay.metered.ca:80' } },
  { name: 'openrelay turns:443 tcp (anon)', cfg: { urls: 'turns:openrelay.metered.ca:443?transport=tcp' } },
  { name: 'openrelay turn:443 tcp (anon)', cfg: { urls: 'turn:openrelay.metered.ca:443?transport=tcp' } },
];

const TIMEOUT_MS = 25000;

async function probeCandidate(browser: any, name: string, cfg: Record<string, unknown>): Promise<string> {
  const room = `probe-${Math.random().toString(36).slice(2, 8)}`;
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();
  const q = `room=${room}&candidate=${encodeURIComponent(JSON.stringify(cfg))}`;

  try {
    await pageA.goto(`http://localhost:${PORT}/scripts/turn-probe.html?role=a&${q}`);
    await pageB.goto(`http://localhost:${PORT}/scripts/turn-probe.html?role=b&${q}`);

    const deadline = Date.now() + TIMEOUT_MS;
    while (Date.now() < deadline) {
      const statusA = await pageA.evaluate(() => (window as any).__probe?.status);
      if (statusA === 'ok') return 'OK';
      const errors = await pageA.evaluate(() => (window as any).__probe?.errors ?? []);
      if (errors.length) return `FAIL (${errors[0]})`;
      await new Promise((r) => setTimeout(r, 1000));
    }
    const errorsA = await pageA.evaluate(() => (window as any).__probe?.errors ?? []);
    return `TIMEOUT (${errorsA.join('; ') || 'no errors, no connection'})`;
  } finally {
    await ctxA.close();
    await ctxB.close();
  }
}

async function main() {
  const server = serve();
  await new Promise<void>((r) => server.listen(PORT, r));
  const browser = await chromium.launch();

  for (const { name, cfg } of CANDIDATES) {
    const result = await probeCandidate(browser, name, cfg);
    console.log(`  ${result.startsWith('OK') ? '✓' : '✗'} ${name}: ${result}`);
  }

  await browser.close();
  server.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});