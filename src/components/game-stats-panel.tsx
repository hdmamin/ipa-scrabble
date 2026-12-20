'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { BookOpen } from 'lucide-react';
import { GameHighlights } from '@/lib/engine';

interface GameStats {
  totalFricatives: number;
  totalPlosives: number;
  totalNasals: number;
  totalVowels: number;
  totalAffricates: number;
  mostUsedPhoneme: { phoneme: string; count: number } | null;
  uniquePhonemes: number;
}

interface GameStatsPanelProps {
  playerStats: { playerName: string; stats: GameStats }[];
  highlights: GameHighlights;
}

const StatCard: React.FC<{
  title: string;
  value: number | string;
  icon: React.ReactNode;
  description?: string;
}> = ({ title, value, icon, description }) => (
  <div className="flex items-center gap-3 p-3 bg-muted/50 border border-border/60 rounded-lg">
    <div className="text-2xl">{icon}</div>
    <div className="flex-1">
      <div className="text-xs text-muted-foreground uppercase font-medium">{title}</div>
      <div className="text-xl font-bold text-foreground">{value}</div>
      {description && (
        <div className="text-xs text-muted-foreground">{description}</div>
      )}
    </div>
  </div>
);

const HighlightRow: React.FC<{ icon: string; label: string; children: React.ReactNode }> = ({
  icon,
  label,
  children,
}) => (
  <div className="flex items-center gap-2 p-2 bg-muted/40 rounded-lg border border-dashed border-border">
    <span className="text-xl leading-none">{icon}</span>
    <span className="text-sm">
      <strong>{label}</strong> {children}
    </span>
  </div>
);

const GameStatsPanel: React.FC<GameStatsPanelProps> = ({ playerStats, highlights }) => {
  const hasHighlights =
    highlights.biggestPlay || highlights.longestWord || highlights.rarestSound;

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 font-hand text-2xl font-bold">
          <BookOpen className="w-5 h-5" />
          Linguistics Game Stats
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Game Highlights — events/superlatives, distinct from the per-player
            phoneme counts below (no overlap) */}
        {hasHighlights && (
          <div>
            <h3 className="text-sm font-semibold text-muted-foreground uppercase mb-3">
              Game Highlights
            </h3>
            <div className="space-y-2">
              {highlights.biggestPlay && (
                <HighlightRow icon="🏆" label="Biggest play:">
                  {highlights.biggestPlay.playerName} (+{highlights.biggestPlay.score})
                </HighlightRow>
              )}
              {highlights.longestWord && (
                <HighlightRow icon="📏" label="Longest word:">
                  {highlights.longestWord.playerName} —{' '}
                  <span className="font-semibold">{highlights.longestWord.word}</span>
                </HighlightRow>
              )}
              {highlights.rarestSound && (
                <HighlightRow icon="✨" label="Rarest sound:">
                  {highlights.rarestSound.playerName} played{' '}
                  <span className="font-semibold">/{highlights.rarestSound.phoneme}/</span>
                </HighlightRow>
              )}
            </div>
          </div>
        )}

        {/* Individual Player Stats */}
        <div>
          <h3 className="text-sm font-semibold text-muted-foreground uppercase mb-3">
            Detailed Player Statistics
          </h3>
          <ScrollArea className="h-96 w-full">
            <div className="space-y-4">
              {playerStats.map((player, index) => (
                <div key={index} className="p-4 bg-muted/50 border border-border/60 rounded-lg">
                  <h4 className="font-bold text-lg mb-3">{player.playerName}</h4>

                  <div className="grid grid-cols-2 gap-2">
                    <StatCard
                      title="Fricatives"
                      value={player.stats.totalFricatives}
                      icon="🌬️"
                      description="s, z, f, v, θ, ð, etc."
                    />

                    <StatCard
                      title="Plosives"
                      value={player.stats.totalPlosives}
                      icon="💥"
                      description="p, b, t, d, k, g"
                    />

                    <StatCard
                      title="Nasals"
                      value={player.stats.totalNasals}
                      icon="👃"
                      description="m, n, ŋ"
                    />

                    <StatCard
                      title="Vowels"
                      value={player.stats.totalVowels}
                      icon="🗣️"
                      description="All vowel sounds"
                    />

                    <StatCard
                      title="Affricates"
                      value={player.stats.totalAffricates}
                      icon="🔀"
                      description="t͡s, d͡z, t͡ʃ, d͡ʒ"
                    />

                    <StatCard
                      title="Unique Phonemes"
                      value={player.stats.uniquePhonemes}
                      icon="🔠"
                    />
                  </div>

                  {/* Most Used Phoneme */}
                  {player.stats.mostUsedPhoneme && (
                    <div className="mt-3 p-3 bg-card rounded-lg border border-border">
                      <div className="text-xs text-muted-foreground uppercase font-medium mb-1">
                        Most Used Phoneme
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-3xl font-bold text-foreground">
                          {player.stats.mostUsedPhoneme.phoneme}
                        </span>
                        <Badge variant="secondary">
                          Used {player.stats.mostUsedPhoneme.count}x
                        </Badge>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>
      </CardContent>
    </Card>
  );
};

export default GameStatsPanel;
