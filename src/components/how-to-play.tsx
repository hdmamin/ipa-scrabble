'use client';

import React from 'react';
import { X, MousePointerClick, Grid3X3, PlayCircle, Swords, Star, Trophy, Shuffle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { IPA_TILES, TILE_EXAMPLES, SPELLING_EXAMPLES } from '@/lib/ipa-tiles';

interface HowToPlayProps {
  open: boolean;
  onClose: () => void;
}

const HowToPlay: React.FC<HowToPlayProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <Card
        className="w-full max-w-2xl max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <CardContent className="p-6 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-hand text-3xl font-bold text-foreground">
              How to Play
            </h2>
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="w-5 h-5" />
            </Button>
          </div>

          {/* Quick start */}
          <section className="space-y-2">
            <h3 className="font-semibold flex items-center gap-2">
              <MousePointerClick className="w-4 h-4" /> The basics
            </h3>
            <ol className="list-decimal list-inside space-y-1.5 text-sm text-muted-foreground">
              <li>
                <strong className="text-foreground">Click a tile</strong> in your rack — it lifts up.
              </li>
              <li>
                <strong className="text-foreground">Click a board cell</strong> to place it. Place
                more tiles the same way. (No dragging — click, then click.)
              </li>
              <li>
                Changed your mind? <strong className="text-foreground">Click a placed tile</strong>{' '}
                to lift it back, or hit <strong className="text-foreground">Undo</strong>.
              </li>
              <li>
                Happy with the word? Hit <strong className="text-foreground">Play Move</strong>.
              </li>
            </ol>
          </section>

          {/* Rules */}
          <section className="space-y-2">
            <h3 className="font-semibold flex items-center gap-2">
              <Swords className="w-4 h-4" /> The rules
            </h3>
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              <li className="flex gap-2">
                <Star className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
                <span>
                  The <strong className="text-foreground">first word</strong> must cover the center
                  ★ (worth double). After that, words must connect to tiles already on the board.
                </span>
              </li>
              <li className="flex gap-2">
                <Grid3X3 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Words run in a straight line and can <strong className="text-foreground">cross</strong>{' '}
                  existing words — every word formed scores.
                </span>
              </li>
              <li className="flex gap-2">
                <Swords className="w-4 h-4 shrink-0 mt-0.5 text-destructive" />
                <span>
                  <strong className="text-foreground">Words are not auto-checked.</strong> If you
                  suspect a word isn&apos;t real, hit <strong className="text-foreground">Challenge</strong>{' '}
                  on their last move: bogus words get taken back and the mover loses their turn; if
                  the word stands, <em>you</em> lose your next turn. One challenge per move.
                </span>
              </li>
              <li className="flex gap-2">
                <Trophy className="w-4 h-4 shrink-0 mt-0.5 text-yellow-500" />
                <span>
                  Empty your rack to win: <strong className="text-foreground">+50</strong> plus your
                  opponent&apos;s leftover tiles. Bonus squares (DL/TL/DW/TW) only count for tiles
                  placed that turn.
                </span>
              </li>
              <li className="flex gap-2">
                <Shuffle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Stuck? Place up to 3 tiles and hit <strong className="text-foreground">Exchange</strong>{' '}
                  to swap them, or <strong className="text-foreground">Pass</strong>.
                </span>
              </li>
            </ul>
          </section>

          {/* Spelling examples */}
          <section className="space-y-2">
            <h3 className="font-semibold flex items-center gap-2">
              <PlayCircle className="w-4 h-4" /> How words are spelled
            </h3>
            <p className="text-sm text-muted-foreground">
              Tiles carry IPA (phonetic) symbols, not letters. Words are checked against an
              American-English dictionary written in these symbols — stress marks are optional:
            </p>
            <div className="flex flex-wrap gap-3">
              {SPELLING_EXAMPLES.map((ex) => (
                <div
                  key={ex.word}
                  className="flex items-center gap-2 bg-muted/50 rounded-lg px-3 py-2"
                >
                  <span className="text-sm font-medium">{ex.word}</span>
                  <span className="text-muted-foreground">→</span>
                  <span className="flex gap-1">
                    {ex.tiles.map((t, i) => (
                      <span
                        key={i}
                        className="w-7 h-8 flex items-center justify-center rounded bg-[#fffdf6] border border-foreground/30 shadow-sm font-bold text-foreground text-sm"
                      >
                        {t}
                      </span>
                    ))}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Tile reference */}
          <section className="space-y-2">
            <h3 className="font-semibold">Tile reference</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {IPA_TILES.map((tile) => (
                <div
                  key={tile.char}
                  className="flex items-center gap-2 bg-muted/40 rounded-lg px-2 py-1.5"
                >
                  <span className="w-8 h-9 flex items-center justify-center rounded bg-[#fffdf6] border border-foreground/30 shadow-sm font-bold text-foreground shrink-0">
                    {tile.char}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-semibold">{tile.points} pts</span>
                      <Badge variant="outline" className="text-[9px] px-1 py-0">
                        ×{tile.count}
                      </Badge>
                    </div>
                    <p className="text-[10px] text-muted-foreground leading-tight">
                      {TILE_EXAMPLES[tile.char] ?? tile.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              Most tiles spell sounds that appear in dictionary words. The four 0-point
              tiles (ˈ ˌ ː ̃) are optional markers — the game ignores them when
              checking your word, so they&apos;re safe to place. The ʔ and ɾ tiles are
              sounds the dictionary never uses: a word containing one will fail a
              challenge.
            </p>
          </section>
        </CardContent>
      </Card>
    </div>
  );
};

export default HowToPlay;