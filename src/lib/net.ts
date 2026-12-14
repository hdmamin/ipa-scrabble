// Peer-to-peer transport for IPA Scrabble, built on Trystero.
//
// No game server: browsers connect directly (WebRTC) using free public
// relays for the initial handshake. The invite code IS the room id.
//
// Protocol (single message channel, tagged by `t`):
//   guest → host:  {t:'hello', name}                       announce yourself
//   guest → host:  {t:'cmd', cmd:{kind:'move'|'pass'|'exchange'|'resign', ...}}
//   host  → guest: {t:'welcome', state:WireState}          game started
//   host  → guest: {t:'state', state:WireState}            after every action
//   host  → guest: {t:'reject', reason:string}             illegal move
//   host  → guest: {t:'egg', egg:EasterEggTrigger}         easter egg!
//   both:          {t:'bye'}                               leaving

import { joinRoom } from 'trystero';
import type { Room, MessageAction } from 'trystero';
import { EasterEggTrigger, Placement, WireState } from './engine';

const APP_ID = 'hdmamin/ipa-scrabble';
const MAX_USERS = 2;

export type GameCommand =
  | { kind: 'move'; placements: Placement[] }
  | { kind: 'pass' }
  | { kind: 'exchange'; tileIds: string[] }
  | { kind: 'resign' };

export type HostMessage =
  | { t: 'welcome'; state: WireState }
  | { t: 'state'; state: WireState }
  | { t: 'reject'; reason: string }
  | { t: 'egg'; egg: EasterEggTrigger };

export type GuestMessage =
  | { t: 'hello'; name: string }
  | { t: 'cmd'; cmd: GameCommand };

export type AnyMessage = HostMessage | GuestMessage | { t: 'bye' };

export interface PeerConnection {
  /** Send a message to the other player. */
  send: (msg: AnyMessage) => void;
  /** Leave the room and tear everything down. */
  leave: () => Promise<void>;
}

function normalizeRoomId(inviteCode: string): string {
  return inviteCode.trim().toLowerCase();
}

/**
 * Join a game room. `onMessage` fires for every message from the opponent;
 * `onOpponentLeft` fires when the peer disconnects after the game existed.
 */
export function connectToRoom(
  inviteCode: string,
  onMessage: (msg: AnyMessage) => void,
  onOpponentLeft: () => void,
  onError?: (err: Error) => void
): PeerConnection {
  const room: Room = joinRoom(
    {
      appId: APP_ID,
      // Ephemeral identity: each tab is its own player, even in the same
      // browser (handy for testing two tabs side by side).
      identity: 'none',
      maxUsers: MAX_USERS,
    },
    normalizeRoomId(inviteCode)
  );

  const channel: MessageAction<AnyMessage> = room.makeAction<AnyMessage>('game');

  channel.onMessage((msg) => onMessage(msg));

  room.onError((err) => {
    // Room-full is expected when a third person tries to crash a game
    onError?.(err instanceof Error ? err : new Error(String(err)));
  });

  room.onUserLeave(() => onOpponentLeft());

  return {
    send: (msg) => {
      channel.send(msg).catch(() => {
        // Peer may have vanished mid-send; the leave handler covers UX
      });
    },
    leave: () => room.leave(),
  };
}