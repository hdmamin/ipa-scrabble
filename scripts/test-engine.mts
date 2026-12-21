// Engine smoke test — run with: npx tsx scripts/test-engine.ts
//
// Mocks the dictionary (fetch is stubbed before engine import) and exercises
// the critical rules: first-move center, straight lines, gaps, crosswords,
// bonus squares, bingo end-game, wire round-trip.

// --- mock dictionary -------------------------------------------------------
const mockDict = {
  entries: {
    at: ['æt'],
    cat: ['kæt'],
    ti: ['tɪ'],
    wug: ['wʌg'],
  },
  ipaToWords: {
    æt: ['at'],
    kæt: ['cat'],
    'kˈæt': ['cat'],
    tɪ: ['ti'],
    'wʌg': ['wug'],
  },
};

(globalThis as any).fetch = async () => ({
  ok: true,
  json: async () => mockDict,
});

// Import AFTER the fetch mock is in place
const {
  createRoomState,
  addGuest,
  playMove,
  passTurn,
  exchangeTiles,
  challengeMove,
  resign,
  toWire,
  fromWire,
  calculatePlayerStats,
} = await import('../src/lib/engine');
const { IPA_TILES, createTileBag } = await import('../src/lib/ipa-tiles');

const FULL_BAG = IPA_TILES.reduce((sum, t) => sum + t.count, 0);

let failures = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    console.log(`  ✓ ${name}`);
  } else {
    failures++;
    console.error(`  ✗ ${name}`, extra ?? '');
  }
}

function tile(char: string, points = 1) {
  return {
    id: `t-${char}-${Math.random().toString(36).slice(2, 6)}`,
    char,
    type: 'consonant' as const,
    description: '',
    points,
  };
}

function blankTile() {
  return {
    id: `blank-${Math.random().toString(36).slice(2, 6)}`,
    char: '',
    type: 'consonant' as const,
    description: 'blank — wildcard',
    points: 0,
    blank: true,
  };
}

function setup() {
  const state = createRoomState('host-1', 'Host');
  addGuest(state, 'guest-1', 'Guest');
  return state;
}

async function main() {
  console.log('lifecycle');
  {
    const s = setup();
    check('game started with 2 players', s.started && s.players.length === 2);
    check('each player has 7 tiles', s.players.every((p) => p.tiles.length === 7));
    check(`bag has ${FULL_BAG - 14} tiles left`, s.bag.length === FULL_BAG - 14, s.bag.length);
    check('tile ids unique', new Set(s.bag.map((t) => t.id)).size === s.bag.length);
    check('third player rejected', addGuest(s, 'x', 'X') === false);
  }

  console.log('placement rules');
  {
    const s = setup();
    const host = s.players[0];
    const k = tile('k'); const a = tile('a'); const t = tile('t');
    host.tiles = [k, a, t];

    let r = await playMove(s, 'host-1', [{ row: 5, col: 5, tileId: k.id }, { row: 5, col: 6, tileId: a.id }]);
    check('first move must cover center', !r.ok && /center/.test(r.error ?? ''), r.error);

    r = await playMove(s, 'host-1', [{ row: 5, col: 5, tileId: k.id }]);
    check('tile away from center rejected', !r.ok);

    r = await playMove(s, 'host-1', [
      { row: 7, col: 6, tileId: k.id },
      { row: 9, col: 9, tileId: a.id },
    ]);
    check('L-shaped placement rejected', !r.ok && /straight/.test(r.error ?? ''), r.error);

    r = await playMove(s, 'host-1', [
      { row: 7, col: 5, tileId: k.id },
      { row: 7, col: 7, tileId: t.id },
    ]);
    check('gap in word rejected', !r.ok && /gap/.test(r.error ?? ''), r.error);

    r = await playMove(s, 'guest-1', [{ row: 7, col: 7, tileId: k.id }]);
    check('not-your-turn rejected', !r.ok && /turn/.test(r.error ?? ''));

    r = await playMove(s, 'host-1', [{ row: 7, col: 7, tileId: 'bogus' }]);
    check('tile not in rack rejected', !r.ok);

    // Board must be unchanged after rejections
    check('board untouched after rejections', !s.board[7][7].tile && s.players[0].tiles.length === 3);
  }

  console.log('scoring & crosswords');
  {
    const s = setup();
    const host = s.players[0];
    const k = tile('k', 2); const a = tile('æ', 3); const t = tile('t', 1); const i = tile('ɪ', 1);
    host.tiles = [k, a, t, i];

    // kæt horizontally with æ on the center star
    let r = await playMove(s, 'host-1', [
      { row: 7, col: 6, tileId: k.id },
      { row: 7, col: 7, tileId: a.id },
      { row: 7, col: 8, tileId: t.id },
    ]);
    // k(2)+æ(3)+t(1) = 6, center doubles → 12
    check('first word "kæt" valid', r.ok, r.error);
    check('center double-word score = 12', r.score === 12, r.score);
    check('turn passed to guest', s.turnIndex === 1);

    // Crossword: ɪ on the DL square (8,8), under the t → "tɪ" vertically
    passTurn(s, 'guest-1');
    host.tiles = [i];
    r = await playMove(s, 'host-1', [{ row: 8, col: 8, tileId: i.id }]);
    // t(1) + ɪ(1)×2 (DL under the new tile) = 3
    check('crossword move valid', r.ok, r.error);
    check('crossword + DL square = 3', r.score === 3, r.score);
    check('word list includes crossword', r.words?.some((w) => w.word === 'tɪ'), r.words);
    check('old tile did not re-trigger bonuses', s.players[0].score === 15, s.players[0].score);
  }

  console.log('classic rules: unvalidated play, challenge retracts');
  {
    const s = setup();
    const host = s.players[0];
    const z = tile('z'); const q = tile('q');
    host.tiles = [z, q];

    const r = await playMove(s, 'host-1', [
      { row: 7, col: 7, tileId: z.id },
      { row: 7, col: 8, tileId: q.id },
    ]);
    check('bogus word plays without validation', r.ok === true, r.error);
    check('score committed tentatively', host.score > 0, host.score);

    const v = await challengeMove(s, 'guest-1');
    check('challenge retracts bogus word', v.valid === false && v.retracted === true, v);
    check('score reversed', host.score === 0, host.score);
    check('mover loses their turn', s.turnIndex === 1, s.turnIndex);
    check('tiles returned to rack', host.tiles.some((t) => t.id === z.id) && host.tiles.some((t) => t.id === q.id));
  }

  console.log('bingo & game over');
  {
    const s = setup();
    const host = s.players[0];
    const k = tile('k', 2); const a = tile('æ', 3); const t = tile('t', 1);
    host.tiles = [k, a, t];
    s.bag = [];
    s.players[1].tiles = [tile('z', 3), tile('v', 2)]; // 5 points leftover

    const r = await playMove(s, 'host-1', [
      { row: 7, col: 6, tileId: k.id },
      { row: 7, col: 7, tileId: a.id },
      { row: 7, col: 8, tileId: t.id },
    ]);
    check('bingo detected', r.ok && r.bingo === true, r);
    // move scored 12 + 50 bingo = 62 on the turn; +5 opponent leftover settled
    // into the player total → 67
    check('bingo scores 62 on the turn, 67 total with leftover', r.score === 62 && host.score === 67, {
      score: r.score,
      total: host.score,
    });
    check('game over', s.over === true);
    check('host wins', s.winner?.id === 'host-1');
  }

  console.log('double pass ends game when bag empty');
  {
    const s = setup();
    s.bag = [];
    passTurn(s, 'host-1');
    check('single pass does not end game', !s.over);
    passTurn(s, 'guest-1');
    check('double pass ends game', s.over === true);
  }

  console.log('exchange & resign');
  {
    const s = setup();
    const before = [...s.players[0].tiles];
    const r = exchangeTiles(s, 'host-1', [before[0].id, before[1].id]);
    check('exchange ok', r.ok, r.error);
    check('rack still 7', s.players[0].tiles.length === 7);
    check('bag size unchanged', s.bag.length === FULL_BAG - 14);
    check('turn moved to guest', s.turnIndex === 1);

    const r2 = exchangeTiles(s, 'guest-1', ['nope']);
    check('exchange rejects wrong player tiles', !r2.ok);

    const r3 = resign(s, 'guest-1');
    check('resign makes host the winner', r3.ok && s.winner?.id === 'host-1');
  }

  console.log('challenges');
  {
    const s = setup();
    const host = s.players[0];
    const k = tile('k', 2); const a = tile('æ', 3); const t = tile('t', 1);
    host.tiles = [k, a, t];
    await playMove(s, 'host-1', [
      { row: 7, col: 6, tileId: k.id },
      { row: 7, col: 7, tileId: a.id },
      { row: 7, col: 8, tileId: t.id },
    ]);

    let v = await challengeMove(s, 'host-1');
    check('cannot challenge your own move', !!v.error && /own move/.test(v.error), v.error);

    v = await challengeMove(s, 'guest-1');
    check('valid move survives challenge', v.valid === true, v);
    // Standard Scrabble: the challenger loses their turn. The turn was on the
    // guest (the host just played), so a failed challenge hands it back to the
    // player who played — the guest does not get to move.
    check('failed challenge returns the turn to the player who played', s.turnIndex === 0, s.turnIndex);

    v = await challengeMove(s, 'guest-1');
    check('second challenge on same move rejected', !!v.error, v.error);

    // The guest cannot play on the turn it just lost — it's the host's turn.
    const r = await playMove(s, 'guest-1', [{ row: 7, col: 4, tileId: s.players[1].tiles[0].id }]);
    check('challenger cannot move after failing a challenge', !r.ok && /turn/.test(r.error ?? ''), r.error);
  }

  console.log('challenge retraction of a bogus move');
  {
    const s = setup();
    const host = s.players[0];
    const k = tile('k', 2); const a = tile('æ', 3); const t = tile('t', 1);
    host.tiles = [k, a, t];
    await playMove(s, 'host-1', [
      { row: 7, col: 6, tileId: k.id },
      { row: 7, col: 7, tileId: a.id },
      { row: 7, col: 8, tileId: t.id },
    ]);
    const scoreAfterMove = host.score;
    check('move scored', scoreAfterMove === 12, scoreAfterMove);

    // Simulate a move that somehow landed bogus (bug/desync scenario)
    s.history[0].words = ['zʒz'];

    const v = await challengeMove(s, 'guest-1');
    check('bogus move retracted', v.valid === false && v.retracted === true, v);
    check('score reversed', host.score === 0, host.score);
    // Rack was refilled to 7 after the move; retraction adds the 3 back
    const rackIds = new Set(host.tiles.map((t) => t.id));
    check('original tiles returned to rack', rackIds.has(k.id) && rackIds.has(a.id) && rackIds.has(t.id));
    check('board cleared', !s.board[7][7].tile && !s.board[7][6].tile);
    check('turn goes to challenger', s.turnIndex === 1);
    check('history popped', s.history.length === 0);
  }

  console.log('blank (wildcard) tiles');
  {
    check('bag holds exactly 2 blanks', createTileBag().filter((t) => t.blank).length === 2);

    const s = setup();
    const host = s.players[0];
    const k = tile('k', 2); const t = tile('t', 1); const blank = blankTile();
    host.tiles = [k, blank, t];

    let r = await playMove(s, 'host-1', [
      { row: 7, col: 6, tileId: k.id },
      { row: 7, col: 7, tileId: blank.id }, // no sound chosen
      { row: 7, col: 8, tileId: t.id },
    ]);
    check('blank without a chosen sound rejected', !r.ok && /blank/i.test(r.error ?? ''), r.error);
    check('board untouched after that rejection', !s.board[7][7].tile);

    r = await playMove(s, 'host-1', [
      { row: 7, col: 6, tileId: k.id },
      { row: 7, col: 7, tileId: blank.id, represents: 'æ' },
      { row: 7, col: 8, tileId: t.id },
    ]);
    check('blank plays as the chosen sound', r.ok, r.error);
    // The formed word must be spelled with the blank's sound and look up as
    // "cat" — proof the sound reached word-building and the dictionary.
    const word = r.words?.find((w) => w.word === 'kæt');
    check('blank makes the word validate', word?.englishWords.includes('cat') === true, word);
    // k(2) + blank(0) + t(1), doubled by the center star
    check('blank scores 0', r.score === 6, r.score);
    check(
      'board tile shows the sound but stays a blank',
      s.board[7][7].tile?.char === 'æ' && s.board[7][7].tile?.blank === true,
      s.board[7][7].tile
    );
    check(
      'blanks stay out of phoneme stats',
      calculatePlayerStats([blankTile(), blankTile()]).uniquePhonemes === 0
    );
  }

  console.log('retraction returns a blank as a blank');
  {
    const s = setup();
    const host = s.players[0];
    const z = tile('z', 1); const blank = blankTile();
    host.tiles = [z, blank];

    const r = await playMove(s, 'host-1', [
      { row: 7, col: 7, tileId: z.id },
      { row: 7, col: 8, tileId: blank.id, represents: 'æ' }, // "zæ" is not a word
    ]);
    check('bogus word containing a blank plays', r.ok, r.error);

    const v = await challengeMove(s, 'guest-1');
    check('bogus move retracted', v.valid === false && v.retracted === true, v);
    const back = host.tiles.find((t) => t.id === blank.id);
    check(
      'blank returns to the rack still blank',
      back?.blank === true && back?.char === '',
      back
    );
    check('board cleared', !s.board[7][7].tile && !s.board[7][8].tile);
  }

  console.log('wire round-trip');
  {
    const s2 = setup();
    const h2 = s2.players[0];
    const t2 = tile('t', 1); const a2 = tile('æ', 3);
    h2.tiles = [t2, a2];
    await playMove(s2, 'host-1', [
      { row: 7, col: 7, tileId: a2.id },
      { row: 7, col: 8, tileId: t2.id },
    ]);

    const wire = toWire(s2);
    const gs = fromWire(wire);
    check('wire players match', gs.players.length === 2 && gs.players[0].name === 'Host');
    check('wire bag count', gs.bagCount === s2.bag.length);
    check('wire board reconstructed', gs.board[7][7].tile?.char === 'æ' && gs.board[7][8].tile?.char === 't');
    check('wire bonus squares intact', gs.board[0][0].type === 'triple-word');
    check('wire scores match', gs.players[0].score === s2.players[0].score);
    check('wire turn matches', gs.currentPlayerIndex === s2.turnIndex);
  }

  console.log('wug easter egg bonus');
  {
    const s = setup();
    const host = s.players[0];
    const w = tile('w', 2);
    const uh = tile('\u028c', 2);
    const g = tile('g', 3);
    host.tiles = [w, uh, g];
    const r = await playMove(s, 'host-1', [
      { row: 7, col: 6, tileId: w.id },
      { row: 7, col: 7, tileId: uh.id },
      { row: 7, col: 8, tileId: g.id },
    ]);
    check('wug move accepted', r.ok, r);
    // w(2)+ʌ(2)+g(3) = 7, doubled by the center star = 14, + the 25 wug bonus
    check('wug bonus applied (7×2 center + 25 = 39)', r.score === 39, r.score);
    check('wug easter egg triggered', r.easterEgg?.type === 'wug-rain', r.easterEgg);
  }

  console.log('real dictionary: tile spellability');
  {
    const fs = await import('fs');
    const realDict = JSON.parse(
      fs.readFileSync(new URL('../public/data/cmudict-ipa.json', import.meta.url), 'utf-8')
    );

    // Structural guard — the check that would have caught the tie-bar bug:
    // every character in every dictionary key must be placeable as a tile.
    // Stress markers (ˈ ˌ) are excluded: players don't place them, but every
    // word also has a stress-free variant indexed, so it stays spellable.
    // Any OTHER non-tile character (e.g. a tie-bar regression) would make
    // some word unspellable.
    const tileSet = new Set(IPA_TILES.map((t) => t.char));
    const STRESS = new Set(['\u02C8', '\u02CC']); // ˈ ˌ
    const badChars = new Set<string>();
    for (const k of Object.keys(realDict.ipaToWords)) {
      for (const c of k) {
        if (!tileSet.has(c) && !STRESS.has(c)) badChars.add(c);
      }
    }
    check(
      'all dictionary keys spellable with tiles',
      badChars.size === 0,
      `unspellable chars: ${[...badChars].map((c) => JSON.stringify(c)).join(' ')}`
    );

    // Words spelled the way a player would spell them (tile chars only) must
    // validate against the REAL dictionary, via the real validateIPAWord.
    // Fresh module instance (query-string import) so it loads the real dict.
    (globalThis as any).fetch = async () => ({ ok: true, json: async () => realDict });
    const wv = await import('../src/lib/word-validation?real=1');
    const cases: [string, string, string][] = [
      ['cat', 'kæt', 'cat'],
      ['job (affricate, no tie-bar)', 'dʒˈɑb', 'job'],
      ['cheese (affricate)', 'tʃˈiz', 'cheese'],
      ['edge (affricate)', 'ˈɛdʒ', 'edge'],
      ['hike', 'hˈaɪk', 'hike'],
      ['wug', 'wʌg', 'wug'],
      ['chomsky', 'tʃˈɑmski', 'chomsky'],
      // The actual affricate TILES carry a tie-bar (t͡ʃ d͡ʒ t͡s d͡z); these must
      // validate identically to the separate-tile spellings above.
      ['job (tie-bar tile d͡ʒ)', 'd͡ʒˈɑb', 'job'],
      ['cheese (tie-bar tile t͡ʃ)', 't͡ʃˈiz', 'cheese'],
      ['kids (tie-bar tile d͡z)', 'kɪd͡z', 'kids'],
    ];
    for (const [label, ipa, expectWord] of cases) {
      const words = await wv.validateIPAWord(ipa);
      check(`${label} validates`, words.includes(expectWord), words.slice(0, 3));
    }
  }

  console.log(failures === 0 ? '\nALL TESTS PASSED' : `\n${failures} TEST(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});