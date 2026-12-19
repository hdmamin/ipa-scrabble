# IPA Scrabble

Play Scrabble with the International Phonetic Alphabet — against a friend,
anywhere, with **no accounts and nothing to install**. Both players just
open the same URL.

Game traffic flows through a free **Firebase Realtime Database** instance,
encrypted end-to-end with a key derived from the invite code — Firebase (and
everyone else) sees only ciphertext. Unlike serverless P2P (WebRTC), which
restrictive networks like CGNAT and corporate firewalls can block, every
client keeps one outbound connection to a single well-known server, so
delivery is fast and reliable from any network.

## How to play

1. One player opens the site and clicks **Host a Game**, then shares the
   invite link (or the linguist-named code, e.g. `chomsky-saussure-a3b7`).
2. The other player opens the link (or enters the code) and joins.
3. Click a tile in your rack, click a cell on the board to place it, then hit
   **Play Move**. Click a placed tile to lift it back off; **Undo** clears the
   whole attempt.

### Rules

- First word must cover the center ★ (which counts as a double word).
- Words run in a straight line, may cross existing words, and must connect
  to tiles already on the board.
- **Classic trust rule**: words are *not* auto-validated. You play, your
  opponent judges. Words are checked against
  [CMUdict](http://cmusphinx.sourceforge.net/wiki/cmudict.php) (converted to
  tile-spellable IPA) only when challenged. Stress markers (ˈ ˌ) are
  optional and stripped before checking.
- Bonus squares work like Scrabble: DL/TL multiply the letter, DW/TW the
  word — but only for tiles placed this turn.
- Empty your rack to win: +50 "phoneme flush", plus your opponent's
  remaining tile values. If the bag runs out and both players pass, the
  highest score wins.
- Exchange up to 3 tiles: place them on the board first, then hit Exchange.
- **Challenge** is the word police: if you suspect a word isn't real, hit
  Challenge Last Move. Bogus words get retracted (tiles return, score
  reverses) and the mover loses their turn; if the word stands, *you* lose
  your next turn. One challenge per move.

### Tiles

44 unique phonemes scored by English frequency: common sounds are worth 1–3
points, rare ones (θ ð ʒ ŋ ʔ affricates ɝ) 5–8. Modifier tiles (ˈ ˌ ː ̃) are
free. Word validation uses a dictionary derived from CMUdict (CMU Public
License); the converter lives in `scripts/download-cmudict.mjs`.

## Development

```bash
npm install
npm run dev        # http://localhost:3000 (two browser tabs work for testing;
                   # or one normal + one incognito window)
npm run build      # static export → out/
npm start          # serve the built site locally

npm run test:engine   # game-rules unit tests (no browser needed)
npm run test:e2e      # two-headless-browser P2P test (needs `npm run build` first)
npm run dict          # regenerate the IPA dictionary from CMUdict
```

### Architecture

| Piece | File | Notes |
|---|---|---|
| Game rules | `src/lib/engine.ts` | Pure state machine: placement rules, crossword detection, scoring, easter eggs, game over |
| Networking | `src/lib/net.ts` | Firebase RTDB transport: per-room encrypted message queues + presence map |
| Dictionary | `src/lib/word-validation.ts` | Lazily fetches `public/data/cmudict-ipa.json` (~8 MB) at runtime |
| UI | `src/app/page.tsx` + `src/components/` | Next.js 15 static export; host-authoritative rendering |

The host validates every move with the real dictionary and broadcasts a
compact state snapshot after each action; the guest sends move *requests*.
One source of truth, no state reconciliation.

## Deploying

The game is a static site — any static host works:

- **GitHub Pages** (configured): push to `main` and the included workflow
  (`.github/workflows/deploy.yml`) builds and deploys `out/`. Enable
  *Settings → Pages → Source: GitHub Actions* once. For a project page
  (`<user>.github.io/ipa-scrabble`), the workflow sets
  `NEXT_PUBLIC_BASE_PATH=/ipa-scrabble`; remove that env block for a root
  domain or a `<user>.github.io` repo.
- **Cloudflare Pages / Netlify**: build command `npm run build`, output
  directory `out`. No base path needed.

## Known limitations

- Two players per game; no spectators.
- Guest resume works (refresh/rejoin re-seats you mid-game), but a game is
  lost if the **host** closes their tab — the host is the authority and the
  game lives in their browser.
- Connectivity depends on the Firebase project (`ipa-scrabble`) being up —
  the free/Spark tier, which is plenty for two-player text traffic. Deploy
  the rules in `database-rules.json` (Firebase console → Realtime Database →
  Rules). Messages are encrypted end-to-end; the invite code is the secret
  that unlocks the game room.
- The 0-point modifier tiles (ˈ ˌ ː ̃) are optional markers, ignored when the
  game checks words. The ʔ (glottal stop) and ɾ (tap) tiles are sounds that
  appear in no dictionary word, so a word containing them won't validate.

## Credits

- **CMUdict**: Carnegie Mellon University Speech Group (CMU Public License)
- **Trystero / WebRTC** → removed: browsers behind restrictive NATs can't
  complete direct browser-to-browser links. Public **nostr relays** →
  removed: delivery proved flaky across networks.
- **Firebase Realtime Database** (free Spark tier): the current transport —
  one durable, reconnecting WebSocket per client, instant delivery, built-in
  presence. Messages stay encrypted with an invite-code-derived key.
- **Next.js / React / Tailwind / shadcn-style UI / sonner / framer-motion**