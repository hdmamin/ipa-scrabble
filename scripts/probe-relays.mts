// Per-relay probe — run with: npx tsx scripts/probe-relays.mts
//
// For each relay: open a raw WebSocket, subscribe to the game's event shape
// (kind 20000 + #r tag), publish a signed event from a second connection,
// and report whether the relay (a) connects, (b) accepts the event,
// (c) delivers it to the subscriber. No nostr-tools pool — isolates the
// relay behavior from library quirks.

import { generateSecretKey, getPublicKey, finalizeEvent } from 'nostr-tools';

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

const KINDS_TO_TEST = [20000, 1]; // ephemeral vs universally-stored

function wsConnect(url: string, timeoutMs = 8000): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      reject(e);
      return;
    }
    const timer = setTimeout(() => {
      try { ws.close(); } catch {}
      reject(new Error('connect timeout'));
    }, timeoutMs);
    ws.onopen = () => { clearTimeout(timer); resolve(ws); };
    ws.onerror = () => { clearTimeout(timer); reject(new Error('ws error')); };
  });
}

async function probeRelay(url: string, kind: number): Promise<string> {
  const roomId = `probe-${Math.random().toString(36).slice(2, 8)}`;
  const subKey = generateSecretKey();
  const pubKey = generateSecretKey();

  let subWs: WebSocket;
  let pubWs: WebSocket;
  try {
    [subWs, pubWs] = await Promise.all([wsConnect(url), wsConnect(url)]);
  } catch (e: any) {
    return `✗ connect failed (${e.message})`;
  }

  return new Promise((resolve) => {
    let accepted: 'yes' | 'no' | 'unknown' = 'unknown';
    let delivered = false;
    let settled = false;

    const finish = (result: string) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { subWs.close(); } catch {}
      try { pubWs.close(); } catch {}
      resolve(result);
    };

    const timer = setTimeout(() => {
      finish(delivered ? `✓ delivered (accepted=${accepted})` : `✗ NOT delivered (accepted=${accepted})`);
    }, 12000);

    subWs.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (Array.isArray(msg) && msg[0] === 'EVENT' && msg[2]?.id) delivered = true;
        if (Array.isArray(msg) && msg[0] === 'NOTICE') {
          // some relays explain rejections here
        }
      } catch {}
    };

    pubWs.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (Array.isArray(msg) && msg[0] === 'OK') {
          accepted = msg[2] === true ? 'yes' : 'no';
          if (accepted === 'no') {
            finish(`✗ rejected: ${String(msg[3] ?? '').slice(0, 80)}`);
          }
        }
      } catch {}
    };

    pubWs.onopen = () => {
      // Subscribe first on the sub connection
      subWs.send(JSON.stringify([
        'SUBSCRIBE',
        ['sub1', { kinds: [kind], '#r': [roomId], since: Math.floor(Date.now() / 1000) - 5 }],
      ]));

      // Small delay so the subscription is registered before publishing
      setTimeout(() => {
        const event = finalizeEvent(
          {
            kind,
            content: 'probe-payload',
            tags: [['r', roomId]],
            created_at: Math.floor(Date.now() / 1000),
          },
          pubKey
        );
        pubWs.send(JSON.stringify(['EVENT', event]));
      }, 700);
    };
  });
}

async function main() {
  for (const kind of KINDS_TO_TEST) {
    console.log(`\n=== kind ${kind} ===`);
    for (const url of RELAYS) {
      const name = url.replace('wss://', '');
      try {
        const result = await probeRelay(url, kind);
        console.log(`  ${name}: ${result}`);
      } catch (e: any) {
        console.log(`  ${name}: ✗ ${e.message}`);
      }
    }
  }
}

main();