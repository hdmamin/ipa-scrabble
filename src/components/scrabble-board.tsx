'use client';

import React from 'react';
import { BoardCell, IPATile } from '@/lib/game-types';

export interface PendingTile {
  row: number;
  col: number;
  tile: IPATile;
}

interface ScrabbleBoardProps {
  board: BoardCell[][];
  onCellClick?: (row: number, col: number) => void;
  isCurrentPlayerTurn?: boolean;
  /** Tiles placed this turn but not yet submitted (shown as a preview). */
  pending?: PendingTile[];
}

// Bonus-square tints, kept as soft "highlighter" washes over the paper grid.
const BONUS_BG: Record<string, string> = {
  'double-letter': 'bg-sky-100/70',
  'triple-letter': 'bg-emerald-100/70',
  'double-word': 'bg-rose-100/70',
  'triple-word': 'bg-orange-100/70',
  center: 'bg-amber-100/80',
};

// [swatch tint, label, sample glyph]. Only the blank shows a glyph, since it
// is the one entry that isn't a square color.
const LEGEND: [string, string, string?][] = [
  ['bg-sky-100/70', 'Double letter'],
  ['bg-emerald-100/70', 'Triple letter'],
  ['bg-rose-100/70', 'Double word'],
  ['bg-orange-100/70', 'Triple word'],
  ['bg-amber-100/80', 'Center ★'],
  ['bg-[#fffdf6]', 'Blank (wildcard)', 'a'],
];

const ScrabbleBoard: React.FC<ScrabbleBoardProps> = ({
  board,
  onCellClick,
  isCurrentPlayerTurn = true,
  pending = [],
}) => {
  const getBonusDisplay = (cell: BoardCell) => {
    switch (cell.type) {
      case 'double-letter':
        return <span className="text-sky-700/80 font-bold text-xs">DL</span>;
      case 'triple-letter':
        return <span className="text-emerald-700/80 font-bold text-xs">TL</span>;
      case 'double-word':
        return <span className="text-rose-700/80 font-bold text-xs">DW</span>;
      case 'triple-word':
        return <span className="text-orange-700/80 font-bold text-xs">TW</span>;
      case 'center':
        return <span className="text-amber-700/80 font-bold text-xs">★</span>;
      default:
        return '';
    }
  };

  const pendingAt = (row: number, col: number) =>
    pending.find((p) => p.row === row && p.col === col);

  return (
    <div className="flex flex-col items-center justify-center">
      {/* the grid: thin pencil lines (gap over bg-border) on paper */}
      <div
        className="grid gap-px bg-border/60 p-px rounded-md shadow-inner overflow-hidden"
        style={{
          gridTemplateColumns: 'repeat(15, minmax(0, 1fr))',
          maxWidth: '100%',
          aspectRatio: '1/1',
        }}
      >
        {board.map((row) =>
          row.map((cell) => {
            const pendingPlacement = pendingAt(cell.row, cell.col);
            const displayTile = cell.tile ?? pendingPlacement?.tile ?? null;
            const bg = BONUS_BG[cell.type] ?? 'bg-background';

            return (
              <button
                key={`${cell.row}-${cell.col}`}
                onClick={() => onCellClick?.(cell.row, cell.col)}
                disabled={!isCurrentPlayerTurn || !onCellClick}
                className={`
                  relative w-full h-full min-w-[18px] min-h-[18px]
                  ${bg}
                  flex items-center justify-center
                  transition-all duration-150
                  disabled:cursor-not-allowed
                  ${onCellClick ? 'cursor-pointer hover:brightness-95' : 'cursor-default'}
                `}
                style={{ aspectRatio: '1/1' }}
              >
                {displayTile ? (
                  <div
                    className={`w-[92%] h-[92%] flex items-center justify-center rounded-[3px] border shadow-sm
                      ${pendingPlacement
                        ? 'bg-accent border-accent-foreground/50 ring-1 ring-accent-foreground/40'
                        : 'bg-[#fffdf6] border-foreground/30'}`}
                  >
                    <span
                      className={`font-bold text-foreground select-none leading-none
                        ${displayTile.blank
                          ? 'underline decoration-dotted decoration-amber-600/80 underline-offset-2'
                          : ''}`}
                      style={{ fontSize: 'clamp(0.5rem, 2.4vw, 1rem)' }}
                    >
                      {displayTile.blank ? displayTile.char || '?' : displayTile.char}
                    </span>
                    {/* wildcard marker: a blank stands in for this sound */}
                    {displayTile.blank && (
                      <span
                        className="absolute top-0 right-0.5 w-1 h-1 rounded-full bg-amber-600/80"
                        aria-hidden
                      />
                    )}
                    <span
                      className="absolute bottom-0 right-0.5 font-note text-muted-foreground leading-none"
                      style={{ fontSize: 'clamp(0.3rem, 1.4vw, 0.55rem)' }}
                    >
                      {displayTile.points}
                    </span>
                  </div>
                ) : (
                  getBonusDisplay(cell)
                )}
              </button>
            );
          })
        )}
      </div>

      {/* Legend */}
      <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 justify-center font-note text-xs text-muted-foreground">
        {LEGEND.map(([bg, label, glyph]) => (
          <div key={label} className="flex items-center gap-1">
            <div
              className={`w-3.5 h-3.5 ${bg} rounded-sm border border-border/60 flex items-center justify-center text-[9px] font-bold text-foreground`}
            >
              {glyph && (
                <span className="underline decoration-dotted decoration-amber-600/80">{glyph}</span>
              )}
            </div>
            <span>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ScrabbleBoard;
