'use client';

import React from 'react';
import { IPATile } from '@/lib/game-types';

interface TileRackProps {
  tiles: IPATile[];
  selectedTile: IPATile | null;
  onTileSelect?: (tile: IPATile) => void;
  isCurrentPlayerTurn?: boolean;
  /** Tiles already placed on the board in the current (unsubmitted) attempt. */
  playedTileIds?: string[];
}

// Tile-type dot colors, kept functional but softened for the paper theme.
const DOT: Record<string, string> = {
  consonant: 'bg-sky-600/70',
  vowel: 'bg-emerald-600/70',
  affricate: 'bg-violet-600/70',
  blank: 'bg-amber-600/70',
};

/** Blanks carry a placeholder `type`, so key the dot off the wildcard flag. */
const dotFor = (tile: IPATile) => DOT[tile.blank ? 'blank' : tile.type] ?? 'bg-muted-foreground/50';

// Legend order; 'blank' has no `type` of its own, hence the explicit list.
const LEGEND = [
  ['consonant', DOT.consonant],
  ['vowel', DOT.vowel],
  ['affricate', DOT.affricate],
  ['blank', DOT.blank],
] as const;

const TileRack: React.FC<TileRackProps> = ({
  tiles,
  selectedTile,
  onTileSelect,
  isCurrentPlayerTurn = true,
  playedTileIds = [],
}) => {
  const played = new Set(playedTileIds);
  return (
    <div data-testid="tile-rack" className="relative bg-card rounded-lg p-4 shadow-md border border-border">
      {/* a bit of tape holding the rack card down */}
      <div className="tape absolute -top-2.5 left-1/2 -translate-x-1/2 w-16 h-5 rounded-[2px]" />
      <h3 className="font-hand text-2xl font-bold text-foreground mb-3 text-center leading-none">
        Your Tiles <span className="text-muted-foreground">({tiles.length - played.size})</span>
      </h3>
      <div className="flex flex-wrap gap-2 justify-center min-h-[60px]">
        {tiles.map((tile, index) => (
          <button
            key={tile.id || index}
            onClick={() => onTileSelect && isCurrentPlayerTurn && onTileSelect(tile)}
            disabled={!isCurrentPlayerTurn || !onTileSelect || played.has(tile.id)}
            className={`
              relative w-12 h-14 sm:w-14 sm:h-16
              flex-shrink-0
              rounded-md shadow-sm border-2
              flex flex-col items-center justify-center
              transition-all duration-200
              bg-[#fffdf6]
              ${played.has(tile.id)
                ? 'opacity-35 grayscale border-border cursor-not-allowed'
                : selectedTile?.id === tile.id
                  ? 'ring-2 ring-accent-foreground/60 scale-110 border-accent-foreground/70 bg-accent'
                  : 'border-foreground/25 hover:scale-105 hover:shadow-md hover:border-foreground/40'
              }
              ${!isCurrentPlayerTurn && !played.has(tile.id) ? 'opacity-60 cursor-not-allowed' : ''}
              ${played.has(tile.id) || !isCurrentPlayerTurn ? '' : 'cursor-pointer'}
            `}
          >
            {/* Tile character — a blank has no face of its own */}
            <span className="text-2xl font-bold text-foreground leading-none">
              {tile.blank ? '?' : tile.char}
            </span>

            {/* Played-in-this-attempt marker */}
            {played.has(tile.id) && (
              <span className="absolute inset-0 flex items-center justify-center text-foreground/60 text-3xl font-light">
                ×
              </span>
            )}

            {/* Points */}
            <span className="absolute bottom-0.5 right-1 text-[11px] font-note text-muted-foreground leading-none">
              {tile.points}
            </span>

            {/* Type indicator */}
            <div className="absolute top-1 left-1">
              <div className={`w-2 h-2 rounded-full ${dotFor(tile)}`} />
            </div>
          </button>
        ))}

        {tiles.length === 0 && (
          <div className="text-muted-foreground font-note text-sm italic py-4">
            No tiles in rack
          </div>
        )}
      </div>

      {/* Tile type legend */}
      <div className="mt-3 pt-3 border-t border-dashed border-border flex flex-wrap gap-x-3 gap-y-1 justify-center font-note text-xs text-muted-foreground">
        {LEGEND.map(([label, color]) => (
          <div key={label} className="flex items-center gap-1">
            <div className={`w-2 h-2 rounded-full ${color}`} />
            <span className="capitalize">{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default TileRack;
