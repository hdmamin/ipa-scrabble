// Peer-to-peer transport for IPA Scrabble over public nostr relays.
//
// Why not WebRTC (Trystero)? Browsers behind restrictive NATs (CGNAT,
// corporate networks) refuse the direct browser-to-browser link, and no
// browser exposes Tailscale interfaces as ICE candidates — so a pure-P2P
// design cannot guarantee connectivity. The nostr relays, by contrast, are
// reachable from anywhere that can load a web page: both clients keep an
// outbound WebSocket open and exchange encrypted game messages through them.
//
// Trust model: the invite code is the secret. It derives an AES-256-GCM key
// (PBKDF2, 100k iterations), so relay operators see only ciphertext. Anyone
// who knows the code can join the room — same as the old P2P room model.
//
// Protocol (unchanged from the P2P version, tagged by `t`). Every guest→host
// message carries an app-level `pid` (player id).
//
//   guest → host:  {t:'hello', pid, name}                     announce yourself
//   guest → host:  {t:'cmd', pid, cmd:{kind:'move'|'pass'|'exchange'|'challenge'|'resign', ...}}
//   host  → guest: {t:'welcome', state:WireState}             game started
//   host  → guest: {t:'state', state:WireState}               after every action
//   host  → guest: {t:'reject', reason:string}                illegal move
//   host  → guest: {t:'verdict', verdict}                     challenge result
//   host  → guest: {t:'egg', egg:EasterEggTrigger}            easter egg!
//   both:          {t:'ping'}                                 heartbeat (every 10s)
//   both:          {t:'bye'}                                  leaving

import {
  SimplePool,
  generateSecretKey,
  getPublicKey,
  finalizeEvent,
  type Event,
  type Filter,
} from 'nostr-tools';
import type { Placement } from './engine';
import { EasterEggTrigger, WireState, ChallengeVerdict } from './engine';

const APP_ID = 'hdmamin/ipa-scrabble';
const ROOM_TAG = 'r';
const EVENT_KIND = 20000; // ephemeral event — relays don't store it

// A spread of public relays; nostr-tools tolerates any that are down.
const RELAYS = [
  'wss://relay.damus.io',
  'wss://relay.ditto.pub',
  'wss://nos.lol',
  'wss://nostr.data.haus',
  'wss://nostr.wine',
  'wss://relay.primal.net',
  'wss://nostr.overmind.lol',
  'wss://bucket.coracle.social',
];

const HEARTBEAT_MS = 10_000;
const TIMEOUT_MS = 30_000; // no word from the opponent for this long → left
const MAX_SKEW_PAST_S = 600; // ignore events older than this
const MAX_SKEW_FUTURE_S = 120;
const PUBLISH_RETRIES = 3;

export type GameCommand =
  | { kind: 'move'; placements: Placement[] }
  | { kind: 'pass' }
  | { kind: 'exchange'; tileIds: string[] }
  | { kind: 'challenge' }
  | { kind: 'resign' };

export type HostMessage =
  | { t: 'welcome'; state: WireState }
  | { t: 'state'; state: WireState }
  | { t: 'reject'; reason: string }
  | { t: 'verdict'; verdict: ChallengeVerdict }
  | { t: 'egg'; egg: EasterEggTrigger };

export type GuestMessage =
  | { t: 'hello'; pid: string; name: string }
  | { t: 'cmd'; pid: string; cmd: GameCommand };

export type AnyMessage =
  | HostMessage
  | GuestMessage
  | { t: 'ping' }
  | { t: 'bye' };

export interface PeerConnection {
  send: (msg: AnyMessage) => void;
  leave: () => Promise<void>;
  /** How many relays currently have an open socket (diagnostics). */
  getRelayCount: () => number;
}

function normalizeRoomId(inviteCode: string): string {
  return inviteCode.trim().toLowerCase();
}

// ------------------------------------------------------------------ crypto

async function deriveKey(inviteCode: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey(
    'raw',
    enc.encode(normalizeRoomId(inviteCode)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(`${APP_ID}:v1`),
      iterations: 100_000,
      hash: 'SHA-256',
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function encryptMsg(key: CryptoKey, msg: AnyMessage): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(msg));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  const combined = new Uint8Array(iv.length + ct.byteLength);
  combined.set(iv, 0);
  combined.set(new Uint8Array(ct), iv.length);
  return toBase64(combined);
}

async function decryptMsg(key: CryptoKey, content: string): Promise<AnyMessage | null> {
  try {
    const combined = fromBase64(content);
    const iv = combined.slice(0, 12);
    const ct = combined.slice(12);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return JSON.parse(new TextDecoder().decode(plain)) as AnyMessage;
  } catch {
    return null; // wrong key / corrupt / not ours
  }
}

// ------------------------------------------------------------------ transport

export function connectToRoom(
  inviteCode: string,
  onMessage: (msg: AnyMessage) => void,
  onOpponentLeft: () => void,
  onError?: (err: Error) => void,
  onPeerFound?: () => void
): PeerConnection {
  const roomId = normalizeRoomId(inviteCode);
  const secretKey = generateSecretKey();
  const selfPubkey = getPublicKey(secretKey);

  const pool = new SimplePool({ enablePing: true, enableReconnect: true });

  let keyPromise: Promise<CryptoKey> | null = null;
  const getKey = () => (keyPromise ??= deriveKey(inviteCode));

  let closed = false;
  let everReceived = false;
  let lastRx = Date.now();
  const seenIds = new Set<string>();
  // Messages sent before the key is derived / relays are up
  const outbox: AnyMessage[] = [];

  const filter: Filter = { kinds: [EVENT_KIND], [`#${ROOM_TAG}`]: [roomId] };

  const sub = pool.subscribeMany(RELAYS, filter, {
    onevent: (ev: Event) => {
      if (closed || ev.pubkey === selfPubkey) return;
      if (seenIds.has(ev.id)) return;
      seenIds.add(ev.id);
      if (seenIds.size > 5000) seenIds.clear();

      const now = Math.floor(Date.now() / 1000);
      if (
        ev.created_at < now - MAX_SKEW_PAST_S ||
        ev.created_at > now + MAX_SKEW_FUTURE_S
      ) {
        return; // stale or clock-skewed replay
      }

      lastRx = Date.now();
      if (!everReceived) {
        everReceived = true;
        onPeerFound?.();
      }

      getKey()
        .then((key) => decryptMsg(key, ev.content))
        .then((msg) => {
          if (msg && !closed) onMessage(msg);
        })
        .catch(() => {});
    },
  });

  const publishOnce = async (msg: AnyMessage) => {
    const key = await getKey();
    const content = await encryptMsg(key, msg);
    const event = finalizeEvent(
      {
        kind: EVENT_KIND,
        content,
        tags: [[ROOM_TAG, roomId]],
        created_at: Math.floor(Date.now() / 1000),
      },
      secretKey
    );
    // publish returns one promise per relay; success = at least one accepted
    const results = await Promise.allSettled(pool.publish(RELAYS, event, { maxWait: 8000 }));
    if (!results.some((r) => r.status === 'fulfilled')) {
      throw new Error('no relay accepted the publish');
    }
  };

  const drainOutbox = async () => {
    while (outbox.length > 0 && !closed) {
      const msg = outbox.shift()!;
      let ok = false;
      for (let attempt = 0; attempt < PUBLISH_RETRIES && !ok; attempt++) {
        try {
          await publishOnce(msg);
          ok = true;
        } catch (err) {
          if (attempt === PUBLISH_RETRIES - 1) {
            console.error('[nostr] publish failed', err);
            onError?.(
              err instanceof Error ? err : new Error(String(err))
            );
          } else {
            await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
          }
        }
      }
    }
  };

  const send = (msg: AnyMessage) => {
    if (closed) return;
    outbox.push(msg);
    drainOutbox().catch(() => {});
  };

  // Heartbeat: keeps presence alive and detects a vanished opponent
  const heartbeat = setInterval(() => {
    if (closed) return;
    send({ t: 'ping' });
    if (everReceived && Date.now() - lastRx > TIMEOUT_MS) {
      clearInterval(heartbeat);
      onOpponentLeft();
    }
  }, HEARTBEAT_MS);

  const leave = async () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    try {
      send({ t: 'bye' });
      // Give the bye a moment to flush before tearing down
      await new Promise((r) => setTimeout(r, 300));
    } catch {
      /* best effort */
    }
    sub.close();
    pool.close(RELAYS);
  };

  // Tell the opponent when the tab closes/refreshes
  const onUnload = () => {
    if (!closed) {
      try {
        // fire-and-forget; beforeunload can't await
        send({ t: 'bye' });
      } catch {
        /* ignore */
      }
    }
  };
  window.addEventListener('beforeunload', onUnload);

  const origLeave = leave;
  const wrappedLeave = async () => {
    window.removeEventListener('beforeunload', onUnload);
    await origLeave();
  };

  // Warm up the key derivation + relay connections in the background
  getKey().catch((err) => onError?.(err instanceof Error ? err : new Error(String(err))));

  return {
    send,
    leave: wrappedLeave,
    getRelayCount: () =>
      [...pool.listConnectionStatus().values()].filter(Boolean).length,
  };
}