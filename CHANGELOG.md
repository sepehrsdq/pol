# Changelog

Dates are the real commit dates. Versions before 0.6 were tagged retroactively; the history is the source of truth.

## 1.0.4 — 2026-12-25

- Mobile layout is centred instead of half-hugging the RTL edge: the hero copy, diagram, buttons, spec list, section heads, network captions, steps, facts, footer copy and signature all centre on a phone. Verified at 390 px and 430 px with no horizontal overflow.
- The progress ETA no longer jumps to hours on one quiet 300 ms sample. Speed is measured over one-second windows and blended into the previous reading (`src/lib/speed.ts`), so a burst that pauses to drain stays an average instead of a tiny instantaneous rate (7 tests).

## 1.0.3 — 2026-12-25

- A browser without `RTCPeerConnection` now says which environment was detected — e.g. an Android in-app WebView, Chrome on iOS, or ordinary Chrome — and the next step for that environment. The v1.0.2 message told a person already using Chrome to "open it in Chrome".
- Old engines that only expose `webkitRTCPeerConnection` or `mozRTCPeerConnection` are now used through that constructor instead of being treated as missing WebRTC.
- The alert itself is a `div` again so its diagnostic lines are valid HTML; it still carries `role="alert"`.
- Tests: 152 (13 new) for constructor fallback and the environment-specific wording.

## 1.0.2 — 2026-12-25

- A device no longer sits on «در حال آماده‌کردن مسیر اتصال…» forever when something in the setup step goes wrong. That step had no error path at all: a failed `/ice` request that never answered, a signaling socket stuck connecting, or a browser error while building the peer connection all left the status line frozen with no alert and no retry. Each one now ends in a message with a retry button; a browser without WebRTC gets its own message.
- The ICE list gets 6 seconds instead of 2.5. Measured on the free hosting plan: the first `/ice` request after the server's cache expired took 2.78 s, so the old cut-off dropped the relay and left that device with plain STUN — which cannot cross two separate networks. Measured with a 5.5 s `/ice`: the transfer still starts 8.1 s after joining, well inside the connection window.
- A signaling socket that stays in `CONNECTING` for 12 seconds is closed and reported as a failed signaling connection.

## 1.0.1 — 2026-12-02

- A failed connection now says what ICE found: the routes this browser gathered and the error codes, with a message for a relay that refused the request, one that never answered, and one that was found but still did not connect. The old message told everyone to try a mobile hotspot.
- The receiver no longer waits forever when the connection fails. Every ICE restart made it answer again, and each answer pushed its give-up time further out, so the sender offered a retry while the other screen still said "waiting for file". Both sides now give up at about the same time.
- One unusable ICE candidate no longer ends the transfer. It is logged and ICE carries on with the rest.
- More room to connect: the first attempt gets 20 seconds before the restart (was 11), the restart 25 (was 16), the hard stop 45 (was 30). A healthy network still connects in one or two seconds.
- `npm run failure-messages` checks the failure messages in a real browser, and `src/lib/routes.ts` builds them from ICE data (13 tests).

## 1.0.0 — 2026-11-19

- Final README: accurate commands, a recorded demo, and the testing story in `docs/testing.md`.
- `npm run demo`: records a real two-browser transfer into `docs/demo.gif`.
- Version 1.0.0 across `package.json`, the UI and the footer chip.

## 0.9.0 — 2026-11-18

- `npm run matrix`: the full flow on Chromium, Firefox and WebKit where the platform has WebRTC. Chromium passes end to end; Firefox and WebKit limitations are explicit, not hidden.
- `npm run a11y`: 23-point accessibility audit. 23/23; minimum contrast 4.73 light and 6.4 dark.

## 0.8.0 — 2026-11-17

- Terminal client: `npm run cli send <file>` / `receive <four words>` over `node-datachannel`.
- Same signaling, same transfer format, same SPAKE2 handshake and six-word fingerprint as the browser.
- Verified CLI↔CLI and CLI↔Chrome with matching hashes and fingerprints.

## 0.7.0 — 2026-11-16

- SPAKE2+ (RFC 9383) key derivation from the room code, with a hand-rolled P-256 and no runtime dependency.
- Six-word session fingerprint bound to both DTLS fingerprints; a tampering relay produces a visible mismatch.
- RFC 9383 test vectors pin the full chain byte for byte.

## 0.6.2 — 2026-11-16

- Interface rebuilt around paper, ink and one signal colour; light and dark are complete end to end.
- Live cable diagram, protocol terminal, reading hairline, reduced-motion variants.
- Missing assets answer 404 instead of the SPA shell.

## 0.6.0 — 2026-11-16

- Transfer tuning measured, not guessed: 64 KB chunks, 4 MB high-water mark, 1 MB threshold.
- `npm run bench` and `docs/benchmark.md`; the data channel is the bottleneck, not the code.

## 0.5.0 — 2026-11-15

- QR handoff with a built-in encoder; the room link lives in the URL hash.
- Installable PWA: manifest, icons, service worker, offline app shell.

## 0.4.0 — 2026-11-15

- Received bytes go to OPFS (memory fallback); resume after a dropped channel or a page reload, with the final hash still covering the whole file.

## 0.3.0 — 2026-11-14

- Text and clipboard sending; folders as a streaming ZIP.
- Multi-file sessions with a session total, ETA and completion state.

## 0.2.0 — 2026-11-13

- Cross-network transfers through a TURN relay, capped at 200 MB; direct transfers stay unlimited.
- Managed TURN credentials from Metered via `/ice`, cached for 10 minutes.

## 0.1.0 — 2026-11-12

- Direct browser-to-browser transfer over a WebRTC data channel.
- Four-word room code, SHA-256 integrity, a signaling server that relays only SDP/ICE.
- Deployed on Railway at `qqsp.ir`.
