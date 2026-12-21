export interface IPATile {
  char: string;
  type: 'consonant' | 'vowel' | 'affricate';
  description: string;
  points: number;
  count: number; // Number of tiles in the game
  /** Wildcard tile (see the runtime IPATile for the full contract). */
  blank?: boolean;
}

// A blank's own face. It carries no sound of its own — the player picks one
// when they place it, and that sound lands in the tile's `char` on the board.
export const BLANK_CHAR = '';

// The two wildcards. `type` is a placeholder: nothing may read it while
// `blank` is set (the rack colors blanks separately and stats skip them).
export const BLANK_TILE: IPATile = {
  char: BLANK_CHAR,
  type: 'consonant',
  description: 'blank — wildcard (choose any sound)',
  points: 0,
  count: 2,
  blank: true,
};

// IPA tiles with point values based on phoneme frequency
// Heuristic: Common vowels = 1-2, mid-frequency consonants = 2-4, rare symbols = 5-8
//
// Tile COUNTS are calibrated to each phoneme's frequency in *real-world usage*
// — a 50k-word frequency corpus mapped through the dictionary and weighted by
// how often words are actually used (reproduce with
// scripts/recalibrate-frequencies.mts). That's Scrabble's actual principle:
// tile counts track letter frequency in real English, not a word list where
// every word votes once — so sounds in common words (/ʌ/ in "but/up/love")
// are plentiful, rare ones scarce. (The /ɜ/ tile was removed: it occurs in no
// dictionary word, so a tile of it could never validate.)
export const IPA_TILES: IPATile[] = [
  // Very common consonants (1 point)
  { char: 'n', type: 'consonant', description: 'alveolar nasal', points: 1, count: 6 },
  { char: 't', type: 'consonant', description: 'voiceless alveolar plosive', points: 1, count: 7 },
  { char: 's', type: 'consonant', description: 'voiceless alveolar fricative', points: 1, count: 4 },

  // Common consonants (2 points)
  { char: 'm', type: 'consonant', description: 'bilabial nasal', points: 2, count: 3 },
  { char: 'l', type: 'consonant', description: 'lateral approximant', points: 2, count: 4 },
  { char: 'k', type: 'consonant', description: 'voiceless velar plosive', points: 2, count: 3 },
  { char: 'r', type: 'consonant', description: 'alveolar trill', points: 2, count: 4 },

  // Mid-frequency consonants (3 points)
  { char: 'p', type: 'consonant', description: 'voiceless bilabial plosive', points: 3, count: 2 },
  { char: 'b', type: 'consonant', description: 'voiced bilabial plosive', points: 3, count: 2 },
  { char: 'd', type: 'consonant', description: 'voiced alveolar plosive', points: 3, count: 4 },
  { char: 'g', type: 'consonant', description: 'voiced velar plosive', points: 3, count: 1 },
  { char: 'f', type: 'consonant', description: 'voiceless labiodental fricative', points: 3, count: 1 },
  { char: 'h', type: 'consonant', description: 'glottal fricative', points: 3, count: 2 },

  // Less common consonants (4-5 points)
  { char: 'v', type: 'consonant', description: 'voiced labiodental fricative', points: 4, count: 1 },
  { char: 'z', type: 'consonant', description: 'voiced alveolar fricative', points: 4, count: 2 },
  { char: 'j', type: 'consonant', description: 'palatal approximant', points: 4, count: 2 },
  { char: 'ʃ', type: 'consonant', description: 'voiceless postalveolar fricative', points: 4, count: 1 },
  { char: 'w', type: 'consonant', description: 'labial-velar approximant', points: 2, count: 2 },

  // Rare consonants and special sounds (5-6 points)
  { char: 'θ', type: 'consonant', description: 'voiceless dental fricative', points: 5, count: 1 },
  { char: 'ð', type: 'consonant', description: 'voiced dental fricative', points: 5, count: 2 },
  { char: 'ʒ', type: 'consonant', description: 'voiced postalveolar fricative', points: 5, count: 1 },
  { char: 'ŋ', type: 'consonant', description: 'velar nasal', points: 5, count: 1 },
  // Note: ʔ (glottal stop) and ɾ (tap) were removed — those sounds appear in
  // no dictionary word, so a word containing them could never validate.

  // Affricates (7-8 points - very rare)
  { char: 't͡s', type: 'affricate', description: 'alveolar affricate', points: 7, count: 1 },
  { char: 'd͡z', type: 'affricate', description: 'alveolar affricate', points: 7, count: 1 },
  { char: 't͡ʃ', type: 'affricate', description: 'postalveolar affricate', points: 8, count: 1 },
  { char: 'd͡ʒ', type: 'affricate', description: 'postalveolar affricate', points: 8, count: 1 },

  // Common vowels (1-2 points)
  { char: 'ə', type: 'vowel', description: 'mid central (schwa)', points: 1, count: 5 },
  { char: 'i', type: 'vowel', description: 'close front', points: 1, count: 4 },
  { char: 'ɪ', type: 'vowel', description: 'near-close front', points: 1, count: 10 },
  { char: 'a', type: 'vowel', description: 'open front', points: 2, count: 3 },
  { char: 'ʌ', type: 'vowel', description: 'open-mid back (as in "but")', points: 2, count: 3 },
  { char: 'ʊ', type: 'vowel', description: 'near-close back (as in "book")', points: 2, count: 3 },

  // Mid-frequency vowels (2-3 points)
  { char: 'e', type: 'vowel', description: 'close-mid front', points: 2, count: 2 },
  { char: 'ɛ', type: 'vowel', description: 'open-mid front', points: 2, count: 3 },
  { char: 'æ', type: 'vowel', description: 'near-open front', points: 3, count: 2 },
  { char: 'u', type: 'vowel', description: 'close back', points: 2, count: 3 },
  { char: 'o', type: 'vowel', description: 'close-mid back', points: 2, count: 2 },

  // Less common vowels (3-4 points)
  { char: 'ɑ', type: 'vowel', description: 'open back', points: 3, count: 2 },
  { char: 'ɔ', type: 'vowel', description: 'open-mid back', points: 3, count: 2 },
  // Note: ɜ (open-mid central) was removed — it appears in no dictionary word
  // (the r-colored ɝ covers the "bird" vowel in this American-English dict),
  // so a tile of it could never validate. Same rationale as ʔ/ɾ above.
  { char: 'ɝ', type: 'vowel', description: 'r-colored vowel (as in "bird")', points: 4, count: 2 },

  // Wildcards
  BLANK_TILE,
];

// Create tile bag by expanding counts
export function createTileBag(): IPATile[] {
  const bag: IPATile[] = [];
  for (const tile of IPA_TILES) {
    for (let i = 0; i < tile.count; i++) {
      bag.push({ ...tile });
    }
  }
  return shuffle(bag);
}

// Fisher-Yates shuffle
function shuffle<T>(array: T[]): T[] {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Example hints for the tile reference (American English sounds).
// Every tile is a sound that appears in dictionary words.
export const TILE_EXAMPLES: Record<string, string> = {
  // consonants
  n: 'no', t: 'ten', s: 'see', m: 'man', l: 'leg', k: 'key', r: 'red',
  p: 'pin', b: 'bad', d: 'dog', g: 'go', f: 'fun', h: 'hat', v: 'van',
  z: 'zoo', j: 'yes', ʃ: 'she', w: 'we',
  θ: 'think', ð: 'this', ʒ: 'measure', ŋ: 'sing',
  // vowels (some are diphthong halves — shown as the full sound)
  ə: 'about', i: 'see', ɪ: 'sit', a: 'eye (aɪ)', e: 'say (eɪ)',
  ɛ: 'bed', æ: 'cat', ɑ: 'father', ɔ: 'law', o: 'go (oʊ)',
  u: 'blue', ʊ: 'book', ʌ: 'but', ɝ: 'bird',
  // affricates (the tie-bar is stripped when checking, so these match the
  // dictionary's tie-bar-free forms)
  't͡s': 'the -ts at the end of "cats"',
  'd͡z': 'the -dz at the end of "kids"',
  't͡ʃ': 'the "ch" in "cheese"',
  'd͡ʒ': 'the "j" in "job"',
};

// Worked examples: English word → tile spelling the game accepts
export const SPELLING_EXAMPLES: { word: string; tiles: string[] }[] = [
  { word: 'cat', tiles: ['k', 'æ', 't'] },
  { word: 'she', tiles: ['ʃ', 'i'] },
  { word: 'think', tiles: ['θ', 'ɪ', 'ŋ', 'k'] },
  { word: 'bird', tiles: ['b', 'ɝ', 'd'] },
  { word: 'but', tiles: ['b', 'ʌ', 't'] },
];

// Linguist names for invite codes
export const LINGUIST_NAMES = [
  'chomsky', 'saussure', 'jakobson', 'labov', 'trubetzkoy',
  'hjelmslev', 'bloomfield', 'whorf', 'sapir', 'piaget',
  'halliday', 'chomsky-halle', 'katz', 'fodor', 'harris',
  'sweet', 'jones', 'pike', 'hockett', 'martinet',
  'guillaume', 'tesniere', 'coseriu', 'hymes', 'gumperz',
  'slobin', 'tomasello', 'pink-er', 'chomsky-schutze', 'jackendoff',
  'larson', 'haegeman', 'radford', 'chomsky-lasnik', 'may'
];

// Fun linguistics facts
export const LINGUISTICS_FACTS = [
  "The IPA has 107 letters and 52 diacritics!",
  "The most common sound in human languages is /a/.",
  "The click languages (Khoisan) use consonants found nowhere else.",
  "All languages use vowels, but not all use consonants.",
  "Pirahã is one of the simplest phonological inventories known.",
  "Ubykh had 84 consonants but only 2 vowels (now extinct).",
  "The !Xóõ language has the most phonemes of any language.",
  "Japanese has only 5 vowels, like Spanish and Italian.",
  "Some languages lack the /r/ sound entirely!",
  "The schwa /ə/ is the most common vowel sound in English."
];

// Phoneme type fun facts for easter eggs
export const PHONEME_FACTS = {
  fricative: "Fricatives: created by forcing air through a narrow channel",
  plosive: "Plosives: also called stops, they completely block airflow",
  nasal: "Nasals: produced with airflow through the nose",
  vowel: "Vowels: produced with open vocal tract, always voiced in speech",
  affricate: "Affricates: start as stops but release as fricatives",
  approximant: "Approximants: like vowels but articulated as consonants"
};
