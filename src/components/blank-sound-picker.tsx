'use client';

import React from 'react';
import Modal from '@/components/ui/modal';
import { IPA_TILES } from '@/lib/ipa-tiles';

interface BlankSoundPickerProps {
  open: boolean;
  /** Called with the chosen IPA sound. */
  onChoose: (sound: string) => void;
  onCancel: () => void;
}

// Every sound a blank may stand for — i.e. the whole tile catalog minus the
// blanks themselves. Grouped by type so the picker reads like the rack legend.
const GROUPS = [
  { label: 'vowels', match: (t: (typeof IPA_TILES)[number]) => t.type === 'vowel' },
  { label: 'affricates', match: (t: (typeof IPA_TILES)[number]) => t.type === 'affricate' },
  { label: 'consonants', match: (t: (typeof IPA_TILES)[number]) => t.type === 'consonant' },
] as const;

/**
 * Asks the player which sound their blank tile plays as. The blank itself is
 * worth 0 points whatever they pick; the choice is what forms the word.
 */
const BlankSoundPicker: React.FC<BlankSoundPickerProps> = ({ open, onChoose, onCancel }) => (
  <Modal open={open} onClose={onCancel} title="Blank tile — choose a sound">
    <p className="text-xs text-muted-foreground mb-3 text-center">
      It counts as this sound for spelling, but scores 0.
    </p>
    <div className="max-h-[60vh] overflow-y-auto space-y-3">
      {GROUPS.map(({ label, match }) => (
        <div key={label}>
          <div className="font-note text-[11px] uppercase tracking-wide text-muted-foreground mb-1">
            {label}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {IPA_TILES.filter((t) => !t.blank && match(t)).map((t) => (
              <button
                key={t.char}
                onClick={() => onChoose(t.char)}
                title={`${t.description} — ${t.points} pts`}
                className="w-9 h-10 flex items-center justify-center rounded-md bg-[#fffdf6] border-2 border-foreground/25 font-bold text-foreground hover:border-accent-foreground/70 hover:bg-accent hover:scale-105 transition-all"
              >
                {t.char}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
    <div className="mt-4 pt-3 border-t border-dashed border-border flex justify-center">
      <button
        onClick={onCancel}
        className="font-note text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        Cancel — put the tile back
      </button>
    </div>
  </Modal>
);

export default BlankSoundPicker;