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
- [ ] Rewrite dictionary converter + regenerate dictionary
- [ ] Add missing tiles (w ʌ ʊ ɝ)
- [ ] Rewrite scoring.ts (correct word formation, bonuses, async validation)
- [ ] word-validation.ts lazy fetch
- [ ] engine.ts game state machine
- [ ] net.ts Trystero transport
- [ ] page.tsx + components rewrite
- [ ] Static export config + remove server/api routes + scaffold junk
- [ ] Docs + metadata + GH Pages workflow
- [ ] Build, typecheck, engine smoke test, lint
- [ ] Final report