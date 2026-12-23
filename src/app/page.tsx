'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import ScrabbleBoard from '@/components/scrabble-board';
import TileRack from '@/components/tile-rack';
import GameInfo from '@/components/game-info';
import GameStatsPanel from '@/components/game-stats-panel';
import EasterEggDisplay from '@/components/easter-egg-display';
import HowToPlay from '@/components/how-to-play';
import BlankSoundPicker from '@/components/blank-sound-picker';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import Modal from '@/components/ui/modal';
import Logo from '@/components/logo';
import ScoreTrajectory from '@/components/score-trajectory';
import { createMockGame } from '@/lib/mock-game';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  Loader2,
  Play,
  Copy,
  CheckCircle2,
  AlertCircle,
  Share2,
  Undo2,
  XCircle,
  HelpCircle,
  UserPlus,
  X,
  LogOut,
} from 'lucide-react';
import { GameState, IPATile, createEmptyGame } from '@/lib/game-types';
import { LINGUIST_NAMES, LINGUISTICS_FACTS } from '@/lib/ipa-tiles';
import {
  createRoomState,
  addGuest,
  playMove,
  passTurn,
  exchangeTiles,
  challengeMove,
  resign,
  toWire,
  fromWire,
  playerStatsFromHistory,
  gameHighlightsFromHistory,
  RoomState,
  MoveOutcome,
  EasterEggTrigger,
  Placement,
  ChallengeVerdict,
} from '@/lib/engine';
import { connectToRoom, PeerConnection, GameCommand, AnyMessage } from '@/lib/net';
import {
  loadDictionary,
  getDictionaryStatus,
  onDictionaryStatusChange,
  DictionaryStatus,
} from '@/lib/word-validation';
import { toast } from 'sonner';
import { AnimatePresence } from 'framer-motion';
import { Toaster } from '@/components/ui/sonner';

type GamePhase = 'lobby' | 'playing' | 'game-over';

// Session marker for guest auto-rejoin after a refresh
const SESSION_KEY = 'ipa-scrabble-session';

function generateInviteCode(): string {
  const name1 = LINGUIST_NAMES[Math.floor(Math.random() * LINGUIST_NAMES.length)];
  const name2 = LINGUIST_NAMES[Math.floor(Math.random() * LINGUIST_NAMES.length)];
  return `${name1}-${name2}-${Math.random().toString(36).slice(2, 6)}`;
}

function generatePlayerId(): string {
  return Math.random().toString(36).slice(2, 11);
}

// ------------------------------------------------------------------ lobby

interface LobbyScreenProps {
  onHostGame: (playerName: string) => void;
  onJoinGame: (inviteCode: string, playerName: string) => void;
  dictStatus: DictionaryStatus;
  onShowHelp: () => void;
}

const LobbyScreen: React.FC<LobbyScreenProps> = ({ onHostGame, onJoinGame, dictStatus, onShowHelp }) => {
  const [playerName, setPlayerName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [randomFact, setRandomFact] = useState('');
  const [modal, setModal] = useState<'host' | 'join' | null>(null);

  // Pick a random linguistics fact client-side only (avoids hydration mismatch)
  useEffect(() => {
    setRandomFact(LINGUISTICS_FACTS[Math.floor(Math.random() * LINGUISTICS_FACTS.length)]);
  }, []);

  // Pre-fill invite code from a shared link (?code=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    if (code) setInviteCode(code);
  }, []);

  const startHost = () => {
    if (!playerName.trim()) {
      toast.error('Please enter your name');
      return;
    }
    setModal(null);
    onHostGame(playerName.trim());
  };

  const startJoin = () => {
    if (!playerName.trim()) {
      toast.error('Please enter your name');
      return;
    }
    if (!inviteCode.trim()) {
      toast.error('Please enter an invite code');
      return;
    }
    setModal(null);
    onJoinGame(inviteCode.trim(), playerName.trim());
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <Toaster />
      <div className="relative w-full max-w-md">
        {/* a strip of tape holding the page down */}
        <div className="tape absolute -top-3 left-1/2 -translate-x-1/2 w-24 h-7 rounded-[2px] z-10" />
        <Card className="w-full shadow-xl border-2 border-foreground/10 rounded-lg">
          <CardHeader className="text-center pb-2">
            <div className="flex justify-center mb-1">
              <Logo className="h-20 w-auto animate-bounce-soft motion-reduce:animate-none" />
            </div>
            <CardTitle className="font-hand text-5xl font-bold text-foreground leading-none">
              IPA Scrabble
            </CardTitle>
            <p className="font-note text-base text-muted-foreground mt-2">
              every tile a sound
            </p>
            {dictStatus === 'error' && (
              <Badge variant="destructive" className="mx-auto w-fit mt-2">
                Dictionary failed to load
              </Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <Button onClick={() => setModal('host')} size="lg" className="font-note text-lg">
                <Play className="w-4 h-4 mr-2" />
                Host a Game
              </Button>
              <Button
                onClick={() => setModal('join')}
                variant="outline"
                size="lg"
                className="font-note text-lg"
              >
                <UserPlus className="w-4 h-4 mr-2" />
                Join a Game
              </Button>
            </div>

            {/* Fun fact, pinned up like a sticky note */}
            <div className="sticky-note sticky-yellow font-note text-sm">
              <strong>Field note:</strong> {randomFact}
            </div>

            <button
              onClick={onShowHelp}
              className="w-full font-note text-sm text-primary hover:underline flex items-center justify-center gap-1"
            >
              <HelpCircle className="w-4 h-4" />
              New here? How to play
            </button>
          </CardContent>
        </Card>
      </div>

      {/* Host: just a name, then we generate the invite code */}
      <Modal open={modal === 'host'} onClose={() => setModal(null)} title="Host a Game">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="hostName" className="font-note text-base">Your name</Label>
            <Input
              id="hostName"
              placeholder="e.g., Professor Oak"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={20}
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && startHost()}
            />
          </div>
          <Button onClick={startHost} className="w-full font-note text-lg" size="lg">
            <Play className="w-4 h-4 mr-2" />
            Start Game
          </Button>
          <p className="font-note text-xs text-muted-foreground text-center">
            You&apos;ll get an invite code to share with a friend.
          </p>
        </div>
      </Modal>

      {/* Join: name + the code your friend shared */}
      <Modal open={modal === 'join'} onClose={() => setModal(null)} title="Join a Game">
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="joinName" className="font-note text-base">Your name</Label>
            <Input
              id="joinName"
              placeholder="e.g., Professor Oak"
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={20}
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="joinCode" className="font-note text-base">Invite code</Label>
            <Input
              id="joinCode"
              placeholder="e.g., chomsky-saussure-a3b7"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && startJoin()}
            />
          </div>
          <Button onClick={startJoin} className="w-full font-note text-lg" size="lg">
            <UserPlus className="w-4 h-4 mr-2" />
            Join Game
          </Button>
        </div>
      </Modal>
    </div>
  );
};

// ------------------------------------------------------------------ game

export default function IPA_ScrabbleGame() {
  const [gamePhase, setGamePhase] = useState<GamePhase>('lobby');
  const [gameState, setGameState] = useState<GameState>(createEmptyGame());
  const [selectedTile, setSelectedTile] = useState<IPATile | null>(null);
  const [pending, setPending] = useState<Placement[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [peerConnected, setPeerConnected] = useState(false);
  const [opponentLeft, setOpponentLeft] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [easterEgg, setEasterEgg] = useState<EasterEggTrigger | null>(null);
  const [dictStatus, setDictStatus] = useState<DictionaryStatus>('idle');
  const [peersOnline, setPeersOnline] = useState(0);
  const [fbConnected, setFbConnected] = useState(false);
  const [connStats, setConnStats] = useState({ sent: 0, received: 0, dropped: 0, decryptFailures: 0 });
  const [showConnInfo, setShowConnInfo] = useState(false);
  const [peerFound, setPeerFound] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  // A blank was just placed and is waiting on its sound: the picker asks for
  // it, and only a chosen sound turns into a pending placement.
  const [blankPrompt, setBlankPrompt] = useState<{ row: number; col: number; tileId: string } | null>(null);
  const [codeCopied, setCodeCopied] = useState(false);

  // Native share sheet exists on mobile; desktop browsers get copy-only
  useEffect(() => {
    setCanShare(typeof navigator !== 'undefined' && !!navigator.share);
  }, []);

  // Refs that must not trigger re-renders
  const myIdRef = useRef<string>(generatePlayerId());
  const roomRef = useRef<RoomState | null>(null); // host only
  const connRef = useRef<PeerConnection | null>(null);
  const phaseRef = useRef<GamePhase>('lobby');
  phaseRef.current = gamePhase;
  const backToLobbyRef = useRef<() => void>(() => {});
  const autoJoinedRef = useRef(false);
  const opponentLeftRef = useRef(false);
  opponentLeftRef.current = opponentLeft;
  const peerConnectedRef = useRef(false);
  peerConnectedRef.current = peerConnected;

  const myNetId = myIdRef.current;
  // handleMessage is a stable callback; it reads the dict status through this
  // ref so the challenge gate always sees the current value.
  const dictStatusRef = useRef<DictionaryStatus>('idle');
  dictStatusRef.current = dictStatus;
  const currentUser = gameState.players.find((p) => p.id === myNetId);
  const isMyTurn =
    gameState.gameStarted &&
    !gameState.gameOver &&
    gameState.players[gameState.currentPlayerIndex]?.id === myNetId;
  // The challenge window is: it's YOUR turn, and the OPPONENT played last.
  // (Previously inverted — it showed while the opponent was to move, i.e.
  // right after YOUR move, where challenging is illegal anyway.)
  const lastMoveRecord = gameState.moveHistory[gameState.moveHistory.length - 1];
  const lastMoverIsOpponent =
    !!lastMoveRecord &&
    gameState.players[lastMoveRecord.playerIndex]?.id !== myNetId;

  // Load the dictionary in the background
  useEffect(() => {
    setDictStatus(getDictionaryStatus());
    const unsubscribe = onDictionaryStatusChange(setDictStatus);
    loadDictionary().catch(() => {
      /* status badge covers it */
    });
    return unsubscribe;
  }, []);

  // Auto-rejoin a game after a guest refresh
  useEffect(() => {
    if (autoJoinedRef.current) return;
    // Dev preview mode (?dev=gameover) takes priority over auto-rejoin, so
    // a stale session can't hijack the mock game-over screen.
    if (
      process.env.NODE_ENV === 'development' &&
      new URLSearchParams(window.location.search).get('dev') === 'gameover'
    ) {
      autoJoinedRef.current = true;
      return;
    }
    autoJoinedRef.current = true;
    try {
      const saved = sessionStorage.getItem(SESSION_KEY);
      if (saved) {
        const { code, name } = JSON.parse(saved) as { code: string; name: string };
        if (code && name) handleJoinGameRef.current(code, name);
      }
    } catch {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }, []);

  // Tear down the connection on unmount
  useEffect(() => {
    return () => {
      connRef.current?.leave();
    };
  }, []);

  // Poll connection + message stats while in a game (diagnostics — visible on
  // the waiting screens and as a tiny header counter during play)
  useEffect(() => {
    if (gamePhase !== 'playing') return;
    const tick = () => {
      const stats = connRef.current?.getStats();
      if (stats) {
        setPeersOnline(stats.peersOnline);
        setFbConnected(stats.connected);
        setConnStats({ sent: stats.sent, received: stats.received, dropped: stats.dropped, decryptFailures: stats.decryptFailures });
      }
    };
    const timer = setInterval(tick, peerConnected ? 5000 : 3000);
    tick();
    return () => clearInterval(timer);
  }, [gamePhase, peerConnected]);

  // ------------------------------------------------------------- helpers

  const broadcastState = useCallback(() => {
    const room = roomRef.current;
    if (!room || !connRef.current) return;
    connRef.current.send({ t: 'state', state: toWire(room) });
  }, []);

  const applyOutcome = useCallback((outcome: MoveOutcome) => {
    if (!outcome.ok) {
      toast.error(outcome.error ?? 'Invalid move');
      return;
    }
    if (outcome.words && outcome.words.length > 0) {
      // Deliberately no English meanings here: showing them would leak
      // whether the word validated. Meanings appear in challenge verdicts.
      const summary = outcome.words.map((w) => `"${w.word}"`).join(' + ');
      toast.success(`${summary} — +${outcome.score} points`);
    }
    if (outcome.bingo) {
      toast.success('🎉 Phoneme flush! Played your whole rack: +50');
    }
    if (outcome.easterEgg) {
      setEasterEgg(outcome.easterEgg);
    }
  }, []);

  const showChallengeVerdict = useCallback((verdict: ChallengeVerdict) => {
    const list = verdict.words
      .map((w) => (w.englishWords.length ? `"${w.word}" (${w.englishWords[0]})` : `"${w.word}"`))
      .join(', ');
    if (verdict.valid) {
      // Neutral wording: this toast is seen by the challenger AND (when the
      // host challenges) by the opponent, so it can't assume "you".
      toast.warning(
        `Challenge failed — the move stands: ${list}. The challenger loses their turn.`,
        { duration: 8000 }
      );
    } else if (verdict.retracted) {
      // Name the EXACT strings that had no dictionary match, so a false
      // retraction is diagnosable at a glance instead of "invalid word".
      const failed = verdict.failed?.length
        ? ` — no dictionary match for: ${verdict.failed.map((f) => JSON.stringify(f)).join(', ')}`
        : '';
      toast.error(
        `Challenge successful! Move retracted: ${list || 'invalid word'}${failed}`,
        { duration: 12000 }
      );
      console.error('[challenge] retracted move:', {
        words: verdict.words,
        failed: verdict.failed,
      });
    }
  }, []);

  const handleOpponentLeft = useCallback(() => {
    setPeerConnected(false);
    setOpponentLeft(true);
    toast.warning('Your opponent disconnected');
  }, []);

  const handleMessage = useCallback(
    async (msg: AnyMessage) => {
      if (msg.t === 'bye') {
        handleOpponentLeft();
        return;
      }

      // Any traffic (especially heartbeats) means the opponent is alive —
      // clears a stale "opponent left" state from a throttled-tab timeout
      if (msg.t === 'ping') {
        setPeerConnected(true);
        setOpponentLeft(false);
        return;
      }

      if (isHost) {
        const room = roomRef.current;
        if (!room) return;

        if (msg.t === 'hello') {
          if (room.players.length >= 2) {
            // Possible reconnection after a refresh: the guest's pid changed,
            // so match by name and re-seat them.
            const guest = room.players[1];
            if (guest && guest.name === msg.name) {
              // Same pid = the same session re-announcing (its retry loop can
              // overlap the welcome). Reseat + re-welcome silently; only a
              // genuinely new session (refresh → new pid) counts as a
              // reconnection worth a toast.
              const isSameSession = guest.id === msg.pid;
              if (!isSameSession) {
                guest.id = msg.pid;
                setOpponentLeft(false);
                setPeerFound(true);
              }
              setPeerConnected(true);
              setGameState(fromWire(toWire(room)));
              connRef.current?.send({ t: 'welcome', state: toWire(room) });
              if (!isSameSession) {
                toast.success(`${msg.name} reconnected`);
              }
              return;
            }
            // Old opponent is genuinely gone: a new player can take the seat
            // with a fresh game in the same room.
            if (opponentLeftRef.current) {
              const fresh = createRoomState(myIdRef.current, room.players[0].name);
              roomRef.current = fresh;
              if (addGuest(fresh, msg.pid, msg.name)) {
                setPeerConnected(true);
                setOpponentLeft(false);
                setPeerFound(true);
                setPending([]);
                setSelectedTile(null);
                setGameState(fromWire(toWire(fresh)));
                connRef.current?.send({ t: 'welcome', state: toWire(fresh) });
                toast.success(`${msg.name} joined — new game!`);
              }
            }
            return;
          }
          if (addGuest(room, msg.pid, msg.name)) {
            setPeerConnected(true);
            setPeerFound(true);
            setGameState(fromWire(toWire(room)));
            connRef.current?.send({ t: 'welcome', state: toWire(room) });
            toast.success(`${msg.name} joined — game on!`);
          }
          return;
        }

        if (msg.t === 'cmd') {
          const cmd: GameCommand = msg.cmd;
          let outcome: MoveOutcome | undefined;
          if (cmd.kind === 'move') {
            outcome = await playMove(room, msg.pid, cmd.placements);
          } else if (cmd.kind === 'pass') {
            outcome = passTurn(room, msg.pid);
          } else if (cmd.kind === 'exchange') {
            outcome = exchangeTiles(room, msg.pid, cmd.tileIds);
          } else if (cmd.kind === 'challenge') {
            // The HOST does the dictionary validation — gate on the HOST's
            // dictionary too. (Previously only the guest's was checked; a
            // challenge arriving while the host's dict was still loading
            // validated as "no matches" and wrongly retracted a good move.)
            if (dictStatusRef.current !== 'ready') {
              connRef.current?.send({
                t: 'reject',
                reason: 'The dictionary is still loading on the host — wait a few seconds and challenge again.',
              });
              return;
            }
            let verdict;
            try {
              verdict = await challengeMove(room, msg.pid);
            } catch (err) {
              // The dictionary fetch failed on the HOST — challengeMove
              // would otherwise see "no matches" and wrongly retract the
              // move. Reject the challenge instead so the board is untouched.
              console.error('[challenge] dictionary unavailable on host', err);
              connRef.current?.send({
                t: 'reject',
                reason: "Can't verify words right now (the dictionary failed to load on the host's machine) — the challenge was not counted. Try again in a moment.",
              });
              return;
            }
            if (verdict.error) {
              connRef.current?.send({ t: 'reject', reason: verdict.error });
              return;
            }
            // A challenge can retract the move and change whose turn it is,
            // so refresh the HOST's own view too — previously only the
            // broadcast went out and the host's board kept the retracted word
            // while the guest's cleared (desync).
            setGameState(fromWire(toWire(room)));
            connRef.current?.send({ t: 'verdict', verdict });
            broadcastState();
            return;
          } else {
            outcome = resign(room, msg.pid);
          }

          if (!outcome.ok) {
            connRef.current?.send({ t: 'reject', reason: outcome.error ?? 'Invalid move' });
            return;
          }
          if (outcome.easterEgg) {
            connRef.current?.send({ t: 'egg', egg: outcome.easterEgg });
            setEasterEgg(outcome.easterEgg); // host sees the celebration too
          }
          // Refresh the HOST's own view: the guest's command just mutated the
          // room (move/pass/exchange/resign), and without this the host's
          // rendered state stays stale — the host thinks it's still the
          // guest's turn and neither player can move (the deadlock).
          setGameState(fromWire(toWire(room)));
          broadcastState();
          // The guest's move may have ended the game (winning move, resign, or
          // double pass) — the guest transitions via the broadcast state, but
          // the host has to do it here or it stays stuck on the board.
          if (room.over) setGamePhase('game-over');
          return;
        }
        return;
      }

      // Guest side
      if (msg.t === 'welcome' || msg.t === 'state') {
        setPeerConnected(true);
        setPeerFound(true);
        setOpponentLeft(false);
        // The host's reply resolves whatever command we sent (move, pass,
        // exchange, challenge) — clear the in-flight flag or the Play Move
        // button stays disabled for the rest of the game.
        setSubmitting(false);
        setGameState(fromWire(msg.state));
        if (msg.state.over) {
          sessionStorage.removeItem(SESSION_KEY);
          setGamePhase('game-over');
        }
      } else if (msg.t === 'reject') {
        setSubmitting(false);
        toast.error(msg.reason);
      } else if (msg.t === 'verdict') {
        setSubmitting(false);
        showChallengeVerdict(msg.verdict);
      } else if (msg.t === 'egg') {
        setEasterEgg(msg.egg);
      }
    },
    [isHost, broadcastState, handleOpponentLeft]
  );

  const handleMessageRef = useRef(handleMessage);
  handleMessageRef.current = handleMessage;
  const handleJoinGameRef = useRef<(code: string, name: string) => void>(() => {});

  // ------------------------------------------------------------- lobby actions

  const handleHostGame = useCallback((playerName: string) => {
    const code = generateInviteCode();
    const room = createRoomState(myIdRef.current, playerName);
    roomRef.current = room;
    connRef.current = connectToRoom(
      code,
      (msg) => handleMessageRef.current(msg),
      handleOpponentLeft,
      (err) => toast.error(`Connection error: ${err.message}`, { duration: 12000 }),
      () => setPeerFound(true)
    );
    setIsHost(true);
    setInviteCode(code);
    setGameState(fromWire(toWire(room)));
    setGamePhase('playing');
  }, [handleOpponentLeft]);

  const handleJoinGame = useCallback((code: string, playerName: string) => {
    // Remember the session so a refresh can rejoin automatically
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code, name: playerName }));

    connRef.current = connectToRoom(
      code,
      (msg) => handleMessageRef.current(msg),
      handleOpponentLeft,
      (err) => toast.error(`Connection error: ${err.message}`, { duration: 12000 }),
      () => setPeerFound(true)
    );
    setIsHost(false);
    setInviteCode(code);
    setGamePhase('playing');

    // Announce ourselves until the host welcomes us (they may still be
    // setting up the room, or we may be rejoining after a refresh).
    let attempts = 0;
    const timer = setInterval(() => {
      attempts++;
      if (phaseRef.current !== 'playing' || peerConnectedRef.current) {
        clearInterval(timer);
        return;
      }
      if (attempts > 30) {
        clearInterval(timer);
        toast.error(
          "No response from that game after 60 seconds — Firebase may be unreachable on this network. Try a different network (e.g. a phone hotspot).",
          { duration: 15000 }
        );
        backToLobbyRef.current();
        return;
      }
      connRef.current?.send({ t: 'hello', pid: myIdRef.current, name: playerName });
    }, 2000);
    connRef.current.send({ t: 'hello', pid: myIdRef.current, name: playerName });
  }, [handleOpponentLeft]);
  handleJoinGameRef.current = handleJoinGame;

  // ------------------------------------------------------------- game actions

  const handleCellClick = useCallback(
    (row: number, col: number) => {
      if (!isMyTurn) return;

      // Clicking a pending tile lifts it back off the board
      const existing = pending.find((p) => p.row === row && p.col === col);
      if (existing) {
        setPending((prev) => prev.filter((p) => p !== existing));
        return;
      }

      if (!selectedTile) return;
      // The selected tile may already be placed elsewhere in this attempt
      // (rack tiles are physical objects — each plays at most once per move)
      if (pending.some((p) => p.tileId === selectedTile.id)) {
        toast.error('That tile is already on the board — click it to lift it back off');
        return;
      }
      if (gameState.board[row][col].tile) {
        toast.error('That cell is already occupied');
        return;
      }
      // A blank has no sound until the player picks one, so ask first and
      // only commit the placement once they have.
      if (selectedTile.blank) {
        setBlankPrompt({ row, col, tileId: selectedTile.id });
        setSelectedTile(null);
        return;
      }
      setPending((prev) => [...prev, { row, col, tileId: selectedTile.id }]);
      setSelectedTile(null);
    },
    [isMyTurn, pending, selectedTile, gameState.board]
  );

  const handleTileSelect = useCallback((tile: IPATile) => {
    setSelectedTile((prev) => (prev?.id === tile.id ? null : tile));
  }, []);

  const clearMove = useCallback(() => {
    setPending([]);
    setSelectedTile(null);
    setBlankPrompt(null);
  }, []);

  const sendCommand = useCallback(
    async (cmd: GameCommand) => {
      if (cmd.kind !== 'challenge') clearMove();
      if (isHost) {
        const room = roomRef.current;
        if (!room) return;

        if (cmd.kind === 'challenge') {
          const verdict = await challengeMove(room, myIdRef.current);
          if (verdict.error) {
            toast.error(verdict.error);
            return;
          }
          showChallengeVerdict(verdict);
          setGameState(fromWire(toWire(room)));
          // Tell the guest the verdict too — otherwise it only sees the
          // board change and never learns whether the challenge succeeded
          // (the guest-challenge path sends this; the host-challenge path
          // was missing it).
          connRef.current?.send({ t: 'verdict', verdict });
          broadcastState();
          return;
        }

        let outcome: MoveOutcome;
        if (cmd.kind === 'move') {
          outcome = await playMove(room, myIdRef.current, cmd.placements);
        } else if (cmd.kind === 'pass') {
          outcome = passTurn(room, myIdRef.current);
        } else if (cmd.kind === 'exchange') {
          outcome = exchangeTiles(room, myIdRef.current, cmd.tileIds);
        } else {
          outcome = resign(room, myIdRef.current);
        }
        if (!outcome.ok) {
          toast.error(outcome.error ?? 'Invalid move');
          return;
        }
        applyOutcome(outcome);
        if (outcome.easterEgg) {
          connRef.current?.send({ t: 'egg', egg: outcome.easterEgg }); // guest sees it too
        }
        setGameState(fromWire(toWire(room)));
        broadcastState();
        if (room.over) setGamePhase('game-over');
      } else {
        setSubmitting(true);
        connRef.current?.send({ t: 'cmd', pid: myIdRef.current, cmd });
      }
    },
    [isHost, applyOutcome, broadcastState, clearMove, showChallengeVerdict]
  );

  const handlePlayMove = useCallback(() => {
    if (pending.length === 0) return;
    sendCommand({ kind: 'move', placements: pending });
  }, [pending, sendCommand]);

  const handleExchange = useCallback(() => {
    if (pending.length === 0) {
      toast.info('Select tiles on the board first, then exchange them');
      return;
    }
    if (pending.length > 3) {
      toast.error('You can exchange at most 3 tiles');
      return;
    }
    sendCommand({ kind: 'exchange', tileIds: pending.map((p) => p.tileId) });
  }, [pending, sendCommand]);

  const handlePass = useCallback(() => {
    sendCommand({ kind: 'pass' });
    toast.info('Turn passed');
  }, [sendCommand]);

  const handleChallenge = useCallback(() => {
    // Challenges re-check words against the dictionary. If it's still
    // downloading (~8 MB), validation would fail for EVERY word and a valid
    // move would be wrongly retracted — so refuse until it's ready.
    if (dictStatus !== 'ready') {
      toast.error(
        dictStatus === 'error'
          ? 'Dictionary failed to load — challenges are disabled this session. Refresh to retry.'
          : 'Dictionary is still downloading — wait for it to finish before challenging.',
        { duration: 8000 }
      );
      return;
    }
    // A dictionary hiccup mid-validation would reject the promise and the
    // challenge would silently vanish — surface it instead.
    Promise.resolve(sendCommand({ kind: 'challenge' })).catch((err) => {
      console.error('[challenge] failed', err);
      toast.error("Challenge failed — the dictionary couldn't be checked. Try again.");
    });
  }, [sendCommand, dictStatus]);

  const handleResign = useCallback(() => {
    if (!window.confirm('Resign this game? Your opponent will win.')) return;
    sendCommand({ kind: 'resign' });
  }, [sendCommand]);

  const handleEasterEggComplete = useCallback(() => setEasterEgg(null), []);

  // Dev trigger: ?dev=wug / ?dev=chomsky previews an easter egg so the animation
  // can be checked without playing the word. Development-only. Fires once per
  // screen (lobby / playing) while the param is present.
  const eggPreviewPhaseRef = useRef<string | null>(null);
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    const dev = new URLSearchParams(window.location.search).get('dev');
    if (dev !== 'wug' && dev !== 'chomsky') return;
    if (gamePhase !== 'lobby' && gamePhase !== 'playing') return;
    if (eggPreviewPhaseRef.current === gamePhase) return;
    const previews: Record<string, EasterEggTrigger> = {
      wug: { type: 'wug-rain', words: ['wʌg'], englishWords: ['wug'] },
      chomsky: { type: 'chomsky-reaction', words: ['tʃˈɑmski'], englishWords: ['chomsky'] },
    };
    const trigger = previews[dev];
    if (!trigger) return;
    eggPreviewPhaseRef.current = gamePhase;
    setEasterEgg(trigger);
  }, [gamePhase]);

  // Dev-only preview: ?dev=gameover jumps straight to the game-over screen
  // with a realistic mock finished game, so the Score Race chart + stats can be
  // checked on localhost without playing a full game (or deploying). The
  // auto-rejoin effect skips itself in this mode so a stale session can't take
  // over the screen.
  useEffect(() => {
    if (process.env.NODE_ENV !== 'development') return;
    if (new URLSearchParams(window.location.search).get('dev') !== 'gameover') return;
    setGameState(createMockGame());
    setGamePhase('game-over');
  }, []);

  const backToLobby = useCallback(() => {
    connRef.current?.leave();
    connRef.current = null;
    roomRef.current = null;
    sessionStorage.removeItem(SESSION_KEY);
    setGamePhase('lobby');
    setGameState(createEmptyGame());
    setPending([]);
    setSelectedTile(null);
    setPeerConnected(false);
    setOpponentLeft(false);
    setPeerFound(false);
    setPeersOnline(0);
    setFbConnected(false);
    setIsHost(false);
    setInviteCode('');
  }, []);
  backToLobbyRef.current = backToLobby;

  // Shared "leave game" handler (logo click + the explicit Leave button).
  // Confirms first mid-game, since the host is the authority and leaving
  // forfeits the game for both players.
  const handleLeaveGame = useCallback(() => {
    if (
      gamePhase === 'playing' &&
      !gameState.gameOver &&
      !window.confirm('Leave this game and return to the lobby? The game will be lost for both players.')
    ) {
      return;
    }
    backToLobby();
  }, [gamePhase, gameState.gameOver, backToLobby]);

  // ------------------------------------------------------------- invite sharing

  const inviteLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?code=${encodeURIComponent(inviteCode)}`
      : '';

  const copyInviteLink = useCallback(() => {
    navigator.clipboard.writeText(inviteLink);
    setCopied(true);
    toast.success('Invite link copied!');
    setTimeout(() => setCopied(false), 2000);
  }, [inviteLink]);

  const copyInviteCode = useCallback(() => {
    navigator.clipboard.writeText(inviteCode);
    setCodeCopied(true);
    toast.success('Invite code copied!');
    setTimeout(() => setCodeCopied(false), 2000);
  }, [inviteCode]);

  const shareInvite = useCallback(async () => {
    // Share is share, copy is copy: if the platform has no share sheet,
    // this button is never rendered, so there is no silent copy fallback.
    if (!navigator.share) return;
    try {
      await navigator.share({
        title: 'IPA Scrabble',
        text: 'Join my IPA Scrabble game!',
        url: inviteLink,
      });
    } catch {
      /* user cancelled — do nothing */
    }
  }, [inviteLink]);

  // ------------------------------------------------------------- render: lobby

  if (gamePhase === 'lobby') {
    return (
      <>
        <LobbyScreen
          onHostGame={handleHostGame}
          onJoinGame={handleJoinGame}
          dictStatus={dictStatus}
          onShowHelp={() => setShowHelp(true)}
        />
        <HowToPlay open={showHelp} onClose={() => setShowHelp(false)} />
        {/* so the ?dev=wug preview is visible here too, not just in-game */}
        <AnimatePresence>
          {easterEgg && (
            <EasterEggDisplay easterEgg={easterEgg} onComplete={handleEasterEggComplete} />
          )}
        </AnimatePresence>
      </>
    );
  }

  // ------------------------------------------------------------- render: game over

  if (gamePhase === 'game-over') {
    const statsMap = playerStatsFromHistory(gameState.players, gameState.moveHistory);
    const highlights = gameHighlightsFromHistory(gameState.players, gameState.moveHistory);
    const isTie = !gameState.winner;
    const iWon = gameState.winner?.id === myNetId;

    return (
      <div className="min-h-screen p-4">
        <Toaster />
        <div className="max-w-4xl mx-auto">
          <div className="text-center mb-2">
            <Logo className={`h-28 w-auto mx-auto ${iWon ? 'animate-bounce-soft motion-reduce:animate-none' : ''}`} />
          </div>
          <h1 className="font-hand text-5xl font-bold text-center mb-3 text-foreground">
            Game Over!
          </h1>
          <div className="text-center mb-8 text-3xl font-hand font-bold text-foreground">
            {isTie ? (
              "🤝 It's a tie!"
            ) : iWon ? (
              '🎉 You Win! 🎉'
            ) : (
              `${gameState.winner?.name} wins!`
            )}
          </div>
          <div className="mb-8">
            <h3 className="font-hand text-2xl font-bold text-center mb-3 text-foreground">
              The Score Race
            </h3>
            <ScoreTrajectory players={gameState.players} moveHistory={gameState.moveHistory} />
          </div>
          <GameStatsPanel
            highlights={highlights}
            playerStats={gameState.players.map((player) => ({
              playerName: player.name,
              stats:
                statsMap.get(player.id) ?? {
                  totalFricatives: 0,
                  totalPlosives: 0,
                  totalNasals: 0,
                  totalVowels: 0,
                  totalAffricates: 0,
                  mostUsedPhoneme: null,
                  uniquePhonemes: 0,
                },
            }))}
          />
          <div className="flex justify-center mt-8">
            <Button onClick={backToLobby} size="lg" className="font-note">
              Back to Lobby
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // ------------------------------------------------------------- render: playing

  const waitingForOpponent = !gameState.gameStarted;

  return (
    <div className="min-h-screen flex flex-col">
      <Toaster />

      <AnimatePresence>
        {easterEgg && (
          <EasterEggDisplay easterEgg={easterEgg} onComplete={handleEasterEggComplete} />
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="bg-background/80 backdrop-blur border-b sticky top-0 z-10">
        <div className="container mx-auto px-4 py-3 flex justify-between items-center">
          <button
            onClick={handleLeaveGame}
            className="flex items-center gap-2 group"
            title="Back to lobby"
          >
            <Logo className="h-9 w-auto group-hover:scale-105 transition-transform" />
            <span className="font-hand text-2xl font-bold tracking-tight">
              IPA Scrabble
            </span>
          </button>
          <div className="flex items-center gap-2">
            {dictStatus === 'loading' && (
              <Badge variant="outline" className="text-xs text-muted-foreground">
                <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                Dictionary…
              </Badge>
            )}
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setShowHelp(true)}
              title="How to play"
            >
              <HelpCircle className="w-5 h-5" />
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowInvite(true)}
              title="Invite code & link"
            >
              <UserPlus className="w-4 h-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Invite</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleLeaveGame}
              title="Leave game and return to the lobby"
            >
              <LogOut className="w-4 h-4 sm:mr-1.5" />
              <span className="hidden sm:inline">Leave</span>
            </Button>
            <Badge
              asChild
              variant={peerConnected ? 'default' : 'destructive'}
              className="cursor-pointer"
            >
              <button
                type="button"
                onClick={() => setShowConnInfo(true)}
                title="Connection details"
              >
                {peerConnected ? 'Connected' : opponentLeft ? 'Opponent left' : 'Connecting…'}
              </button>
            </Badge>
          </div>
        </div>
      </header>

      {/* Main Game Area */}
      <main className="flex-1 container mx-auto px-4 py-6">
        <HowToPlay open={showHelp} onClose={() => setShowHelp(false)} />

        {/* Invite modal — code + link available at all times during play */}
        {showInvite && (
          <div
            className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4"
            onClick={() => setShowInvite(false)}
          >
            <Card
              className="w-full max-w-md"
              onClick={(e) => e.stopPropagation()}
            >
              <CardContent className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-xl font-bold">Invite a friend</h2>
                  <Button variant="ghost" size="icon" onClick={() => setShowInvite(false)}>
                    <X className="w-5 h-5" />
                  </Button>
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Invite link</Label>
                  <div className="flex gap-2">
                    <Input readOnly value={inviteLink} className="font-mono text-xs" />
                    <Button onClick={copyInviteLink} variant="outline" size="icon">
                      {copied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  </div>
                  {canShare && (
                    <Button onClick={shareInvite} variant="outline" className="w-full">
                      <Share2 className="w-4 h-4 mr-2" />
                      Share…
                    </Button>
                  )}
                </div>
                <div className="space-y-2">
                  <Label className="text-sm font-semibold">Or the invite code</Label>
                  <div className="flex gap-2">
                    <Input readOnly value={inviteCode} className="font-mono" />
                    <Button onClick={copyInviteCode} variant="outline" size="icon">
                      {codeCopied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Same name + same code = reseat into the current game. A different
                  name starts a fresh game (after the current opponent has left).
                </p>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Connection details — tucked behind the status badge to keep the
            header clean, but still available when debugging connectivity */}
        <Modal open={showConnInfo} onClose={() => setShowConnInfo(false)} title="Connection">
          <div className="space-y-2 font-note text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Firebase</span>
              <span className={fbConnected ? 'text-emerald-600' : 'text-destructive'}>
                {fbConnected ? 'online' : 'offline'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Opponent online</span>
              <span>{peersOnline > 0 ? 'yes' : 'no'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Messages sent</span>
              <span>{connStats.sent}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Messages received</span>
              <span>{connStats.received}</span>
            </div>
            {connStats.dropped > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Dropped</span>
                <span>{connStats.dropped}</span>
              </div>
            )}
            {connStats.decryptFailures > 0 && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Decrypt errors</span>
                <span className="text-destructive">{connStats.decryptFailures}</span>
              </div>
            )}
            <p className="text-xs text-muted-foreground/70 pt-2 border-t border-dashed border-border">
              Game messages travel encrypted through Firebase Realtime Database.
            </p>
          </div>
        </Modal>

        {/* Blank tile: choose the sound it stands for */}
        <BlankSoundPicker
          open={blankPrompt !== null}
          onCancel={() => setBlankPrompt(null)}
          onChoose={(sound) => {
            const prompt = blankPrompt;
            setBlankPrompt(null);
            if (!prompt) return;
            setPending((prev) => [...prev, { ...prompt, represents: sound }]);
          }}
        />

        <div className="grid lg:grid-cols-4 gap-6">
          {/* Left Panel: Game Info */}
          <div className="lg:col-span-1 order-2 lg:order-1">
            <GameInfo
              gameState={gameState}
              currentUserId={myNetId}
              onPass={isMyTurn ? handlePass : undefined}
              onExchange={isMyTurn ? handleExchange : undefined}
              onChallenge={
                gameState.gameStarted &&
                !gameState.gameOver &&
                isMyTurn &&
                lastMoverIsOpponent
                  ? handleChallenge
                  : undefined
              }
              onResign={handleResign}
              isCurrentPlayerTurn={isMyTurn}
            />
          </div>

          {/* Center Panel: Board */}
          <div className="lg:col-span-2 order-1 lg:order-2">
            {/* Turn clarity: a highlighted strip so it's never ambiguous whose
                turn it is — including "You go again!" when the current player
                also made the last move (e.g. the opponent's challenge failed). */}
            {isMyTurn && (
              <div className="mb-3 flex justify-center">
                <div className="ink-border bg-accent text-accent-foreground font-hand text-xl font-bold px-5 py-1 -rotate-1 shadow-sm">
                  {gameState.moveHistory.length > 0 &&
                  gameState.moveHistory[gameState.moveHistory.length - 1]
                    .playerIndex === gameState.currentPlayerIndex
                    ? 'You go again!'
                    : 'Your turn'}
                </div>
              </div>
            )}
            <div className="bg-card rounded-lg shadow-lg p-4 relative border border-border">
              {waitingForOpponent ? (
                <WaitingForOpponent
                  inviteCode={inviteCode}
                  inviteLink={inviteLink}
                  copied={copied}
                  onCopy={copyInviteLink}
                  onShare={shareInvite}
                  isHost={isHost}
                  peerFound={peerFound}
                  peersOnline={peersOnline}
                  fbConnected={fbConnected}
                  connStats={connStats}
                  canShare={canShare}
                  onCancel={handleLeaveGame}
                />
              ) : (
                <ScrabbleBoard
                  board={gameState.board}
                  pending={pending.flatMap((p) => {
                    const tile = currentUser?.tiles.find((t) => t.id === p.tileId);
                    if (!tile) return [];
                    // A blank previews the sound it stands for, but stays
                    // flagged blank so the board can mark it as a wildcard.
                    const shown =
                      tile.blank && p.represents ? { ...tile, char: p.represents } : tile;
                    return [{ row: p.row, col: p.col, tile: shown }];
                  })}
                  onCellClick={handleCellClick}
                  isCurrentPlayerTurn={isMyTurn}
                />
              )}

              {opponentLeft && (
                <div className="absolute inset-0 bg-background/90 flex flex-col items-center justify-center rounded-lg p-4">
                  <XCircle className="w-12 h-12 text-destructive mb-4" />
                  <p className="text-lg font-semibold mb-2">Your opponent disconnected</p>
                  <p className="text-sm text-muted-foreground mb-4 text-center max-w-sm">
                    If they reload and join with the <strong>same name</strong>, they&apos;ll be
                    re-seated automatically. To invite someone else instead, share:
                  </p>
                  <div className="flex items-center gap-2 mb-4">
                    <span className="font-mono font-semibold">{inviteCode}</span>
                    <Button variant="outline" size="icon" onClick={copyInviteCode}>
                      {codeCopied ? <CheckCircle2 className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setShowInvite(true)}>
                      Link & more…
                    </Button>
                  </div>
                  <Button onClick={backToLobby}>Back to Lobby</Button>
                </div>
              )}
            </div>

            {/* Move controls */}
            {isMyTurn && pending.length === 0 && !selectedTile && (
              <p className="mt-3 text-center text-xs text-muted-foreground">
                Click a tile in your rack, then click a board square to place it.
              </p>
            )}
            {pending.length > 0 && isMyTurn && (
              <div className="mt-4 flex flex-col sm:flex-row gap-2 justify-center">
                <Button onClick={handlePlayMove} size="lg" disabled={submitting} className="flex-1 sm:flex-none">
                  {submitting ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4 mr-2" />
                  )}
                  Play Move ({pending.length})
                </Button>
                <Button onClick={handleExchange} variant="outline" size="lg" disabled={submitting}>
                  Exchange {pending.length > 3 ? '(max 3)' : `(${pending.length})`}
                </Button>
                <Button onClick={clearMove} variant="ghost" size="lg">
                  <Undo2 className="w-4 h-4 mr-2" />
                  Undo
                </Button>
              </div>
            )}
          </div>

          {/* Right Panel: Your Rack */}
          <div className="lg:col-span-1 order-3">
            {currentUser && (
              <div className="sticky top-4">
                <TileRack
                  tiles={currentUser.tiles}
                  selectedTile={selectedTile}
                  onTileSelect={isMyTurn ? handleTileSelect : undefined}
                  isCurrentPlayerTurn={isMyTurn}
                  playedTileIds={pending.map((p) => p.tileId)}
                />

                {selectedTile && (
                  <Card className="mt-4">
                    <CardHeader className="pb-2">
                      <CardTitle className="font-hand text-xl font-bold">Selected Tile</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-3xl font-bold text-foreground">
                            {selectedTile.blank ? '?' : selectedTile.char}
                          </span>
                          <Badge variant="secondary">{selectedTile.points} pts</Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {selectedTile.blank
                            ? 'wildcard — pick the sound it plays when you place it'
                            : `${selectedTile.type}: ${selectedTile.description}`}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}

// ------------------------------------------------------------------ waiting screen

const WaitingForOpponent: React.FC<{
  inviteCode: string;
  inviteLink: string;
  copied: boolean;
  onCopy: () => void;
  onShare: () => void;
  isHost: boolean;
  peerFound: boolean;
  peersOnline: number;
  fbConnected: boolean;
  connStats: { sent: number; received: number; dropped: number; decryptFailures: number };
  canShare: boolean;
  onCancel: () => void;
}> = ({ inviteCode, inviteLink, copied, onCopy, onShare, isHost, peerFound, peersOnline, fbConnected, connStats, canShare, onCancel }) => {
  const statusLine = peerFound
    ? 'Opponent found — syncing game state…'
    : fbConnected
      ? peersOnline > 0
        ? `Opponent in room — connecting… (${peersOnline} online)`
        : 'Connected — waiting for opponent…'
      : 'Connecting to Firebase…';
  const diagLine = `firebase: ${fbConnected ? 'online' : 'offline'} · peers: ${peersOnline} · sent: ${connStats.sent} · received: ${connStats.received}${
    connStats.dropped > 0 ? ` · dropped: ${connStats.dropped}` : ''
  }${connStats.decryptFailures > 0 ? ` · decrypt errors: ${connStats.decryptFailures}` : ''}`;

  if (!isHost) {
    return (
      <div className="text-center py-12">
        <Loader2 className="w-12 h-12 animate-spin mx-auto mb-4 text-muted-foreground" />
        <p className="font-hand text-2xl font-bold text-foreground">Looking for the game…</p>
        <p className="text-xs text-muted-foreground mt-2">{statusLine}</p>
        <p className="text-[10px] text-muted-foreground/60 mt-1 font-mono">{diagLine}</p>
        <p className="text-xs text-muted-foreground mt-2">
          Make sure your friend has hosted with code{' '}
          <span className="font-mono font-semibold">{inviteCode}</span>
        </p>
        <Button onClick={onCancel} variant="ghost" size="sm" className="mt-4 font-note">
          Cancel — back to lobby
        </Button>
      </div>
    );
  }

  return (
    <div className="text-center py-8 space-y-4">
      <Loader2 className="w-10 h-10 animate-spin mx-auto text-muted-foreground" />
      <p className="font-hand text-3xl font-bold text-foreground">Waiting for player 2 to join…</p>
      <p className="text-xs text-muted-foreground">{statusLine}</p>
      <p className="text-[10px] text-muted-foreground/60 font-mono">{diagLine}</p>
      <Alert className="text-left">
        <CheckCircle2 className="h-4 w-4" />
        <AlertDescription className="text-sm">
          Share this link or code with your friend — they just need to open it in
          their browser.
        </AlertDescription>
      </Alert>
      <div className="flex gap-2 justify-center">
        <Button onClick={onCopy} size="lg">
          {copied ? <CheckCircle2 className="w-4 h-4 mr-2" /> : <Copy className="w-4 h-4 mr-2" />}
          {copied ? 'Link copied!' : 'Copy invite link'}
        </Button>
        {canShare && (
          <Button onClick={onShare} variant="outline" size="lg">
            <Share2 className="w-4 h-4 mr-2" />
            Share…
          </Button>
        )}
      </div>
      <div className="p-3 bg-muted/60 rounded-lg border border-dashed border-border max-w-md mx-auto">
        <p className="text-xs text-muted-foreground break-all font-mono">{inviteLink}</p>
      </div>
      <p className="text-sm text-muted-foreground">
        Or share the code: <span className="font-mono font-semibold text-foreground">{inviteCode}</span>
      </p>
      <div>
        <Button onClick={onCancel} variant="ghost" size="sm" className="font-note text-muted-foreground">
          Cancel hosting — back to lobby
        </Button>
      </div>
    </div>
  );
};