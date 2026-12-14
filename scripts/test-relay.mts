// Relay transport isolation test — run with: npx tsx scripts/test-relay.mts
//
// Drives the REAL src/lib/net.ts transport with two clients in one process
// against the real public relays: client A "hosts" (waits for hello),
// client B "guests" (sends hello, expects welcome). Mirrors the browser
// flow minus the UI.

// net.ts touches window for beforeunload; shim it for node
(globalThis as any).window = {
  addEventListener: () => {},
  removeEventListener: () => {},
};

import { connectToRoom } from '../src/lib/net';

const CODE = `diagnostic-${Math.random().toString(36).slice(2, 8)}`;

let failures = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) console.log(`  ✓ ${name}`);
  else {
    failures++;
    console.error(`  ✗ ${name}`, extra ?? '');
  }
}

async function main() {
  console.log(`room: ${CODE}`);
  console.log('connecting two clients to the real relays...');

  const hostMessages: any[] = [];
  const guestMessages: any[] = [];
  let hostPeerFound = false;
  let guestPeerFound = false;
  let hostLeft = false;
  let guestLeft = false;

  const host = connectToRoom(
    CODE,
    (msg) => hostMessages.push(msg),
    () => { hostLeft = true; },
    (err) => console.error('  host error:', err.message),
    () => { hostPeerFound = true; }
  );

  const guest = connectToRoom(
    CODE,
    (msg) => guestMessages.push(msg),
    () => { guestLeft = true; },
    (err) => console.error('  guest error:', err.message),
    () => { guestPeerFound = true; }
  );

  // Wait for relays to connect
  const deadline = Date.now() + 20000;
  while (Date.now() < deadline && host.getRelayCount() === 0 && guest.getRelayCount() === 0) {
    await new Promise((r) => setTimeout(r, 500));
  }
  console.log(`  relays: host=${host.getRelayCount()} guest=${guest.getRelayCount()}`);
  check('at least one relay connected', host.getRelayCount() + guest.getRelayCount() > 0);

  // Guest sends hello (like the UI retry loop)
  console.log('guest sends hello...');
  const helloStart = Date.now();
  const helloInterval = setInterval(() => {
    guest.send({ t: 'hello', pid: 'guest-pid', name: 'Diagnostic Guest' });
  }, 1500);
  guest.send({ t: 'hello', pid: 'guest-pid', name: 'Diagnostic Guest' });

  // Wait for host to receive hello
  const helloDeadline = Date.now() + 30000;
  while (Date.now() < helloDeadline && !hostMessages.some((m) => m.t === 'hello')) {
    await new Promise((r) => setTimeout(r, 500));
  }
  clearInterval(helloInterval);

  const helloReceived = hostMessages.some((m) => m.t === 'hello');
  check('host received guest hello', helloReceived, {
    hostMessages: hostMessages.map((m) => m.t),
    elapsed: Date.now() - helloStart,
  });

  if (helloReceived) {
    // Host replies with a welcome
    host.send({
      t: 'welcome',
      state: {
        placements: [],
        players: [],
        turn: 0,
        bagCount: 0,
        started: false,
        over: false,
        winner: null,
        history: [],
      } as any,
    });

    const welcomeDeadline = Date.now() + 20000;
    while (Date.now() < welcomeDeadline && !guestMessages.some((m) => m.t === 'welcome')) {
      await new Promise((r) => setTimeout(r, 500));
    }
    check('guest received host welcome', guestMessages.some((m) => m.t === 'welcome'), {
      guestMessages: guestMessages.map((m) => m.t),
    });
    check('peer-found fired on both sides', hostPeerFound && guestPeerFound, {
      host: hostPeerFound,
      guest: guestPeerFound,
    });
  }

  // Cleanup
  await Promise.all([host.leave(), guest.leave()]);
  await new Promise((r) => setTimeout(r, 1000));

  console.log(failures === 0 ? '\nRELAY TEST PASSED' : `\n${failures} RELAY CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});