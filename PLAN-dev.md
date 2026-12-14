# Dev Branch Plan — Static, Serverless, P2P IPA Scrabble

> Working doc for the `dev` branch rewrite. Update the Status section as work lands.
> Goal: a game you and your sister can play by opening one URL. No ngrok, no server,
> no Electron, no accounts. Hosted as a static site (e.g. GitHub Pages).

## Architecture (target)

- **Frontend**: Next.js 15 static export (`output: 'export'`) → `out/`, deployable to
  GitHub Pages / Cloudflare Pages / Netlify. No API routes, no server code.
- **Networking**: [Trystero](https://github.com/dmotz/trystero) — serverless P2P over
  public relays (WebRTC data channels, nostr/torrent/mqtt signaling). Invite code = room id.
  Both players just open the URL; host waits in room, guest joins with the code.
- **Game model**: host-authoritative. The host's browser runs the game engine, validates
  every move against the dictionary, and broadcasts compact state deltas. The guest sends
  move requests. Turn-based game → tiny messages, no sync pain.
- **Dictionary**: CMUdict→IPA JSON in `public/data/`, fetched lazily at runtime (NOT
  bundled into the JS). Regenerated with a fixed converter.

## Key files

| File | Role |
|---|---|
| `src/lib/engine.ts` | NEW — pure game-state machine (rooms, moves, scoring, game-over) |
| `src/lib/scoring.ts` | REWRITTEN — correct word formation (crosswords!), bonuses on new tiles only, async dict validation |
| `src/lib/word-validation.ts` | REWRITTEN — lazy runtime dictionary fetch instead of build-time import |
| `src/lib/net.ts` | NEW — Trystero transport + wire protocol |
| `src/app/page.tsx` | REWRITTEN — no ngrok/socket; lobby + game via net.ts; pending-move preview w/ undo; exchange mode |
| `src/components/scrabble-board.tsx` | pending-placement rendering + click-to-undo |
| `src/components/game-info.tsx` | drop Challenge stub (moves are validated on play now) |
| `scripts/download-cmudict.ts` | REWRITTEN — fixes the consonant-dropping bug |
| `public/data/cmudict-ipa.json` | REGENERATED |

## Bugs found (pre-dev) — fix list

1. **Converter bug** (`download-cmudict.ts`): regex `/^([A-Z]+)([0-2])$/` requires a
   stress digit, but CMUdict consonants have none → ALL consonants dropped. Dict shipped
   garbage (`cat → ˈæ`). Validation never worked. → rewrite converter.
2. **Tile/dict mismatch**: converter emits `ɡ` (U+0261) but tile is `g` (U+0067); dict
   has `w ʌ ʊ` sounds the tile set can't spell (`wug`!! the flagship easter egg).
   → add tiles: `w`(2), `ʌ`(2), `ʊ`(2), `ɝ`(4); map `G→g`.
3. **Scoring stubs**: `hasVerticalWord`/`hasHorizontalWord` in scoring.ts always return
   false → crosswords never validated or scored. → rewrite word formation board-aware.
4. **Bonuses applied to old tiles**: `calculateWordScore` re-triggers DL/TL on tiles
   already on the board. → apply only to newly placed cells.
5. **No move rules**: server applied any tiles anywhere — no straight-line check, no
   center-first rule, no dictionary check (see also: server comment "simplified").
   → full rule set in engine.ts.
6. **No game over / easter eggs / stats**: server never emitted `game-over` or
   `easter-egg` events (client listened for them); stats panel hardcoded zeros.
   → engine detects game over (play-out bonus, double-pass end); eggs wired into moves;
   stats computed from moveHistory.
7. **Rack desync**: client locally removed placed tiles from its copy of state while
   the server kept its own rack; no way to undo a placement. → pending placements kept
   separate from committed state, click to undo, Cancel button.
8. **Challenge/Exchange/Resign** were toasts saying "coming soon". → Resign + Exchange
   implemented; Challenge removed (host validates every move at play time, so challenges
   are meaningless).

## Removal list (ngrok / server / scaffold)

- `src/app/api/` (ngrok route + hello route), `scripts/setup-ngrok.js`
- `mini-services/` (socket.io room server) — replaced by engine.ts + net.ts
- `main.js`, `electron/`, `DESKTOP_APP_README.md`, electron-builder config in package.json
- `examples/` (websocket chat demo that seeded the server pattern)
- `Caddyfile`, `.dockerignore`, `prisma/`, `db/`, `src/lib/db.ts` (unused)
- `skills/` (scaffold leftovers: pdf/xlsx/pptx skills, irrelevant to the game)
- deps: ngrok, socket.io, socket.io-client, prisma, @prisma/client, electron*,
  concurrently, wait-on + other verified-unused scaffold deps (verify each by grep)
- layout.tsx metadata (still says "Z.ai Code Scaffold")
- `README.md` / `README-IPA-SCRABBLE.md` rewritten; ngrok docs gone

## Small improvements (in scope)

- Lazy dictionary load with a "dictionary loading/ready" indicator
- Pending-tile preview on board (green tint) + undo by clicking
- Score popup toast on each move (+N pts, word list)
- End-game stats panel wired to real `calculateGameStats`
- GitHub Actions workflow to deploy `out/` to GitHub Pages
- Invite link uses current origin (`?code=...`) instead of hardcoded localhost

## Explicitly OUT of scope (surface at end, don't implement)

- Bigger tile-inventory redesign (diphthong tiles, etc.) beyond the 4 needed vowels
- Wildcard semantics for ː / ̃ modifier tiles
- Single-player / AI opponent, spectator mode, replays
- Account/persistence systems

## Status log

- [x] Repo cloned, branch `dev` created, plan written
- [x] Rewrite dictionary converter + regenerate dictionary (fixed the
      consonant-dropping regex bug; tile-compatible inventory; wug added)
- [x] Add missing tiles (w ʌ ʊ ɝ)
- [x] Rewrite scoring → became `engine.ts` (correct word formation,
      crossword detection, bonuses on new tiles only, async dict validation);
      deleted `scoring.ts`
- [x] word-validation.ts lazy runtime fetch
- [x] engine.ts game state machine (+ smoke tests, `scripts/test-engine.mts`)
- [x] net.ts Trystero transport (fixed: trystero ephemeral userId is not
      stable across connections → app-level player ids in messages)
- [x] page.tsx + components rewrite (pending-move preview + undo, exchange,
      resign, real end-game stats, score toasts, invite link sharing)
- [x] Fixed: bonus-square type codes never rendered; host UI never refreshed
      after its own moves; dual toast systems (radix Toaster + sonner toast()
      meant no toasts ever appeared)
- [x] Static export config + removed server/api/ngrok/electron/scaffold junk
      (incl. prisma, unused ui components, skills/, examples/)
- [x] Docs (README rewrite, layout metadata) + GH Pages workflow (with
      NEXT_PUBLIC_BASE_PATH for project pages)
- [x] Build ✓, typecheck ✓, lint ✓, engine tests ✓, E2E (two headless
      browsers over real nostr relays) ✓

## Decisions made along the way (for user confirmation)

1. Added 4 tiles (w ʌ ʊ ɝ) — required for the dictionary to be spellable;
   without them words like "wug", "but", "book", "bird" can't be played.
   → user: approved.
2. Challenge is now the **real classic mechanic** (user decision): moves are
   NOT dictionary-validated at play time; the challenge is where validity is
   checked. Bogus word challenged → retracted + mover loses turn; word
   stands → challenger skips next turn. Structural rules (straight line,
   gaps, center-first, connectivity) still enforce at play time — they're
   about placement, not vocabulary. Play-time toasts deliberately omit
   English meanings so they don't leak validity. Known wrinkle: a game-ending
   play-out ends the game immediately, leaving no challenge window on the
   final move (accepted for now).
3. Deleted the Electron/desktop-app layer → user: approved.
4. Pruned ~30 unused scaffold deps and the skills/ dir → user: approved.
5. Kept ː and ̃ modifier tiles as 0-point filler; they can't appear in
   dictionary words (no wildcard semantics). Noted in README limitations.
6. Guest resume implemented (refresh → sessionStorage auto-rejoin → host
   re-seats by name). E2E-tested. Host-side resume is impossible without
   infrastructure (host is the authority) — documented.
7. Trystero roles() plugin: skipped — it gates makeState/authority
   machinery we don't use; adopting it meaningfully would mean rewriting
   the message protocol, and cheating isn't a concern for this game.

## Known limitations / future ideas (not implemented)

- No game resume if the HOST closes the tab (guest resume works).
- No guest-side pre-validation of moves (guest waits for host verdict;
   usually <1s over P2P).
- "Classic mode" (no play-time validation; challenges become the real
   mechanic) — would restore tournament-style challenge tension; bigger
   change, deliberately deferred.
- Possible future: passive relay peer to keep room warm; single-player mode.