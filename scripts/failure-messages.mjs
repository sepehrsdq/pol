/**
 * What the person sees when a transfer cannot connect — checked in a real
 * browser, against the local build, for each cause the app can tell apart.
 *
 *   PORT=8899 node server/signal.mjs          (terminal 1)
 *   npm run failure-messages                  (terminal 2)
 *
 * Each scenario replaces the ICE list through /ice and closes the direct path
 * on both sides, so the relay is the only way through and a broken relay
 * really ends in the alert. It then reads the alert card as rendered.
 *
 * What makes a scenario pass: both sides show an alert, it carries the route
 * line and an error code, it says its own cause and none of the others, and
 * the two sides give up at about the same time. A healthy transfer runs first,
 * so a wording change cannot have broken the success path unnoticed.
 *
 * This script needs the live relay for its "refused" case. That is a real
 * external dependency, which is why it is not part of CI.
 */
import { chromium } from 'playwright';

const HOST = process.env.POL_HOST ?? '[::1]';
const PORT = Number(process.env.POL_SIGNAL_PORT ?? 8899);
const BASE = `http://${HOST}:${PORT}/?debug=1`;
const HEALTHY_WAIT_MS = 60_000;
const FAILURE_WAIT_MS = 110_000;
// The two sides arm their clocks at slightly different moments; a gap wider
// than this is the receiver-rearm bug coming back.
const MAX_GIVE_UP_GAP_SECONDS = 6;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const health = await fetch(`${BASE.replace(/\?.*$/, '')}healthz`).catch(() => null);
if (!health?.ok) {
  console.error(`signaling server not reachable at ${BASE} — start it with PORT=${PORT} node server/signal.mjs`);
  process.exit(1);
}

async function openSide(iceServers) {
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
  await context.route('**/ice*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ iceServers, ttl: 0 }),
    }),
  );
  // Close the direct path: a relay candidate becomes the only way through.
  await context.addInitScript(() => {
    const Native = window.RTCPeerConnection;
    window.RTCPeerConnection = function (config, ...rest) {
      return new Native({ ...(config || {}), iceTransportPolicy: 'relay' }, ...rest);
    };
    window.RTCPeerConnection.prototype = Native.prototype;
  });
  const page = await context.newPage();
  await page.goto(BASE, { waitUntil: 'load' });
  await page.waitForFunction(() => Boolean(document.getElementById('file')), null, { timeout: 20_000 });
  return { browser, context, page };
}

/** The alert card as rendered: its message and, separately, when it appeared. */
async function readAlert(page) {
  return page.evaluate(() => {
    const alert = document.getElementById('alert');
    if (!alert || alert.hidden) return null;
    return {
      // The message sits on the alert element itself; the route line is a child.
      text: alert.textContent.replace(/\s+/g, ' ').trim(),
      at: performance.now(),
    };
  });
}

async function run(iceServers, healthy) {
  // "healthy" uses the real /ice list and leaves the direct path open.
  const open = healthy
    ? async () => {
        const browser = await chromium.launch();
        const context = await browser.newContext({ viewport: { width: 1000, height: 800 } });
        const page = await context.newPage();
        await page.goto(BASE, { waitUntil: 'load' });
        await page.waitForFunction(() => Boolean(document.getElementById('file')), null, { timeout: 20_000 });
        return { browser, context, page };
      }
    : () => openSide(iceServers);
  const a = await open();
  const b = await open();
  try {
    const origins = await Promise.all([a.page, b.page].map((page) => page.evaluate(() => performance.now())));
    await a.page.evaluate(async () => {
      const input = document.getElementById('file');
      const transfer = new DataTransfer();
      transfer.items.add(new File([new Uint8Array(128 * 1024)], 'message-check.bin'));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    let code = '';
    for (let attempt = 0; attempt < 120 && !code; attempt += 1) {
      code = await a.page.evaluate(() => {
        const words = [...document.querySelectorAll('#code span')].map((span) => span.textContent);
        return words.length === 4 ? words.join(' ') : '';
      });
      if (!code) await sleep(150);
    }
    if (!code) throw new Error('room code never appeared');
    await b.page.click('#tab-receive');
    await b.page.fill('#code-input', code);
    await b.page.evaluate(() => document.getElementById('join-form').requestSubmit());

    const limit = Date.now() + (healthy ? HEALTHY_WAIT_MS : FAILURE_WAIT_MS);
    let hash = '';
    let alertA = null;
    let alertB = null;
    let finishedAt = 0;
    // In a failure both sides must give up; stopping at the first would hide
    // a receiver that never does.
    while (Date.now() < limit) {
      [alertA, alertB] = await Promise.all([readAlert(a.page), readAlert(b.page)]);
      hash = await b.page.evaluate(() => {
        const result = document.getElementById('result');
        return result && !result.hidden ? (document.getElementById('result-hash')?.textContent ?? '') : '';
      });
      const done = healthy
        ? /[0-9a-f]{64}/.test(hash) || alertA || alertB
        : (alertA && alertB) || /[0-9a-f]{64}/.test(hash);
      if (done) {
        finishedAt = Date.now();
        break;
      }
      await sleep(500);
    }
    return {
      hash,
      alertA: alertA?.text ?? '',
      alertB: alertB?.text ?? '',
      // Seconds from each page's own origin to its alert; both pages started
      // within a few ms of each other, so the difference is the gap.
      gaveUpAt: [alertA ? (alertA.at - origins[0]) / 1000 : null, alertB ? (alertB.at - origins[1]) / 1000 : null],
      finishedAt,
    };
  } finally {
    await a.browser.close();
    await b.browser.close();
  }
}

/* The causes the app can tell apart, and what each must sound like. The
   phrases are mutually exclusive on purpose: an earlier version of this check
   accepted a keyword shared by two messages and passed a wrong one. */
const CAUSES = {
  refused: 'رد کرد',
  unreachable: 'در دسترس نیست',
};

const results = {};
results.healthy = await run(null, true);

// The relay's name does not exist: nothing answers, no candidate ever comes.
results.unreachable = await run(
  [
    { urls: ['stun:stun.l.google.com:19302'] },
    { urls: 'turn:relay.does-not-exist.invalid:3478', username: 'u', credential: 'c' },
  ],
  false,
);

// A real relay asked with a made-up password: it answers, and refuses (400).
results.refused = await run(
  [
    { urls: ['stun:stun.l.google.com:19302'] },
    { urls: 'turn:standard.relay.metered.ca:80', username: 'not-a-real-user', credential: 'wrong' },
  ],
  false,
);

const problems = [];
if (!/[0-9a-f]{64}/.test(results.healthy.hash)) problems.push('healthy: the transfer did not complete');

for (const [name, phrase] of Object.entries(CAUSES)) {
  const result = results[name];
  console.log(`\n=== ${name} ===`);
  if (/[0-9a-f]{64}/.test(result.hash)) {
    problems.push(`${name}: the transfer succeeded although the direct path was closed`);
  }
  for (const [side, text] of [['sender', result.alertA], ['receiver', result.alertB]]) {
    console.log(`  ${side.padEnd(9)}${text || '(no alert)'}`);
    if (!text) {
      problems.push(`${name}: ${side} showed no alert`);
      continue;
    }
    if (/هات‌اسپات/.test(text)) problems.push(`${name}: ${side} still shows the old hotspot advice`);
    if (!text.includes('مسیرهای پیدا شده')) problems.push(`${name}: ${side} alert has no route line`);
    if (!/کدهای خطای مسیر: \d+/.test(text)) problems.push(`${name}: ${side} route line shows no error code`);
    if (!text.includes(phrase)) problems.push(`${name}: ${side} does not say "${phrase}"`);
    for (const [other, otherPhrase] of Object.entries(CAUSES)) {
      if (other !== name && text.includes(otherPhrase)) {
        problems.push(`${name}: ${side} says "${otherPhrase}", which is the "${other}" message`);
      }
    }
    // Chrome's "host lookup received error" is the IPv6 attempt, not a broken
    // resolver; the app must never send the person after their DNS.
    if (/DNS|حل نشد/.test(text)) problems.push(`${name}: ${side} blames DNS`);
  }
  const [senderAt, receiverAt] = result.gaveUpAt;
  if (senderAt !== null && receiverAt !== null) {
    const gap = Math.abs(senderAt - receiverAt);
    console.log(`  gave up: sender ${senderAt.toFixed(1)}s, receiver ${receiverAt.toFixed(1)}s (gap ${gap.toFixed(1)}s)`);
    if (gap > MAX_GIVE_UP_GAP_SECONDS) {
      problems.push(`${name}: the two sides gave up ${gap.toFixed(1)}s apart (max ${MAX_GIVE_UP_GAP_SECONDS}s)`);
    }
  }
}

if (results.healthy.hash) console.log(`\nhealthy: completed with a verified hash`);

console.log(problems.length ? `\nRESULT: FAIL\n  - ${problems.join('\n  - ')}` : '\nRESULT: PASS');
process.exit(problems.length ? 1 : 0);
