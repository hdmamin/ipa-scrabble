// Dev-only preview harness data — NOT used in real gameplay.
//
// `createMockGame()` builds a realistic-looking *finished* game so the game-over
// screen (the Score Race chart + Game Stats panel) can be previewed on localhost
// without playing a full game. It is consumed by the `?preview=gameover`
// trigger in app/page.tsx (gated to development).
//
// The words are real American-English IPA spelled with single-character tiles
// (no affricates / stress marks, so every char maps cleanly to a tile). Per-move
// scores are hand-tuned for a close, interesting trajectory (43–42).

import {
  GameState,
  IPATile,
  PlacedTile,
  createEmptyBoard,
  generateTileId,
} from './game-types';
import { IPA_TILES } from './ipa-tiles';

const DEF_BY_CHAR = new Map(IPA_TILES.map((t) => [t.char, t]));

/** Build a runtime tile for an IPA char, pulling type/points from the catalog. */
function tileFor(char: string): IPATile {
  const def = DEF_BY_CHAR.get(char);
  return {
    id: generateTileId(),
    char,
    type: def?.type ?? 'vowel',
    description: def?.description ?? '',
    points: def?.points ?? 0,
  };
}

/** Spell an IPA word out as a horizontal run of placed tiles. */
function tilesForWord(word: string, row: number, col: number): PlacedTile[] {
  return [...word].map((ch, i) => ({ tile: tileFor(ch), row, col: col + i }));
}

interface MockMove {
  player: number;
  words: string[]; // what the chart annotates (one entry per formed word)
  playChars: string; // the tiles physically played (drives the stats)
  score: number;
}

// A close 9-move game: P0 edges it 43–42. Move index 2 is a two-word
// intersection ("cat" /kæt/ also forming "at" /æt/) to exercise the chart's
// one-word-per-line annotations.
const MOVES: MockMove[] = [
  { player: 0, words: ['ðə'], playChars: 'ðə', score: 6 },
  { player: 1, words: ['ʃi'], playChars: 'ʃi', score: 8 },
  { player: 0, words: ['kæt', 'æt'], playChars: 'kæt', score: 15 },
  { player: 1, words: ['θɪŋk'], playChars: 'θɪŋk', score: 13 },
  { player: 0, words: ['bɝd'], playChars: 'bɝd', score: 10 },
  { player: 1, words: ['bʊk'], playChars: 'bʊk', score: 12 },
  { player: 0, words: ['fɪʃ'], playChars: 'fɪʃ', score: 9 },
  { player: 1, words: ['ʌp'], playChars: 'ʌp', score: 9 },
  { player: 0, words: ['ɪz'], playChars: 'ɪz', score: 3 },
];

export function createMockGame(): GameState {
  const players = [
    { id: 'mock-p0', name: 'Rosa', score: 43, tiles: [], isHost: true },
    { id: 'mock-p1', name: 'Kai', score: 42, tiles: [], isHost: false },
  ];
  const moveHistory = MOVES.map((m, i) => ({
    playerIndex: m.player,
    tiles: tilesForWord(m.playChars, 7, 5 + i),
    score: m.score,
    words: m.words,
  }));
  return {
    board: createEmptyBoard(),
    players,
    currentPlayerIndex: 0,
    tileBag: [],
    bagCount: 0,
    gameStarted: true,
    gameOver: true,
    winner: players[0],
    lastMove: null,
    moveHistory,
  };
}