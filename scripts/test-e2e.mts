// End-to-end smoke test — run with: npx tsx scripts/test-e2e.mts
//
// Serves the static export (out/), opens two headless browsers, hosts a game
// in one and joins from the other over the real Firebase RTDB, then plays
// a move and verifies both sides see it.
//
// Requires: `npm run build` first (out/ must exist), and network access to
// Firebase.

import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const PORT = 4173;
const OUT = path.join(process.cwd(), 'out');

const MIME: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain',
};

function serve(): http.Server {
  return http.createServer((req, res) => {
    let filePath = path.join(OUT, req.url === '/' ? '/index.html' : (req.url ?? '').split('?')[0]);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(OUT, 'index.html'); // SPA-ish fallback
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
}

let failures = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.error(`  ✗ ${name}`, extra ?? '');
  }
}

async function main() {
  if (!fs.existsSync(OUT)) {
    console.error('out/ not found — run `npm run build` first');
    process.exit(1);
  }

  const server = serve();
  await new Promise<void>((r) => server.listen(PORT, r));
  console.log(`Serving out/ on http://localhost:${PORT}`);

  const browser = await chromium.launch();
  const hostCtx = await browser.newContext();
  const guestCtx = await browser.newContext(); // separate context = separate user
  const hostPage = await hostCtx.newPage();
  const guestPage = await guestCtx.newPage();

  hostPage.on('pageerror', (e) => console.error('HOST PAGE ERROR:', e.message));
  guestPage.on('pageerror', (e) => console.error('GUEST PAGE ERROR:', e.message));
  hostPage.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('[debug]')) console.error('HOST CONSOLE:', t);
  });
  guestPage.on('console', (m) => {
    const t = m.text();
    if (m.type() === 'error' || t.includes('[debug]')) console.error('GUEST CONSOLE:', t);
  });

  try {
    console.log('loading app...');
    await hostPage.goto(`http://localhost:${PORT}/`);
    await guestPage.goto(`http://localhost:${PORT}/`);
    await hostPage.waitForSelector('text=IPA Scrabble');
    check('lobby renders', true);

    // Wait for dictionary to be ready on both sides (badge disappears)
    await hostPage.waitForSelector('text=No accounts, no installs', { timeout: 10000 });

    console.log('hosting...');
    await hostPage.fill('#playerName', 'Hostling');
    await hostPage.click('button:has-text("Host a Game")');
    await hostPage.waitForSelector('text=Waiting for player 2', { timeout: 10000 });
    const code = await hostPage.locator('.font-mono.font-semibold').first().textContent();
    check('host sees invite code', !!code && code!.length > 5, code);

    console.log('joining (this uses the real Firebase RTDB)...');
    await guestPage.fill('#playerName', 'Guestie');
    await guestPage.fill('#inviteCode', code!.trim());
    await guestPage.click('button:has-text("Join Game")');

    // Guest should transition into the game once the host welcomes them
    try {
      await guestPage.waitForSelector('text=Your Tiles', { timeout: 45000 });
    } catch {
      await hostPage.screenshot({ path: '/tmp/e2e-host.png', fullPage: true });
      await guestPage.screenshot({ path: '/tmp/e2e-guest.png', fullPage: true });
      console.error('host page text:', await hostPage.locator('body').innerText());
      console.error('guest page text:', await guestPage.locator('body').innerText());
      throw new Error('guest never joined — screenshots at /tmp/e2e-*.png');
    }
    check('guest joined the game', true);
    await hostPage.waitForSelector('text=Your Tiles', { timeout: 10000 });
    check('host entered the game', true);

    // Both should see 2 players
    const hostPlayers = await hostPage.locator('text=/\\(You\\)/').count();
    check('host sees themselves in player list', hostPlayers === 1);

    // Host plays the first move: find tiles in rack, click center, place word.
    // The rack is random, so instead of spelling a real word we verify the
    // interaction plumbing: select a tile, click center, undo, replay.
    const rackTiles = hostPage.locator('div.bg-gradient-to-br.from-amber-50 button');
    const rackCount = await rackTiles.count();
    check('host rack has 7 tiles', rackCount === 7, rackCount);

    await rackTiles.first().click();
    await hostPage.waitForSelector('text=Selected Tile');
    check('tile selection shows info card', true);

    // Click the center star cell — target only the board grid (15 inline
    // grid-template-columns), not other grids on the page
    const boardButtons = hostPage.locator('div[style*="grid-template-columns"] > button');
    check('board has 225 cells', (await boardButtons.count()) === 225);
    await boardButtons.nth(7 * 15 + 7).click();
    await hostPage.waitForSelector('button:has-text("Play Move")');
    check('pending move shows Play Move button', true);

    // Undo lifts the tile back
    await hostPage.click('button:has-text("Undo")');
    check('undo clears pending move', (await hostPage.locator('button:has-text("Play Move")').count()) === 0);

    // Replay and submit — likely rejected as "not a word", but the plumbing
    // (guest command path, host validation, reject/state round trip) is what we test.
    await rackTiles.first().click();
    await boardButtons.nth(7 * 15 + 7).click();
    await hostPage.click('button:has-text("Play Move")');

    // Host should get either a score toast or a rejection toast — either way,
    // no hang. Give it 15s. Wait for a toast newer than the join toast.
    const toasts = hostPage.locator('[data-sonner-toast]');
    await hostPage.waitForFunction(
      (prevCount) => document.querySelectorAll('[data-sonner-toast]').length > prevCount,
      await toasts.count(),
      { timeout: 15000 }
    );
    const toastText =
      (await hostPage.locator('[data-sonner-toast]').last().textContent()) ?? '';
    check('move produced feedback', toastText.length > 0, toastText);
    console.log(`    (toast: "${toastText.trim()}")`);

    // The guest should also hear back (reject toast or updated state).
    // Either way the guest must not be stuck waiting.
    await guestPage
      .waitForFunction(
        (prevCount) => document.querySelectorAll('[data-sonner-toast]').length > prevCount,
        await guestPage.locator('[data-sonner-toast]').count(),
        { timeout: 15000 }
      )
      .catch(() => {});
    const guestStillInGame =
      (await guestPage.locator('text=/Your Tiles|wins|tie/i').count()) > 0;
    check('guest still in a coherent game state', guestStillInGame);

    // --- challenge round-trip (regression: stuck submitting flag) ---
    // The host plays two adjacent tiles through the center. There is no
    // dictionary gate at play time (classic rule), so the move COMMITS
    // regardless of whether the random tiles form a word — and the guest
    // can then challenge it.
    console.log('challenge round-trip...');
    const hostRack2 = hostPage.locator('div.bg-gradient-to-br.from-amber-50 button');
    await hostRack2.nth(0).click();
    await boardButtons.nth(7 * 15 + 7).click();
    await hostRack2.nth(1).click();
    await boardButtons.nth(7 * 15 + 8).click();
    await hostPage.click('button:has-text("Play Move")');

    // The guest should see the move land and get the Challenge button
    // (their turn, opponent moved last).
    await guestPage.waitForSelector('button:has-text("Challenge Last Move")', { timeout: 20000 });
    check('guest can challenge the host move', true);
    await guestPage.click('button:has-text("Challenge Last Move")');

    // Wait for the verdict toast on the guest side.
    await guestPage.waitForFunction(
      (prevCount) => document.querySelectorAll('[data-sonner-toast]').length > prevCount,
      await guestPage.locator('[data-sonner-toast]').count(),
      { timeout: 20000 }
    );
    const verdictText =
      (await guestPage.locator('[data-sonner-toast]').last().textContent()) ?? '';
    console.log(`    (verdict: "${verdictText.trim()}")`);

    if (verdictText.includes('Challenge successful')) {
      // Retraction hands the turn to the challenger (the guest). THE bug:
      // the guest's submitting flag used to stick, leaving Play Move
      // disabled forever. Prove the guest can actually submit now.
      const guestRack = guestPage.locator('div.bg-gradient-to-br.from-amber-50 button');
      await guestRack.first().click();
      await guestPage.waitForSelector('text=Selected Tile');
      const guestBoardButtons = guestPage.locator('div[style*="grid-template-columns"] > button');
      await guestBoardButtons.nth(8 * 15 + 7).click(); // adjacent to the (retracted?) center
      const playBtn = guestPage.locator('button:has-text("Play Move")');
      await playBtn.waitFor({ timeout: 5000 });
      check('guest Play Move button is enabled after challenge', await playBtn.isEnabled());
      await playBtn.click();
      await guestPage.waitForFunction(
        (prevCount) => document.querySelectorAll('[data-sonner-toast]').length > prevCount,
        await guestPage.locator('[data-sonner-toast]').count(),
        { timeout: 15000 }
      );
      check('guest move submitted after challenge (feedback received)', true);
    } else {
      // Vanishingly unlikely with random tiles (the 2-tile string would
      // have to be a dictionary word) — don't fail the suite over it.
      console.log('    (challenge failed — move stood; skipping post-challenge submit check)');
    }

    // --- resume: guest refreshes, auto-rejoins, host re-seats them ---
    console.log('guest refresh + auto-rejoin...');
    await guestPage.reload();
    await guestPage.waitForSelector('text=Your Tiles', { timeout: 45000 });
    check('guest auto-rejoined after refresh', true);

    // Host should flip back from "Opponent left" to Connected
    await hostPage.waitForSelector('text=Connected', { timeout: 30000 });
    check('host sees guest reconnected', true);

    // Guest rack should be intact (7 tiles, same game)
    const guestRack = await guestPage.locator('div.bg-gradient-to-br.from-amber-50 button').count();
    check('guest rack intact after rejoin', guestRack === 7, guestRack);

    // Guest sees the connection badge as connected
    await guestPage.waitForSelector('text=Connected', { timeout: 5000 });
    check('guest shows Connected', true);

    console.log(failures === 0 ? '\nE2E PASSED' : `\n${failures} E2E CHECK(S) FAILED`);
  } finally {
    await browser.close();
    server.close();
  }

  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});