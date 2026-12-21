'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';

interface ScoreTrajectoryProps {
  players: { name: string; score: number }[];
  moveHistory: { playerIndex: number; score: number; words: string[] }[];
}

// Two distinct, theme-friendly line colors (warm orange vs. the wug blue).
const COLORS = ['#ea580c', '#2e6da4'];

const W = 640;
const H = 300;
const PAD = { left: 46, right: 18, top: 18, bottom: 30 };
const CHART_W = W - PAD.left - PAD.right;
const CHART_H = H - PAD.top - PAD.bottom;

const ScoreTrajectory: React.FC<ScoreTrajectoryProps> = ({ players, moveHistory }) => {
  // Replay: bumping this remounts the revealing motion.div (via key), which
  // restarts both the clip-path sweep and every word-flash animation inside it.
  const [replayCount, setReplayCount] = useState(0);
  // Hover-to-reveal: which point's words are shown (only after the sweep ends).
  const [hoveredPoint, setHoveredPoint] = useState<number | null>(null);
  const [revealDone, setRevealDone] = useState(false);

  // The reveal "completes" after `total` seconds (same pacing formula as the
  // chart's animation); reset whenever we replay.
  useEffect(() => {
    setRevealDone(false);
    const total = Math.min(moveHistory.length * 0.45, 12);
    const t = setTimeout(() => setRevealDone(true), total * 1000);
    return () => clearTimeout(t);
  }, [replayCount, moveHistory.length]);

  const data = useMemo(() => {
    const n = moveHistory.length;
    if (n === 0) return null;

    // Cumulative score per move, reconciled so each line ends at the player's
    // true final score (the end-game leftover-tile award isn't in any move's
    // score, so we nudge each player's last point up to match).
    const cum = players.map(() => 0);
    const points: { move: number; player: number; cum: number; words: string[] }[] = [];
    moveHistory.forEach((move, i) => {
      const p = move.playerIndex;
      if (p < 0 || p >= cum.length) return;
      cum[p] += move.score;
      points.push({ move: i, player: p, cum: cum[p], words: move.words });
    });
    // reconcile finals
    for (let p = 0; p < players.length; p++) {
      const last = [...points].reverse().find((pt) => pt.player === p);
      if (last && players[p].score > last.cum) last.cum = players[p].score;
    }

    const maxScore = Math.max(10, ...players.map((pl) => pl.score));
    const x = (move: number) => PAD.left + (n <= 1 ? CHART_W / 2 : (move / (n - 1)) * CHART_W);
    const y = (score: number) => PAD.top + CHART_H - (score / maxScore) * CHART_H;

    // One polyline per player, through that player's own points.
    const lines = players.map((_, p) => {
      const pts = points.filter((pt) => pt.player === p);
      return pts.map((pt, i) => `${i === 0 ? 'M' : 'L'}${x(pt.move).toFixed(1)},${y(pt.cum).toFixed(1)}`).join(' ');
    });

    // Y-axis ticks (a few round numbers)
    const tickStep = Math.max(10, Math.ceil(maxScore / 4 / 10) * 10);
    const ticks: number[] = [];
    for (let v = 0; v <= maxScore; v += tickStep) ticks.push(v);

    // Animation pacing: ~0.45s per move, capped so long games don't drag.
    const total = Math.min(n * 0.45, 12);
    const perMove = total / n;

    return { n, points, lines, x, y, maxScore, ticks, total, perMove };
  }, [players, moveHistory]);

  if (!data) return null;
  const { points, lines, x, y, ticks, perMove } = data;

  const handleReplay = () => {
    setHoveredPoint(null);
    setReplayCount((c) => c + 1);
  };

  return (
    <div className="w-full">
      {/* Legend */}
      <div className="flex flex-wrap gap-4 justify-center mb-2 font-note text-sm">
        {players.map((p, i) => (
          <span key={i} className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full" style={{ background: COLORS[i % COLORS.length] }} />
            {p.name}
          </span>
        ))}
      </div>

      {/* The chart reveals left-to-right (clip-path), words flash as it passes */}
      <motion.div
        key={replayCount}
        data-testid="trajectory-reveal"
        initial={{ clipPath: 'inset(0 100% 0 0)' }}
        animate={{ clipPath: 'inset(0 0% 0 0)' }}
        transition={{ duration: data.total, ease: 'linear' }}
      >
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Score trajectory">
          {/* gridlines + Y labels */}
          {ticks.map((v) => (
            <g key={v}>
              <line x1={PAD.left} y1={y(v)} x2={W - PAD.right} y2={y(v)} stroke="currentColor" className="text-border" strokeWidth="1" strokeDasharray="3 4" />
              <text x={PAD.left - 8} y={y(v) + 4} textAnchor="end" className="fill-muted-foreground" fontSize="11">
                {v}
              </text>
            </g>
          ))}
          {/* baseline */}
          <line x1={PAD.left} y1={y(0)} x2={W - PAD.right} y2={y(0)} stroke="currentColor" className="text-foreground/40" strokeWidth="1.5" />

          {/* the two score lines */}
          {lines.map((d, i) => (
            d ? <path key={i} d={d} fill="none" stroke={COLORS[i % COLORS.length]} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" /> : null
          ))}

          {/* points — once the reveal is done, hovering one reveals its words.
              The invisible r=8 circle is a forgiving hit area around the dot. */}
          {points.map((pt, i) => (
            <g key={i}>
              <circle
                cx={x(pt.move)}
                cy={y(pt.cum)}
                r={hoveredPoint === i ? 4.5 : 3}
                fill={COLORS[pt.player % COLORS.length]}
                stroke="#fffdf6"
                strokeWidth="1"
              />
              {revealDone && (
                <circle
                  cx={x(pt.move)}
                  cy={y(pt.cum)}
                  r="8"
                  fill="transparent"
                  style={{ cursor: 'pointer' }}
                  onMouseEnter={() => setHoveredPoint(i)}
                  onMouseLeave={() => setHoveredPoint((h) => (h === i ? null : h))}
                />
              )}
            </g>
          ))}

          {/* word annotations — one word per line (newline-style, via tspan),
              flash near their point, then fade (no permanent clutter) */}
          {points.map((pt, i) => {
            const above = pt.player % 2 === 0;
            const lineH = 12;
            const n = pt.words.length;
            // Stack 'above' points upward (bottom line just above the dot) and
            // 'below' points downward, so a multi-word move doesn't collide.
            const topY = above ? y(pt.cum) - 10 - (n - 1) * lineH : y(pt.cum) + 18;
            return (
              <motion.text
                key={`w-${i}`}
                pointerEvents="none"
                textAnchor="middle"
                className="fill-foreground font-semibold"
                fontSize="11"
                initial={{ opacity: 0 }}
                animate={{ opacity: [0, 1, 1, 0] }}
                transition={{ duration: perMove * 2.5, delay: pt.move * perMove, times: [0, 0.2, 0.6, 1], ease: 'easeOut' }}
              >
                {pt.words.map((w, j) => (
                  <tspan key={j} x={x(pt.move)} y={topY + j * lineH}>
                    {w}
                  </tspan>
                ))}
              </motion.text>
            );
          })}

          {/* hovered point's words — same one-word-per-line tspan layout, shown
              solid (no flash) while the point is hovered */}
          {revealDone && hoveredPoint !== null && points[hoveredPoint] && (() => {
            const pt = points[hoveredPoint];
            const above = pt.player % 2 === 0;
            const lineH = 12;
            const nWords = pt.words.length;
            const topY = above ? y(pt.cum) - 10 - (nWords - 1) * lineH : y(pt.cum) + 18;
            return (
              <text textAnchor="middle" className="fill-foreground font-semibold" fontSize="11" pointerEvents="none">
                {pt.words.map((w, j) => (
                  <tspan key={j} x={x(pt.move)} y={topY + j * lineH}>
                    {w}
                  </tspan>
                ))}
              </text>
            );
          })()}
        </svg>
      </motion.div>

      {/* Replay — fades in once the reveal has finished (the slot stays
          reserved so nothing below jumps); re-runs the sweep + word flashes. */}
      <div className="flex justify-end mt-1">
        <button
          type="button"
          onClick={handleReplay}
          disabled={!revealDone}
          className={`font-note text-xs text-muted-foreground bg-card border border-border rounded-md px-2.5 py-1 hover:text-foreground hover:bg-accent transition-colors ${revealDone ? '' : 'opacity-0 pointer-events-none'}`}
        >
          ↺ replay
        </button>
      </div>
    </div>
  );
};

export default ScoreTrajectory;
