#!/usr/bin/env node
/**
 * Download CMUdict and convert it to tile-spellable IPA for word validation.
 *
 * Run: node scripts/download-cmudict.mjs
 * Output: public/data/cmudict-ipa.json (compact JSON)
 *
 * Design notes:
 * - The game's IPA characters must EXACTLY match the tile set in
 *   src/lib/ipa-tiles.ts, so every emitted phoneme is a single tile char
 *   or a concatenation of tile chars (diphthongs like eɪ = 'e' + 'ɪ').
 * - Stress markers (ˈ ˌ) are emitted before the stressed syllable, and
 *   stress-free variants are also indexed so players who skip the stress
 *   tiles still get valid words.
 * - The old converter (download-cmudict.ts) required a stress digit on every
 *   phoneme, so it silently dropped ALL consonants. Fixed here: consonants
 *   carry no stress digit in CMUdict.
 */

import fs from 'fs';
import path from 'path';

const CMUDICT_URL =
  'https://raw.githubusercontent.com/cmusphinx/cmudict/master/cmudict.dict';

// Consonants: single tile chars. Note G→g (U+0067), matching the tile set.
// Affricates are emitted WITHOUT the IPA tie-bar (t͡ʃ → tʃ, d͡ʒ → dʒ): the
// tie-bar is not a tile, so tie-bar'd keys are unreachable by players and
// would make every ch/j/dge word (job, cheese, edge, …) fail challenges.
const CONSONANTS = {
  B: 'b',
  CH: 'tʃ',
  D: 'd',
  DH: 'ð',
  F: 'f',
  G: 'g',
  HH: 'h',
  JH: 'dʒ',
  K: 'k',
  L: 'l',
  M: 'm',
  N: 'n',
  NG: 'ŋ',
  P: 'p',
  R: 'r',
  S: 's',
  SH: 'ʃ',
  T: 't',
  TH: 'θ',
  V: 'v',
  W: 'w',
  Y: 'j',
  Z: 'z',
  ZH: 'ʒ',
};

// Vowels: single tile chars (stress-independent ones)
const VOWEL_BASE = {
  AA: 'ɑ',
  AE: 'æ',
  AO: 'ɔ',
  EH: 'ɛ',
  IH: 'ɪ',
  IY: 'i',
  UW: 'u',
  UH: 'ʊ',
  ER: 'ɝ',
  AXR: 'ɝ',
  AX: 'ə',
};

// Diphthongs: two tile chars each
const DIPHTHONGS = {
  EY: 'eɪ',
  AY: 'aɪ',
  AW: 'aʊ',
  OW: 'oʊ',
  OY: 'ɔɪ',
};

/**
 * Convert one ARPABet phoneme (with optional stress digit) to IPA tile chars.
 * Returns null for phonemes we can't spell.
 */
function phonemeToIPA(token) {
  const m = token.match(/^([A-Z]+)([0-2])?$/);
  if (!m) return null;
  const base = m[1];
  const stress = m[2]; // undefined | '0' | '1' | '2'

  if (base === 'AH') {
    // AH0 (unstressed, e.g. "about") → schwa; AH1/AH2 (e.g. "but") → ʌ
    return stress === '0' ? 'ə' : 'ʌ';
  }
  if (CONSONANTS[base]) return CONSONANTS[base];
  if (VOWEL_BASE[base]) return VOWEL_BASE[base];
  if (DIPHTHONGS[base]) return DIPHTHONGS[base];
  return null;
}

/** Convert a full pronunciation ("K AE1 T") to tile-spellable IPA. */
function pronunciationToIPA(arpabet) {
  const tokens = arpabet.trim().split(/\s+/);
  let out = '';
  let primary = false;
  let secondary = false;

  for (const token of tokens) {
    const stressMatch = token.match(/([0-2])$/);
    const ipa = phonemeToIPA(token);
    if (ipa === null) return null; // unspellable pronunciation — skip word

    const stress = stressMatch ? stressMatch[1] : undefined;
    if (stress === '1' && !primary) {
      out += 'ˈ';
      primary = true;
    } else if (stress === '2' && !secondary && !primary) {
      out += 'ˌ';
      secondary = true;
    }
    out += ipa;
  }
  return out || null;
}

function stripStress(ipa) {
  return ipa.replace(/[ˈˌ]/g, '');
}

// Words missing from CMUdict that the game explicitly wants playable.
// The wug test (Jean Berko Gleason, 1958) is the game's flagship easter
// egg, so "wug" must validate. IPA hand-written in tile characters.
const EXTRA_WORDS = {
  wug: 'wʌg',
  wuggy: 'wʌgi',
};

async function main() {
  console.log('Downloading CMUdict...');
  const res = await fetch(CMUDICT_URL);
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
  const text = await res.text();
  console.log(`Downloaded ${(text.length / 1024 / 1024).toFixed(1)} MB`);

  // Maps, not plain objects: words like "constructor" would hit
  // Object.prototype with ??= and poison the output.
  const entries = new Map(); // word -> [ipa, ...]
  const ipaToWords = new Map(); // ipa (with and without stress) -> [word, ...]

  const pushUnique = (map, key, value) => {
    let arr = map.get(key);
    if (!arr) map.set(key, (arr = []));
    if (!arr.includes(value)) arr.push(value);
  };

  let processed = 0;
  let skipped = 0;

  for (const line of text.split('\n')) {
    if (!line.trim() || line.startsWith(';;;')) continue;
    const parts = line.trim().split(/\s+/);
    if (parts.length < 2) continue;

    // Only plain a-z words; skips alternates ("WORD(2)"), punctuation, digits
    const word = parts[0];
    if (!/^[a-z]+$/.test(word)) {
      skipped++;
      continue;
    }

    const ipa = pronunciationToIPA(parts.slice(1).join(' '));
    if (!ipa) {
      skipped++;
      continue;
    }

    pushUnique(entries, word, ipa);
    pushUnique(ipaToWords, ipa, word);

    // Also index the stress-free form so tiles without stress markers work
    const bare = stripStress(ipa);
    if (bare !== ipa) pushUnique(ipaToWords, bare, word);

    processed++;
  }

  // Inject extra words before serializing
  for (const [word, ipa] of Object.entries(EXTRA_WORDS)) {
    pushUnique(entries, word, ipa);
    pushUnique(ipaToWords, ipa, word);
    const bare = stripStress(ipa);
    if (bare !== ipa) pushUnique(ipaToWords, bare, word);
  }

  const data = {
    entries: Object.fromEntries(entries),
    ipaToWords: Object.fromEntries(ipaToWords),
  };
  const outPath = path.join(process.cwd(), 'public', 'data', 'cmudict-ipa.json');
  fs.writeFileSync(outPath, JSON.stringify(data), 'utf-8');

  const size = fs.statSync(outPath).size;
  console.log(`Processed ${processed} words (skipped ${skipped})`);
  console.log(`Unique IPA sequences: ${ipaToWords.size}`);
  console.log(`Wrote ${(size / 1024 / 1024).toFixed(2)} MB → ${outPath}`);

  // Spot checks
  for (const w of ['cat', 'she', 'wug', 'chomsky', 'but', 'book', 'bird']) {
    console.log(`  ${w}: ${JSON.stringify(entries.get(w))}`);
  }
  console.log(`  reverse "kæt" → ${JSON.stringify(ipaToWords.get('kæt'))}`);
  console.log(`  reverse "ʃi" → ${JSON.stringify(ipaToWords.get('ʃi'))}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});