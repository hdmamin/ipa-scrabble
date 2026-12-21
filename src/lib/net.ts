// Transport for IPA Scrabble over Firebase Realtime Database.
//
// Why not WebRTC/nostr? Browsers behind restrictive NATs refuse the direct
// browser-to-browser link, and public relays proved flaky (drops, blocked
// networks, stale events). The Firebase RTDB free tier gives every client a
// durable, reconnecting WebSocket to one well-known server — no NAT
// traversal, no relay gossip, instant delivery, and built-in presence via
// .info/connected + onDisconnect.
//
// Trust model: the invite code is still the secret. Messages are encrypted
// with an AES-256-GCM key derived from the code (PBKDF2, 100k iterations),
// so a Firebase operator (or anyone who guesses the room path) sees only
// ciphertext. Anyone who knows the code can join — same room model as before.
//
// Room layout in the database:
//
//   rooms/<roomId>/m/g/<pushId>   guest→host queue (pushed by the guest)
//   rooms/<roomId>/m/h/<pushId>   host→guest queue (pushed by the host)
//   rooms/<roomId>/p/<peerId>     presence: {name, t: serverTimestamp}
//
// Each side listens to the queue it RECEIVES from, so there is no echo.
// Queues are trimmed to the most recent KEEP_MESSAGES entries on a timer.
//
// Protocol (unchanged from the nostr version, tagged by `t`). Every
// guest→host message carries an app-level `pid` (player id) and every
// envelope carries the sender `from` so a peer ignores its own writes.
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
  ref,
  push,
  set,
  remove,
  update,
  onValue,
  onDisconnect,
  query,
  limitToLast,
  get,
} from 'firebase/database';
import { getDb } from './firebase';
import type { Placement } from './engine';
import { EasterEggTrigger, WireState, ChallengeVerdict } from './engine';

const APP_ID = 'hdmamin/ipa-scrabble';

const HEARTBEAT_MS = 10_000;
// A peer whose presence entry is older than this is considered gone.
// Presence is refreshed by the 10s heartbeat, so this tolerates ~8 missed
// beats before declaring a disconnection.
const PRESENCE_TIMEOUT_MS = 90_000;
// How many queue entries to keep before trimming older ones.
const KEEP_MESSAGES = 200;
// Queue trimming runs on this cadence rather than after every send (see
// trimTimer in connectToRoom). Short enough that the queue never outgrows
// the trim query's limitToLast window between runs.
const TRIM_INTERVAL_MS = 120_000;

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

/** Envelope written to the database queue: sender session id + ciphertext. */
type Envelope = { f: string; c: string };

export interface PeerStats {
  /** Firebase RTDB socket is open. */
  connected: boolean;
  /** Number of OTHER peers currently present in the room. */
  peersOnline: number;
  sent: number;
  received: number;
  dropped: number;
  decryptFailures: number;
}

export interface PeerConnection {
  send: (msg: AnyMessage) => void;
  leave: () => Promise<void>;
  /** Whether the Firebase socket is currently open (diagnostics). */
  isConnected: () => boolean;
  /** Message counters + presence for the waiting-screen diagnostics. */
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

function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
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
  const db = getDb();
  const roomPath = `rooms/${roomId}`;
  const selfId = randomId(); // this transport session (not the game pid)

  let keyPromise: Promise<CryptoKey> | null = null;
  const getKey = () => (keyPromise ??= deriveKey(inviteCode));

  let closed = false;
  let everReceived = false;
  let opponentGone = false;
  let lastRx = Date.now();
  let fbConnected = false;
  // Opponent peer ids seen in the presence map, and their freshness
  const peersSeen = new Map<string, number>(); // peerId → lastSeen ms
  let lastKeyByChannel: Record<'g' | 'h', string | null> = { g: null, h: null };
  const stats = { sent: 0, received: 0, dropped: 0, decryptFailures: 0 };

  const reportError = (err: Error) => onError?.(err);

  // ------------------------------------------------- message queue listener

  // Each side listens to the queue it RECEIVES from; entries on the wire
  // are {f: senderSessionId, c: base64 ciphertext}. Snapshot listeners
  // replay the (trimmed) queue on every attach, so a push-ordered key
  // watermark keeps us from re-processing old messages.
  const processEntry = (entry: { f?: string; c?: string } | null, key: string | null, ch: 'g' | 'h') => {
    if (closed || !entry || typeof entry.c !== 'string') return;
    if (typeof entry.f !== 'string' || entry.f === selfId) return;
    if (key !== null) {
      if (lastKeyByChannel[ch] !== null && key <= lastKeyByChannel[ch]!) return;
      lastKeyByChannel[ch] = key;
    }
    lastRx = Date.now();
    opponentGone = false; // any traffic means they're back
    stats.received += 1;
    if (!everReceived) {
      everReceived = true;
      onPeerFound?.();
    }
    getKey()
      .then((cryptoKey) => decryptMsg(cryptoKey, entry.c!))
      .then((msg) => {
        if (!msg) {
          stats.decryptFailures += 1;
          if (stats.decryptFailures <= 3) {
            console.error(
              `[firebase] undecryptable message received (${stats.decryptFailures} total) — key mismatch?`
            );
          }
          return;
        }
        if (!closed) onMessage(msg);
      })
      .catch(() => {});
  };

  const listenChannel = (ch: 'g' | 'h') => {
    const qRef = query(ref(db, `${roomPath}/m/${ch}`), limitToLast(KEEP_MESSAGES));
    return onValue(
      qRef,
      (snap) => {
        snap.forEach((child) => {
          processEntry(child.val() as { f?: string; c?: string } | null, child.key, ch);
        });
      },
      (err) => reportError(err instanceof Error ? err : new Error(String(err)))
    );
  };

  const unsubGuestQueue = listenChannel('g');
  const unsubHostQueue = listenChannel('h');

  // ------------------------------------------------------------- presence

  // Announce ourselves; the server removes our entry if we drop offline.
  const myPresenceRef = ref(db, `${roomPath}/p/${selfId}`);
  set(myPresenceRef, { name: '', t: Date.now() }).catch((err) => reportError(err));
  onDisconnect(myPresenceRef)
    .remove()
    .catch(() => {});

  const presenceRef = ref(db, `${roomPath}/p`);
  const unsubPresence = onValue(presenceRef, (snap) => {
    const now = Date.now();
    let others = 0;
    let newestOpponent: string | null = null;
    let newestOpponentSeen = 0;
    snap.forEach((child) => {
      if (child.key === selfId) return;
      const v = child.val() as { t?: number } | null;
      const seen = typeof v?.t === 'number' ? v.t : 0;
      peersSeen.set(child.key!, Math.max(seen, now - 1));
      others += 1;
      if (seen >= newestOpponentSeen) {
        newestOpponentSeen = seen;
        newestOpponent = child.key!;
      }
    });
    if (newestOpponent !== null && !everReceived) {
      // Seeing them in presence before any decrypted message still counts
      // as "peer found" for the waiting UI.
      everReceived = true;
      onPeerFound?.();
    }
  });

  // ---------------------------------------------- connection + heartbeat

  const connRef = ref(db, '.info/connected');
  const unsubConn = onValue(connRef, (snap) => {
    fbConnected = snap.val() === true;
    if (fbConnected && !closed) {
      // Re-assert presence + re-arm the disconnect handler on every
      // (re)connect, since both die with the socket.
      set(myPresenceRef, { name: '', t: Date.now() }).catch(() => {});
      onDisconnect(myPresenceRef)
        .remove()
        .catch(() => {});
    }
  });

  const send = (msg: AnyMessage) => {
    if (closed) return;
    getKey()
      .then(async (key) => {
        const ciphertext = await encryptMsg(key, msg);
        // Guests write to m/g (host reads); hosts write to m/h (guest reads).
        // We don't know our role here, so derive it from the message type:
        // guest messages are hello/cmd; everything else is host → guest.
        // Guest-originated messages go to the host's queue (m/g); anything
        // else is host → guest (m/h). ping/bye are sent by both sides and
        // land in m/h — the guest listens there, the host ignores m/h.
        const ch = msg.t === 'hello' || msg.t === 'cmd' ? 'g' : 'h';
        const newRef = push(ref(db, `${roomPath}/m/${ch}`));
        await set(newRef, { f: selfId, c: ciphertext });
        stats.sent += 1;
      })
      .catch((err) => {
        console.error('[firebase] send failed', err);
        reportError(err instanceof Error ? err : new Error(String(err)));
      });
  };

  const trimQueue = async (ch: 'g' | 'h') => {
    const qRef = query(ref(db, `${roomPath}/m/${ch}`), limitToLast(KEEP_MESSAGES + 50));
    const snap = await get(qRef);
    if (snap.size <= KEEP_MESSAGES) return;
    const updates: Record<string, null> = {};
    let n = 0;
    snap.forEach((child) => {
      if (n < snap.size - KEEP_MESSAGES) updates[`m/${ch}/${child.key}`] = null;
      n += 1;
    });
    if (Object.keys(updates).length > 0) {
      await update(ref(db, roomPath), updates);
    }
  };

  // Trim on a timer instead of after every send. The queue listeners use
  // limitToLast(KEEP_MESSAGES), so an oversized queue costs nothing at
  // runtime — trimming exists purely to keep the database small. Doing it
  // per-send meant a full queue read on every 10s heartbeat and every action,
  // which dominated egress. This cadence keeps the queue comfortably inside
  // the trim query's window between runs while cutting those reads by roughly
  // an order of magnitude.
  const trimTimer = setInterval(() => {
    if (closed) return;
    trimQueue('g').catch(() => {});
    trimQueue('h').catch(() => {});
  }, TRIM_INTERVAL_MS);

  const heartbeat = setInterval(() => {
    if (closed) return;
    if (fbConnected) {
      // Refresh presence so the opponent's staleness clock resets.
      set(myPresenceRef, { name: '', t: Date.now() }).catch(() => {});
    }
    send({ t: 'ping' });
    const quiet = Date.now() - lastRx;
    // Last-resort net for a vanished opponent: no traffic AND their
    // presence entry is stale. A host merely waiting for a guest is normal.
    if (everReceived && !opponentGone && quiet > PRESENCE_TIMEOUT_MS) {
      opponentGone = true;
      onOpponentLeft();
    }
  }, HEARTBEAT_MS);

  // Coming back to the tab: prove presence immediately so the other side's
  // staleness clock resets.
  const onVisibility = () => {
    if (document.visibilityState === 'visible' && !closed) {
      lastRx = Date.now();
      if (fbConnected) {
        set(myPresenceRef, { name: '', t: Date.now() }).catch(() => {});
        send({ t: 'ping' });
      }
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  // Tell the opponent when the tab closes/refreshes. The RTDB socket may
  // still be open during beforeunload, so try the write; onDisconnect is
  // the reliable backstop either way.
  const onUnload = () => {
    if (!closed) {
      try {
        remove(myPresenceRef).catch(() => {});
      } catch {
        /* ignore */
      }
    }
  };
  window.addEventListener('beforeunload', onUnload);

  const leave = async () => {
    if (closed) return;
    closed = true;
    clearInterval(heartbeat);
    clearInterval(trimTimer);
    try {
      // Best-effort bye so an online opponent learns immediately.
      await Promise.race([
        (async () => {
          const key = await getKey();
          const msg: AnyMessage = { t: 'bye' };
          const ciphertext = await encryptMsg(key, msg);
          // A 'bye' can be sent by either role; send it on BOTH queues so
          // whoever is listening gets it. (Host sends its bye on m/h; the
          // guest listens there. A guest leaving sends on m/g as well.)
          for (const ch of ['g', 'h'] as const) {
            const newRef = push(ref(db, `${roomPath}/m/${ch}`));
            await set(newRef, { f: selfId, c: ciphertext });
          }
        })(),
        new Promise((r) => setTimeout(r, 500)),
      ]);
    } catch {
      /* best effort */
    }
    unsubGuestQueue();
    unsubHostQueue();
    unsubPresence();
    unsubConn();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('beforeunload', onUnload);
    await remove(myPresenceRef).catch(() => {});
  };

  // Warm up the key derivation in the background so the first send is fast
  getKey().catch((err) => reportError(err instanceof Error ? err : new Error(String(err))));

  return {
    send,
    leave,
    isConnected: () => fbConnected,
    getStats: () => {
      // Peer count = presence entries not ours that were seen recently.
      const now = Date.now();
      let peersOnline = 0;
      peersSeen.forEach((seen, id) => {
        if (id !== selfId && now - seen < PRESENCE_TIMEOUT_MS) peersOnline += 1;
      });
      return {
        connected: fbConnected,
        peersOnline,
        sent: stats.sent,
        received: stats.received,
        dropped: stats.dropped,
        decryptFailures: stats.decryptFailures,
      };
    },
  };
}
