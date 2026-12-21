// Usage-weighted tile recalibration (reproducible).
//
// WHY: the original tile counts were calibrated to phoneme occurrences across the
// CMUdict *word list*, where every word counts once. That under-serves sounds
// concentrated in common words (/ʌ/ in "but/up/love" landed on a single tile).
// Scrabble's real tile distribution tracks letter frequency in *actual English*,
// so this script redoes the counts weighted by real-world word usage.
//
// HOW: pull a word-frequency corpus (top 50k English words from
// hermitdave/FrequencyWords — ~1MB, fetched into memory and never committed),
// map each word to its IPA via the CMUdict dictionary, recount phoneme
// occurrences weighted by frequency, then allocate tile counts proportionally.
//
// Run from the repo root:
//   export PATH="$HOME/.pi/agent/bin:$PATH" && npx tsx scripts/recalibrate-frequencies.mts

import { readFileSync } from 'fs';

const FREQ_URL =
  'https://raw.githubusercontent.com/hermitdave/FrequencyWords/master/content/2018/en/en_50k.txt';
const DICT_PATH = 'public/data/cmudict-ipa.json';

// The 36 single-character tile sounds (post-/ɜ/-removal). Affricates (t͡s d͡z t͡ʃ
// d͡ʒ) are tie-bar combos of these chars, so they're counted via their parts;
// the affricate tiles themselves stay at 1 each as conveniences. Blanks are 2.
const TILE_CHARS = new Set('ntsmlkrwpbdgfhvzjʃθðʒŋəiɪaʌʊeɛæuoɑɔɝ'.split(''));

const STRESS = /[\u02C8\u02CC]/g; // ˈ ˌ — not tiles, not sounds
const TIEBAR = /\u0361/g; // ͡ — stripped (matches how validation normalizes)

const SINGLE_CHAR_BUDGET = 102; // tiles for the 36 single-char sounds (+4 affr +2 blanks = 108)

async function main() {
  const res = await fetch(FREQ_URL);
  if (!res.ok) throw new Error(`frequency download failed: HTTP ${res.status}`);
  const text = await res.text(); // kept in memory only — no corpus artifact on disk

  // Parse "word freq" lines into a map.
  const freq = new Map<string, number>();
  let totalFreq = 0;
  for (const line of text.split('\n')) {
    const [w, f] = line.trim().split(/\s+/);
    if (!w || f === undefined) continue;
    const n = Number(f);
    if (!Number.isFinite(n)) continue;
    const key = w.toLowerCase();
    freq.set(key, (freq.get(key) ?? 0) + n);
    totalFreq += n;
  }

  // Dictionary: English word -> IPA pronunciations (primary = first).
  const dict = JSON.parse(readFileSync(DICT_PATH, 'utf8'));
  const entries: Record<string, string[]> = dict.entries;

  // Usage-weighted phoneme counts over each matched word's primary pronunciation.
  const counts: Record<string, number> = {};
  const nonTile = new Map<string, number>();
  let matchedFreq = 0;
  let matchedWords = 0;
  for (const [word, f] of freq) {
    const ipas = entries[word];
    if (!ipas || ipas.length === 0) continue;
    matchedWords++;
    matchedFreq += f;
    const ipa = ipas[0].replace(STRESS, '').replace(TIEBAR, '');
    for (const c of ipa) {
      if (TILE_CHARS.has(c)) counts[c] = (counts[c] ?? 0) + f;
      else nonTile.set(c, (nonTile.get(c) ?? 0) + f);
    }
  }

  console.log(
    `corpus: ${freq.size} words | matched in dict: ${matchedWords} | ` +
      `${((100 * matchedFreq) / totalFreq).toFixed(1)}% of frequency mass`,
  );
  if (nonTile.size) {
    console.log(
      'non-tile chars seen after stripping stress/tie-bar (expect ~none):',
      [...nonTile.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
    );
  }

  // Allocate: proportional to usage-weighted counts, min 1, monotonic to budget.
  const chars = [...TILE_CHARS];
  const totalPhon = chars.reduce((sum, c) => sum + (counts[c] ?? 0), 0);
  const raw: Record<string, number> = {};
  for (const c of chars) raw[c] = ((counts[c] ?? 0) / totalPhon) * SINGLE_CHAR_BUDGET;

  const alloc: Record<string, number> = {};
  for (const c of chars) alloc[c] = Math.max(1, Math.round(raw[c]));
  const sumAlloc = () => chars.reduce((s, c) => s + alloc[c], 0);
  while (sumAlloc() < SINGLE_CHAR_BUDGET) {
    const c = chars.reduce((best, x) => (raw[x] - alloc[x] > raw[best] - alloc[best] ? x : best), chars[0]);
    alloc[c]++;
  }
  while (sumAlloc() > SINGLE_CHAR_BUDGET) {
    const cands = chars.filter((x) => alloc[x] > 1);
    const c = cands.reduce((worst, x) => (raw[x] - alloc[x] < raw[worst] - alloc[worst] ? x : worst), cands[0]);
    alloc[c]--;
  }

  // Report, richest sounds first.
  console.log(`\nusage-weighted allocation (single-char budget ${SINGLE_CHAR_BUDGET}):`);
  const byUsage = [...chars].sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  for (const c of byUsage) {
    const pct = ((100 * (counts[c] ?? 0)) / totalPhon).toFixed(2);
    console.log(`  ${c}  usage ${pct.padStart(5)}%  ->  ${alloc[c]} tiles`);
  }
  console.log(
    `\naffricates: 1 each (t͡s d͡z t͡ʃ d͡ʒ) | blanks: 2 | total bag: ${SINGLE_CHAR_BUDGET + 4 + 2}`,
  );

  // Compact map for applying to ipa-tiles.ts.
  console.log('\nNEW COUNTS (char: count):');
  console.log(JSON.stringify(alloc));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});