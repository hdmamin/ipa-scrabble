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

// A broad slice of the relay pool that provably signaled between the
// user's own machines under the previous (WebRTC) transport, plus a few
// high-traffic relays. nostr-tools tolerates any that are down; the more
// healthy relays, the higher the chance at least one routes both ways.
const RELAYS = [
  'wss://relay.ditto.pub',
  'wss://nos.lol',
  'wss://relay.primal.net',
  'wss://relay.snort.social',
  'wss://relay.nostr.net',
  'wss://relay.notoshi.win',
  'wss://nostr.data.haus',
  'wss://bucket.coracle.social',
  'wss://no.str.cr',
  'wss://nostr-01.yakihonne.com',
  'wss://nostr.chaima.info',
  'wss://relay.minibolt.info',
  'wss://relay.guggero.org',
  'wss://yabu.me',
  'wss://soloco.nl',
  'wss://nostr.overmind.lol',
];

const HEARTBEAT_MS = 10_000;
// Generous on purpose: browsers throttle timers in background tabs, so a
// quiet opponent may simply be looking at another window. A genuine
// departure is caught immediately by the 'bye' message; this timeout is
// the last-resort net for vanished connections.
const TIMEOUT_MS = 120_000;
const MAX_SKEW_PAST_S = 3600; // ignore events older than this
const SKEW_WARN_FUTURE_S = 120; // warn (but don't drop) if clock appears this far ahead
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

export interface PeerStats {
  relayCount: number;
  sent: number;
  received: number;
  dropped: number;
  decryptFailures: number;
}

export interface PeerConnection {
  send: (msg: AnyMessage) => void;
  leave: () => Promise<void>;
  /** How many relays currently have an open socket (diagnostics). */
  getRelayCount: () => number;
  /** Message counters for the waiting-screen diagnostics. */
  getStats: () => PeerStats;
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
  let opponentGone = false;
  let lastRx = Date.now();
  const seenIds = new Set<string>();
  // Messages sent before the key is derived / relays are up
  const outbox: AnyMessage[] = [];
  const stats = { sent: 0, received: 0, dropped: 0, decryptFailures: 0 };
  let skewWarned = false;

  const filter: Filter = {
    kinds: [EVENT_KIND],
    [`#${ROOM_TAG}`]: [roomId],
    // Only live messages: relays that store ephemeral kinds must not flood
    // a (re)joining client with stale events.
    since: Math.floor(Date.now() / 1000) - 2,
  };

  const subHandler = (ev: Event) => {
    if (closed || ev.pubkey === selfPubkey) return;
    if (seenIds.has(ev.id)) return;
    seenIds.add(ev.id);
    if (seenIds.size > 5000) seenIds.clear();

    const now = Math.floor(Date.now() / 1000);
    if (ev.created_at < now - MAX_SKEW_PAST_S) {
      stats.dropped += 1;
      return; // stale replay
    }
    // Clock skew used to silently DROP every message from a machine whose
    // clock ran ahead — producing one-way silence. Now we process it and
    // just warn once, so a skewed clock degrades gracefully instead of
    // breaking the game.
    if (ev.created_at > now + SKEW_WARN_FUTURE_S && !skewWarned) {
      skewWarned = true;
      console.warn(
        `[nostr] opponent's clock appears ~${ev.created_at - now}s ahead — processing anyway`
      );
    }

    lastRx = Date.now();
    opponentGone = false; // any traffic means they're back
    stats.received += 1;
    if (!everReceived) {
      everReceived = true;
      onPeerFound?.();
    }

    getKey()
      .then((key) => decryptMsg(key, ev.content))
      .then((msg) => {
        if (!msg) {
          stats.decryptFailures += 1;
          if (stats.decryptFailures <= 3) {
            console.error(
              `[nostr] undecryptable message received (${stats.decryptFailures} total) — key mismatch?`
            );
          }
          return;
        }
        if (!closed) onMessage(msg);
      })
      .catch(() => {});
  };

  let sub = pool.subscribeMany(RELAYS, filter, { onevent: subHandler });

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
    countSent();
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

  const countSent = () => {
    stats.sent += 1;
  };

  // Self-heal: if the subscription silently dies (relay WS drop, proxy
  // hiccup), silence is the only symptom. After 45s of quiet, tear it down
  // and rebuild — this also re-establishes connections to any relay that
  // fell out of the pool.
  let lastResub = Date.now();
  const resubscribe = () => {
    if (closed) return;
    try {
      sub.close();
    } catch {
      /* already dead */
    }
    sub = pool.subscribeMany(RELAYS, { ...filter, since: Math.floor(Date.now() / 1000) - 2 }, {
      onevent: subHandler,
    });
    lastResub = Date.now();
    console.warn('[nostr] quiet for 45s — resubscribed');
  };

  // Heartbeat: keeps presence alive and detects a vanished opponent.
  // Note: we deliberately do NOT stop pinging after declaring someone
  // gone — if they come back (or were merely background-throttled),
  // pings resume and the page recovers via the ping handler.
  const heartbeat = setInterval(() => {
    if (closed) return;
    send({ t: 'ping' });
    const quiet = Date.now() - lastRx;
    // Self-heal a possibly-dead subscription — INCLUDING before the first
    // message ever arrives (a host waiting for a guest must also recover).
    if (!opponentGone && quiet > 45_000 && Date.now() - lastResub > 60_000) {
      resubscribe();
    }
    // Only declare the opponent gone once we've actually met them; a host
    // simply waiting for a guest to join is normal, not a disconnection.
    if (everReceived && !opponentGone && quiet > TIMEOUT_MS) {
      opponentGone = true;
      onOpponentLeft();
    }
  }, HEARTBEAT_MS);

  // Coming back to the tab: prove presence immediately so the other side's
  // timeout clock resets
  const onVisibility = () => {
    if (document.visibilityState === 'visible' && !closed) {
      lastRx = Date.now();
      send({ t: 'ping' });
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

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
    document.removeEventListener('visibilitychange', onVisibility);
    await origLeave();
  };

  // Warm up the key derivation + relay connections in the background
  getKey().catch((err) => onError?.(err instanceof Error ? err : new Error(String(err))));

  return {
    send,
    leave: wrappedLeave,
    getRelayCount: () =>
      [...pool.listConnectionStatus().values()].filter(Boolean).length,
    getStats: () => ({
      relayCount: [...pool.listConnectionStatus().values()].filter(Boolean).length,
      sent: stats.sent,
      received: stats.received,
      dropped: stats.dropped,
      decryptFailures: stats.decryptFailures,
    }),
  };
}