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

    // Wait for the lobby to be interactive
    await hostPage.waitForSelector('button:has-text("Host a Game")', { timeout: 10000 });

    console.log('hosting...');
    await hostPage.click('button:has-text("Host a Game")');
    await hostPage.fill('[role="dialog"] #hostName', 'Hostling');
    await hostPage.click('[role="dialog"] button:has-text("Start Game")');
    await hostPage.waitForSelector('text=Waiting for player 2', { timeout: 10000 });
    const code = await hostPage.locator('.font-mono.font-semibold').first().textContent();
    check('host sees invite code', !!code && code!.length > 5, code);

    console.log('joining (this uses the real Firebase RTDB)...');
    await guestPage.click('button:has-text("Join a Game")');
    await guestPage.fill('[role="dialog"] #joinName', 'Guestie');
    await guestPage.fill('[role="dialog"] #joinCode', code!.trim());
    await guestPage.click('[role="dialog"] button:has-text("Join Game")');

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

    // --- deterministic challenge + regression suite -----------------------
    // Fully deterministic: the guest plays a tile pair verified against the
    // REAL dictionary to be a non-word, so the challenge MUST retract it.
    // This covers three regressions in one flow:
    //   1. host board updates after the guest's move (host deadlock)
    //   2. retraction syncs to BOTH boards (host stale-state bug)
    //   3. guest's submitting flag clears on state (stuck Play Move bug)
    console.log('deterministic challenge round-trip...');

    const dict = JSON.parse(
      fs.readFileSync(path.join(OUT, 'data', 'cmudict-ipa.json'), 'utf-8')
    );
    const guestRackLoc = guestPage.locator('div.bg-gradient-to-br.from-amber-50 button');
    const rackChars: string[] = [];
    const rackN = await guestRackLoc.count();
    for (let i = 0; i < rackN; i++) {
      const txt = ((await guestRackLoc.nth(i).textContent()) ?? '').trim();
      if (txt) rackChars.push(txt.charAt(0)); // tile text = char + points
    }
    // Find an ordered pair whose concatenation is NOT a dictionary key.
    // Only ~221 two-char keys exist in 200k+, so this always succeeds.
    // Stress/modifier tiles are excluded: validation strips them, so a
    // "non-word" pair containing them wouldn't be reliably non-word.
    const SKIP = new Set(['\u02C8', '\u02CC', '\u02D0', '\u0303']); // ˈ ˌ ː ̃
    let badA = -1;
    let badB = -1;
    outer:
    for (let i = 0; i < rackChars.length; i++) {
      if (SKIP.has(rackChars[i])) continue;
      for (let j = 0; j < rackChars.length; j++) {
        if (i === j || SKIP.has(rackChars[j])) continue;
        if (!dict.ipaToWords[rackChars[i] + rackChars[j]]) {
          badA = i;
          badB = j;
          break outer;
        }
      }
    }
    check('found a non-word tile pair in the guest rack', badA >= 0, rackChars);

    if (badA >= 0) {
      const guestBoardButtons = guestPage.locator('div[style*="grid-template-columns"] > button');

      // Host passes → guest's turn.
      await hostPage.click('button:has-text("Pass")');

      // Guest plays the verified non-word through the center. No dictionary
      // gate at play time (classic rule), so it COMMITS.
      await guestRackLoc.nth(badA).click();
      await guestBoardButtons.nth(7 * 15 + 7).click();
      await guestRackLoc.nth(badB).click();
      await guestBoardButtons.nth(7 * 15 + 8).click();
      await guestPage.click('button:has-text("Play Move")');

      // REGRESSION 1: the host must process the guest's move AND refresh its
      // own rendered state. Before the fix the host's board stayed stale and
      // neither player could move afterwards. (7,8) is a normal cell — empty
      // it renders nothing, so non-empty text means a tile landed there.
      // ((7,7) always shows the ★ center label.)
      await hostPage.waitForFunction(
        () => {
          const cells = document.querySelectorAll('div[style*="grid-template-columns"] > button');
          return !!cells[7 * 15 + 8]?.textContent?.trim();
        },
        { timeout: 20000 }
      );
      check('host board updates after guest move (no deadlock)', true);

      // Host challenges the non-word (their turn, opponent moved last).
      // Wait for the dictionary badge to clear first — the host gates
      // challenges until its dictionary is ready.
      await hostPage
        .waitForSelector('text=Dictionary…', { state: 'detached', timeout: 30000 })
        .catch(() => {});
      await hostPage.click('button:has-text("Challenge Last Move")');

      // The retraction MUST happen (the word was verified non-existent).
      await guestPage.waitForFunction(
        () => document.body.innerText.includes('Challenge successful'),
        { timeout: 20000 }
      );
      check('non-word challenge retracted (deterministic)', true);

      // REGRESSION 2: the retraction syncs to BOTH boards.
      await guestPage.waitForFunction(
        () => {
          const cells = document.querySelectorAll('div[style*="grid-template-columns"] > button');
          return !cells[7 * 15 + 8]?.textContent?.trim();
        },
        { timeout: 20000 }
      );
      check('retraction cleared guest board', true);
      await hostPage.waitForFunction(
        () => {
          const cells = document.querySelectorAll('div[style*="grid-template-columns"] > button');
          return !cells[7 * 15 + 8]?.textContent?.trim();
        },
        { timeout: 20000 }
      );
      check('retraction cleared host board', true);

      // REGRESSION 3: the guest's submitting flag (set when it sent the move)
      // must clear when the host's state arrives. Hand the turn back to the
      // guest and prove the Play Move button is ENABLED, not stuck.
      await hostPage.click('button:has-text("Pass")');
      await guestRackLoc.first().click();
      await guestBoardButtons.nth(7 * 15 + 7).click();
      const playBtn = guestPage.locator('button:has-text("Play Move")');
      await playBtn.waitFor({ timeout: 10000 });
      check('guest Play Move button enabled after round-trips (not stuck)', await playBtn.isEnabled());
    }

    // --- resume: guest refreshes, auto-rejoins, host re-seats them ---
    console.log('guest refresh + auto-rejoin...');
    // Capture the rack size BEFORE the refresh so the "intact" check is a true
    // invariant (refresh preserved the rack) rather than a hardcoded count.
    // A successful challenge retraction legitimately returns tiles to the
    // mover's rack (>7, standard Scrabble — self-corrects on the next move),
    // so the post-challenge rack size is not necessarily 7.
    const rackBefore = await guestPage
      .locator('div.bg-gradient-to-br.from-amber-50 button')
      .count();
    await guestPage.reload();
    await guestPage.waitForSelector('text=Your Tiles', { timeout: 45000 });
    check('guest auto-rejoined after refresh', true);

    // Host should flip back from "Opponent left" to Connected
    await hostPage.waitForSelector('text=Connected', { timeout: 30000 });
    check('host sees guest reconnected', true);

    // Guest rack should be intact across the refresh (same size as before).
    const guestRack = await guestPage.locator('div.bg-gradient-to-br.from-amber-50 button').count();
    check('guest rack intact after rejoin', guestRack === rackBefore && guestRack >= 7, {
      rackBefore,
      guestRack,
    });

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