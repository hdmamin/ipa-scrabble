// Game engine — the authoritative rules of IPA Scrabble.
//
// Runs in the HOST's browser. The guest sends move requests and renders
// whatever state the host broadcasts, so there is exactly one source of
// truth per game. Pure module: no React, no networking, no DOM.

import {
  BoardCell,
  GameState,
  IPATile,
  Player,
  createEmptyBoard,
  generateTileId,
} from './game-types';
import { IPA_TILES, createTileBag, BLANK_CHAR } from './ipa-tiles';
import { validateIPAWord } from './word-validation';

export interface MoveRecord {
  playerIndex: number;
  tiles: { row: number; col: number; tile: IPATile }[];
  score: number;
  words: string[];
}

export interface EasterEggTrigger {
  type: 'wug-rain' | 'chomsky-reaction';
  words: string[];
  englishWords: string[];
}

export interface RoomState {
  board: BoardCell[][];
  players: Player[]; // [host] or [host, guest]
  turnIndex: number;
  bag: IPATile[];
  started: boolean;
  over: boolean;
  winner: Player | null;
  history: MoveRecord[];
  consecutivePasses: number;
  /** Index of the last move that was challenged (one challenge per move). */
  lastChallengedMove: number;
}

/** Advance to the next player. */
function advanceTurn(state: RoomState) {
  state.turnIndex = (state.turnIndex + 1) % state.players.length;
}

export interface Placement {
  row: number;
  col: number;
  tileId: string;
  /**
   * For a BLANK tile: the sound it plays as. Required whenever the placed
   * tile is a blank; ignored otherwise. Travels with the placement over the
   * wire, so the host applies exactly the sound the guest picked.
   */
  represents?: string;
}

export interface WordResult {
  word: string; // IPA as spelled on the board
  englishWords: string[];
  score: number;
}

export interface MoveOutcome {
  ok: boolean;
  error?: string;
  score?: number;
  words?: WordResult[];
  bingo?: boolean; // played entire rack (+50)
  easterEgg?: EasterEggTrigger;
  gameOver?: boolean;
}

const CENTER = { row: 7, col: 7 };
const BINGO_BONUS = 50;
// Playing the famous wug-test word ("wug") earns this bonus on top of the
// word's own points — a big reward, but not game-ending. Exported so the
// easter-egg flash can display the exact value.
export const WUG_BONUS = 25;
const RACK_SIZE = 7;

/**
 * The tile a blank becomes once it is on the board: it shows the sound the
 * player chose, but keeps `blank` set (so scoring stays 0, stats ignore it,
 * and the UI can mark it as a wildcard).
 */
function boardTileFor(tile: IPATile, represents?: string): IPATile {
  if (!tile.blank) return tile;
  return { ...tile, char: (represents ?? '').trim() };
}

/** The inverse of `boardTileFor`: send a tile back to a rack as a blank. */
function rackTileFor(tile: IPATile): IPATile {
  return tile.blank ? { ...tile, char: BLANK_CHAR } : tile;
}

// ---------------------------------------------------------------- lifecycle

export function createRoomState(hostId: string, hostName: string): RoomState {
  return {
    board: createEmptyBoard(),
    players: [{ id: hostId, name: hostName, score: 0, tiles: [], isHost: true }],
    turnIndex: 0,
    bag: [],
    started: false,
    over: false,
    winner: null,
    history: [],
    consecutivePasses: 0,
    lastChallengedMove: -1,
  };
}

/** Add the second player and deal tiles. Mutates state; returns false if full. */
export function addGuest(state: RoomState, guestId: string, guestName: string): boolean {
  if (state.players.length >= 2) return false;

  const bag: IPATile[] = createTileBag().map((t) => ({ ...t, id: generateTileId() }));

  const guest: Player = { id: guestId, name: guestName, score: 0, tiles: [], isHost: false };
  state.players.push(guest);
  state.bag = bag;

  // Deal RACK_SIZE tiles to each player
  for (const player of state.players) {
    player.tiles = state.bag.splice(0, RACK_SIZE);
  }

  state.started = true;
  return true;
}

// ---------------------------------------------------------------- validation

function inBounds(row: number, col: number): boolean {
  return row >= 0 && row < 15 && col >= 0 && col < 15;
}

function hasAnyTile(board: BoardCell[][]): boolean {
  return board.some((row) => row.some((cell) => cell.tile !== null));
}

function tileAt(board: BoardCell[][], row: number, col: number): IPATile | null {
  return inBounds(row, col) ? board[row][col].tile : null;
}

/**
 * Structural rules for a placement set (before dictionary checks):
 * straight line, no gaps, touches existing tiles (or covers center first).
 * Returns an error message, or null if the structure is legal.
 */
function checkPlacementStructure(
  board: BoardCell[][],
  placements: Placement[]
): string | null {
  if (placements.length === 0) return 'Place at least one tile';

  const seen = new Set<string>();
  for (const p of placements) {
    if (!inBounds(p.row, p.col)) return 'Off the board';
    const key = `${p.row},${p.col}`;
    if (seen.has(key)) return 'Two tiles in the same cell';
    seen.add(key);
    if (board[p.row][p.col].tile) return 'That cell is already occupied';
  }

  const sameRow = placements.every((p) => p.row === placements[0].row);
  const sameCol = placements.every((p) => p.col === placements[0].col);
  if (!sameRow && !sameCol) return 'Tiles must form a single straight line';

  // No gaps: every cell strictly between the extreme placements must be
  // occupied by an existing tile or another placement in this move.
  const sorted = [...placements].sort((a, b) =>
    sameRow ? a.col - b.col : a.row - b.row
  );
  const placedKeys = new Set(placements.map((p) => `${p.row},${p.col}`));
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (sameRow) {
      for (let c = a.col + 1; c < b.col; c++) {
        if (!board[a.row][c].tile && !placedKeys.has(`${a.row},${c}`)) {
          return 'There is a gap in your word';
        }
      }
    } else {
      for (let r = a.row + 1; r < b.row; r++) {
        if (!board[r][a.col].tile && !placedKeys.has(`${r},${a.col}`)) {
          return 'There is a gap in your word';
        }
      }
    }
  }

  // Must connect to existing tiles, or be the first move through the center
  const boardEmpty = !hasAnyTile(board);
  if (boardEmpty) {
    const coversCenter = placements.some(
      (p) => p.row === CENTER.row && p.col === CENTER.col
    );
    if (!coversCenter) return 'The first word must cover the center ★';
    return null;
  }

  const touchesExisting = placements.some((p) => {
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const t = tileAt(board, p.row + dr, p.col + dc);
      if (t && !placedKeys.has(`${p.row + dr},${p.col + dc}`)) return true;
    }
    return false;
  });
  if (!touchesExisting) return 'Your word must connect to tiles already on the board';

  return null;
}

interface Run {
  row: number;
  col: number;
  direction: 'horizontal' | 'vertical';
  cells: BoardCell[];
  hasNewTile: boolean;
}

/** Extend a run of occupied cells through (row, col) in one direction pair. */
function extractRun(
  board: BoardCell[][],
  row: number,
  col: number,
  direction: 'horizontal' | 'vertical',
  newKeys: Set<string>
): Run {
  let r = row;
  let c = col;
  const dr = direction === 'vertical' ? -1 : 0;
  const dc = direction === 'horizontal' ? -1 : 0;

  while (inBounds(r + dr, c + dc) && board[r + dr][c + dc].tile) {
    r += dr;
    c += dc;
  }

  const cells: BoardCell[] = [];
  let hasNewTile = false;
  while (inBounds(r, c) && board[r][c].tile) {
    cells.push(board[r][c]);
    if (newKeys.has(`${r},${c}`)) hasNewTile = true;
    r += direction === 'vertical' ? 1 : 0;
    c += direction === 'horizontal' ? 1 : 0;
  }

  return { row: cells[0]?.row ?? row, col: cells[0]?.col ?? col, direction, cells, hasNewTile };
}

/** All runs (horizontal + vertical) that contain at least one newly placed tile. */
function findFormedRuns(
  board: BoardCell[][],
  placements: Placement[],
  newKeys: Set<string>
): Run[] {
  const runs: Run[] = [];
  const seen = new Set<string>();

  for (const p of placements) {
    for (const direction of ['horizontal', 'vertical'] as const) {
      const run = extractRun(board, p.row, p.col, direction, newKeys);
      if (!run.hasNewTile) continue;
      const key = `${run.direction}:${run.row},${run.col}`;
      if (seen.has(key)) continue;
      seen.add(key);
      runs.push(run);
    }
  }

  return runs;
}

// ---------------------------------------------------------------- scoring

function scoreRun(board: BoardCell[][], run: Run, newKeys: Set<string>): number {
  let base = 0;
  let wordMultiplier = 1;

  for (const cell of run.cells) {
    if (!cell.tile) continue;
    let tileScore = cell.tile.points;
    const isNew = newKeys.has(`${cell.row},${cell.col}`);

    // Square bonuses apply only to tiles placed THIS turn
    if (isNew) {
      if (cell.type === 'double-letter') tileScore *= 2;
      else if (cell.type === 'triple-letter') tileScore *= 3;

      if (cell.type === 'double-word') wordMultiplier *= 2;
      else if (cell.type === 'triple-word') wordMultiplier *= 3;
      else if (cell.type === 'center') wordMultiplier *= 2;
    }

    base += tileScore;
  }

  return base * wordMultiplier;
}

function checkForEasterEggs(
  ipaWords: string[],
  englishWords: string[]
): EasterEggTrigger | undefined {
  const all = englishWords.map((w) => w.toLowerCase());

  if (all.includes('wug')) {
    return { type: 'wug-rain', words: ipaWords, englishWords };
  }
  if (all.some((w) => w.includes('chomsky'))) {
    return { type: 'chomsky-reaction', words: ipaWords, englishWords };
  }
  // (Removed eggs: hjelmslev/saussure — those names aren't in the
  // CMUdict-derived dictionary, so they could never trigger; piaget — he
  // was a developmental psychologist, not a linguist.)

  return undefined;
}

// ---------------------------------------------------------------- moves

/**
 * Validate and (if legal) apply a move. Mutates `state` only on success.
 * `placements` reference tiles by id in the moving player's rack.
 */
export async function playMove(
  state: RoomState,
  playerId: string,
  placements: Placement[]
): Promise<MoveOutcome> {
  if (state.over) return { ok: false, error: 'The game is over' };
  if (!state.started) return { ok: false, error: 'The game has not started' };

  const playerIndex = state.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) return { ok: false, error: 'You are not in this game' };
  if (playerIndex !== state.turnIndex) return { ok: false, error: 'Not your turn' };

  const player = state.players[playerIndex];

  // Every placed tile must be in the rack, and each physical tile may be
  // used at most once per move (the UI used to allow placing the same tile
  // repeatedly; the engine must enforce it regardless).
  const rackById = new Map(player.tiles.map((t) => [t.id, t]));
  const usedTileIds = new Set<string>();
  const placedTiles: { row: number; col: number; tile: IPATile }[] = [];
  // Board tiles, keyed by placement index: a blank lands as the sound it
  // represents, every other tile lands as itself.
  const boardTiles: IPATile[] = [];
  for (const p of placements) {
    const tile = rackById.get(p.tileId);
    if (!tile) return { ok: false, error: 'That tile is not in your rack' };
    if (usedTileIds.has(p.tileId)) {
      return { ok: false, error: 'Each tile can only be played once per move' };
    }
    if (tile.blank && !(p.represents ?? '').trim()) {
      return { ok: false, error: 'Choose a sound for your blank tile' };
    }
    usedTileIds.add(p.tileId);
    const landed = boardTileFor(tile, p.represents);
    boardTiles.push(landed);
    placedTiles.push({ row: p.row, col: p.col, tile: landed });
  }

  // Structural rules
  const structuralError = checkPlacementStructure(state.board, placements);
  if (structuralError) return { ok: false, error: structuralError };

  // Tentatively place tiles, then find all formed words
  const newKeys = new Set(placements.map((p) => `${p.row},${p.col}`));
  placements.forEach((p, i) => {
    state.board[p.row][p.col].tile = boardTiles[i];
  });

  const runs = findFormedRuns(state.board, placements, newKeys);
  const validRuns = runs.filter((r) => r.cells.length >= 2);

  if (validRuns.length === 0) {
    rollback(state, placements);
    return { ok: false, error: 'A word needs at least two sounds' };
  }

  // CLASSIC RULE: no dictionary gate at play time. Words are trusted until
  // challenged; the challenge re-checks them (see challengeMove).
  const words: WordResult[] = [];
  for (const run of validRuns) {
    const ipa = run.cells.map((c) => c.tile!.char).join('');
    // Lookup runs only to feed easter-egg detection — it never gates the move.
    const englishWords = await validateIPAWord(ipa).catch(() => [] as string[]);
    words.push({ word: ipa, englishWords, score: scoreRun(state.board, run, newKeys) });
  }

  // Commit the move
  let score = words.reduce((sum, w) => sum + w.score, 0);

  // Remove played tiles from the rack and draw back up to RACK_SIZE
  const playedIds = new Set(placements.map((p) => p.tileId));
  player.tiles = player.tiles.filter((t) => !playedIds.has(t.id));
  const toDraw = Math.min(RACK_SIZE - player.tiles.length, state.bag.length);
  player.tiles.push(...state.bag.splice(0, toDraw));

  // Bingo: playing out the entire rack (any remaining count)
  const bingo = player.tiles.length === 0;
  if (bingo) score += BINGO_BONUS;

  const easterEgg = checkForEasterEggs(
    words.map((w) => w.word),
    words.flatMap((w) => w.englishWords)
  );

  // Wug easter egg bonus (see WUG_BONUS). Added to the move's score so the
  // toast, history, and both players' synced state all reflect it.
  if (easterEgg?.type === 'wug-rain') score += WUG_BONUS;

  player.score += score;

  state.history.push({
    playerIndex,
    tiles: placedTiles,
    score,
    words: words.map((w) => w.word),
  });
  state.consecutivePasses = 0;
  state.lastChallengedMove = -1;

  // Game over: a player who empties their rack wins, plus the opponent's
  // remaining tile values
  if (player.tiles.length === 0) {
    const opponent = state.players[1 - playerIndex];
    const leftover = opponent
      ? opponent.tiles.reduce((sum, t) => sum + t.points, 0)
      : 0;
    player.score += leftover;
    state.over = true;
    state.winner = pickWinner(state);
    return { ok: true, score, words, bingo, easterEgg, gameOver: true };
  }

  advanceTurn(state);
  return { ok: true, score, words, bingo, easterEgg };
}

function rollback(state: RoomState, placements: Placement[]) {
  for (const p of placements) {
    state.board[p.row][p.col].tile = null;
  }
}

function pickWinner(state: RoomState): Player | null {
  const [a, b] = state.players;
  if (!a || !b) return null;
  if (a.score === b.score) return null; // tie
  return a.score > b.score ? a : b;
}

export function passTurn(state: RoomState, playerId: string): MoveOutcome {
  if (state.over) return { ok: false, error: 'The game is over' };
  const playerIndex = state.players.findIndex((p) => p.id === playerId);
  if (playerIndex !== state.turnIndex) return { ok: false, error: 'Not your turn' };

  state.consecutivePasses += 1;

  // Game only ends by double pass when the bag is exhausted
  if (state.consecutivePasses >= state.players.length && state.bag.length === 0) {
    state.over = true;
    state.winner = pickWinner(state);
    return { ok: true, gameOver: true };
  }

  advanceTurn(state);
  return { ok: true };
}

export function exchangeTiles(
  state: RoomState,
  playerId: string,
  tileIds: string[]
): MoveOutcome {
  if (state.over) return { ok: false, error: 'The game is over' };
  const playerIndex = state.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) return { ok: false, error: 'You are not in this game' };
  if (playerIndex !== state.turnIndex) return { ok: false, error: 'Not your turn' };

  const player = state.players[playerIndex];
  if (tileIds.length === 0) return { ok: false, error: 'Select tiles to exchange' };
  if (tileIds.length > 3) return { ok: false, error: 'You can exchange at most 3 tiles' };
  if (state.bag.length < tileIds.length) {
    return { ok: false, error: 'The bag is too empty to exchange' };
  }

  const exchanged = player.tiles.filter((t) => tileIds.includes(t.id));
  if (exchanged.length !== tileIds.length) {
    return { ok: false, error: 'Some selected tiles are not in your rack' };
  }

  player.tiles = player.tiles.filter((t) => !tileIds.includes(t.id));
  player.tiles.push(...state.bag.splice(0, tileIds.length));
  state.bag.push(...exchanged.map((t) => ({ ...t, id: generateTileId() })));

  advanceTurn(state);
  return { ok: true };
}

export function resign(state: RoomState, playerId: string): MoveOutcome {
  if (state.over) return { ok: false, error: 'The game is over' };
  const playerIndex = state.players.findIndex((p) => p.id === playerId);
  if (playerIndex === -1) return { ok: false, error: 'You are not in this game' };

  state.over = true;
  state.winner = state.players[1 - playerIndex] ?? null;
  return { ok: true, gameOver: true };
}

// ---------------------------------------------------------------- challenges

export interface ChallengeVerdict {
  /** True if the challenged move checked out. */
  valid: boolean;
  /** True if the move was retracted (invalid challenged move). */
  retracted?: boolean;
  words: { word: string; englishWords: string[] }[];
  /** IPA strings that had no dictionary match (diagnostics for retraction). */
  failed?: string[];
  /** True if the dictionary was unavailable, so validation couldn't run. */
  dictUnavailable?: boolean;
  error?: string;
}

/**
 * Challenge the last move: re-verify every word it formed against the
 * dictionary and confirm the tiles are still on the board.
 *
 * This is the classic mechanic — moves are NOT validated at play time, so
 * the challenge is where word validity gets checked. If the move is bogus,
 * it's retracted: tiles return to the mover's rack, the score is reversed,
 * and the mover loses their turn. If the move stands, the challenger loses
 * their turn and the mover goes again.
 */
export async function challengeMove(
  state: RoomState,
  challengerId: string
): Promise<ChallengeVerdict> {
  if (state.over) return { valid: false, words: [], error: 'The game is over' };
  if (!state.started) return { valid: false, words: [], error: 'The game has not started' };

  const challengerIndex = state.players.findIndex((p) => p.id === challengerId);
  if (challengerIndex === -1) {
    return { valid: false, words: [], error: 'You are not in this game' };
  }

  const lastMove = state.history[state.history.length - 1];
  if (!lastMove) return { valid: false, words: [], error: 'No moves to challenge' };
  if (lastMove.playerIndex === challengerIndex) {
    return { valid: false, words: [], error: "You can't challenge your own move" };
  }
  if (state.lastChallengedMove === state.history.length - 1) {
    return { valid: false, words: [], error: 'That move was already challenged' };
  }
  state.lastChallengedMove = state.history.length - 1;

  const mover = state.players[lastMove.playerIndex];

  // Re-verify each word from the tiles currently on the board
  const words: { word: string; englishWords: string[] }[] = [];
  const failed: string[] = [];
  let allOnBoard = true;
  for (const { row, col } of lastMove.tiles) {
    if (!state.board[row]?.[col]?.tile) allOnBoard = false;
  }
  for (const ipa of lastMove.words) {
    // Rebuild the word string from the live board where possible
    const englishWords = await validateIPAWord(ipa);
    words.push({ word: ipa, englishWords });
    if (englishWords.length === 0) {
      allOnBoard = false;
      failed.push(ipa);
    }
  }

  if (!allOnBoard) {
    // Retract the move. Returned tiles go back to the mover's rack, which
    // may briefly exceed 7 (they drew replacements); it self-corrects on the
    // next move since refills only top up to 7. A blank must come back STILL
    // blank — the sound it stood for is a property of the placement, not of
    // the physical tile, so `rackTileFor` strips it back off.
    for (const t of lastMove.tiles) {
      state.board[t.row][t.col].tile = null;
      mover.tiles.push(rackTileFor(t.tile));
    }
    mover.score -= lastMove.score;
    state.history.pop();
    state.consecutivePasses = 0;

    // The mover loses their turn: hand it to the challenger.
    state.turnIndex = challengerIndex;

    return { valid: false, retracted: true, words, failed };
  }

  // Move stands. Standard Scrabble: "if all challenged words are
  // acceptable, the challenger loses their turn." The turn is currently on
  // the challenger (the mover just played and the turn passed to them), so
  // advance it: the player who played the word goes again and the challenger
  // does NOT get to move. (Previously this flagged a "skip" for later while
  // leaving the turn on the challenger, letting them move once and then
  // awkwardly stealing a turn — not how Scrabble works.)
  advanceTurn(state);
  return { valid: true, words };
}

// ---------------------------------------------------------------- stats

export interface PlayerStats {
  totalFricatives: number;
  totalPlosives: number;
  totalNasals: number;
  totalVowels: number;
  totalAffricates: number;
  mostUsedPhoneme: { phoneme: string; count: number } | null;
  uniquePhonemes: number;
}

const FRICATIVES = ['ʃ', 's', 'z', 'f', 'v', 'θ', 'ð', 'h'];
const PLOSIVES = ['p', 'b', 't', 'd', 'k', 'g', 'ʔ'];
const NASALS = ['m', 'n', 'ŋ'];

export function calculatePlayerStats(tiles: IPATile[]): PlayerStats {
  let totalFricatives = 0;
  let totalPlosives = 0;
  let totalNasals = 0;
  let totalVowels = 0;
  let totalAffricates = 0;
  const phonemeCounts: Record<string, number> = {};

  for (const tile of tiles) {
    // A blank has no sound of its own, so it belongs in no phoneme count and
    // no articulation category.
    if (tile.blank) continue;

    phonemeCounts[tile.char] = (phonemeCounts[tile.char] ?? 0) + 1;

    if (tile.type === 'vowel') totalVowels++;
    else if (tile.type === 'affricate') totalAffricates++;
    else if (FRICATIVES.includes(tile.char)) totalFricatives++;
    else if (PLOSIVES.includes(tile.char)) totalPlosives++;
    else if (NASALS.includes(tile.char)) totalNasals++;
  }

  const sorted = Object.entries(phonemeCounts).sort((a, b) => b[1] - a[1]);

  return {
    totalFricatives,
    totalPlosives,
    totalNasals,
    totalVowels,
    totalAffricates,
    mostUsedPhoneme: sorted[0] ? { phoneme: sorted[0][0], count: sorted[0][1] } : null,
    uniquePhonemes: Object.keys(phonemeCounts).length,
  };
}

/**
 * Per-player stats computed from a (possibly guest-side) GameState's move
 * history — works on both sides of the wire.
 */
export function playerStatsFromHistory(
  players: { id: string }[],
  moveHistory: { playerIndex: number; tiles: { tile: IPATile }[] }[]
): Map<string, PlayerStats> {
  const tilesByPlayer = new Map<string, IPATile[]>();
  for (const move of moveHistory) {
    const player = players[move.playerIndex];
    if (!player) continue;
    const list = tilesByPlayer.get(player.id) ?? [];
    list.push(...move.tiles.map((t) => t.tile));
    tilesByPlayer.set(player.id, list);
  }
  return new Map(
    [...tilesByPlayer].map(([id, tiles]) => [id, calculatePlayerStats(tiles)])
  );
}

// Game-level superlatives for the end screen — events/superlatives that the
// per-player phoneme counts don't already cover (avoids overlap with the
// detailed stats). Computed from the same move history.
export interface GameHighlights {
  biggestPlay: { playerName: string; score: number } | null;
  longestWord: { playerName: string; word: string } | null;
  rarestSound: { playerName: string; phoneme: string } | null;
}

export function gameHighlightsFromHistory(
  players: { name: string }[],
  moveHistory: {
    playerIndex: number;
    score: number;
    words: string[];
    tiles: { tile: IPATile }[];
  }[]
): GameHighlights {
  let biggestPlay: GameHighlights['biggestPlay'] = null;
  let longestWord: GameHighlights['longestWord'] = null;
  let rarestSound: GameHighlights['rarestSound'] = null;
  let rarestPoints = -1;

  for (const move of moveHistory) {
    const playerName = players[move.playerIndex]?.name ?? 'Someone';

    if (!biggestPlay || move.score > biggestPlay.score) {
      biggestPlay = { playerName, score: move.score };
    }
    for (const word of move.words) {
      if (!longestWord || word.length > longestWord.word.length) {
        longestWord = { playerName, word };
      }
    }
    for (const placed of move.tiles) {
      if (placed.tile.blank) continue; // a blank is not a sound
      if (placed.tile.points > rarestPoints) {
        rarestPoints = placed.tile.points;
        rarestSound = { playerName, phoneme: placed.tile.char };
      }
    }
  }

  return { biggestPlay, longestWord, rarestSound };
}

// ---------------------------------------------------------------- wire format

// Compact format broadcast to the guest. The board is reconstructed from
// placements + the static bonus map, so we never send empty cells.

export interface WireState {
  placements: { r: number; c: number; tile: IPATile }[];
  players: { id: string; name: string; score: number; isHost: boolean; tiles: IPATile[] }[];
  turn: number;
  bagCount: number;
  started: boolean;
  over: boolean;
  winner: { id: string; name: string; score: number } | null;
  history: { playerIndex: number; score: number; words: string[]; cells: { r: number; c: number }[] }[];
}

export function toWire(state: RoomState): WireState {
  return {
    placements: state.history.flatMap((move) =>
      move.tiles.map((t) => ({ r: t.row, c: t.col, tile: t.tile }))
    ),
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      score: p.score,
      isHost: p.isHost,
      tiles: p.tiles,
    })),
    turn: state.turnIndex,
    bagCount: state.bag.length,
    started: state.started,
    over: state.over,
    winner: state.winner
      ? { id: state.winner.id, name: state.winner.name, score: state.winner.score }
      : null,
    history: state.history.map((move) => ({
      playerIndex: move.playerIndex,
      score: move.score,
      words: move.words,
      cells: move.tiles.map((t) => ({ r: t.row, c: t.col })),
    })),
  };
}

/** Reconstruct a renderable GameState from wire data (guest side). */
export function fromWire(wire: WireState): GameState {
  const board = createEmptyBoard();
  for (const { r, c, tile } of wire.placements) {
    if (inBounds(r, c)) board[r][c].tile = tile;
  }

  const players: Player[] = wire.players.map((p) => ({ ...p }));
  const lastMove = wire.history[wire.history.length - 1];

  return {
    board,
    players,
    currentPlayerIndex: wire.turn,
    tileBag: [],
    bagCount: wire.bagCount,
    gameStarted: wire.started,
    gameOver: wire.over,
    winner: wire.winner ? ({ ...wire.winner, tiles: [], isHost: false } as Player) : null,
    lastMove: lastMove
      ? lastMove.cells.map((cell) => ({
          row: cell.r,
          col: cell.c,
          tile: board[cell.r][cell.c].tile!,
        }))
      : null,
    moveHistory: wire.history.map((move) => ({
      playerIndex: move.playerIndex,
      score: move.score,
      words: move.words,
      tiles: move.cells.map((cell) => ({
        row: cell.r,
        col: cell.c,
        tile: board[cell.r][cell.c].tile!,
      })),
    })),
  };
}

export { IPA_TILES };