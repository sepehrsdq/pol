# Testing

Five checks, each with a different job. None of them weakens an assertion to make a run pass; where a platform cannot run a test, the result says so.

## `npm test` — logic and server

159 tests in vitest: word codes, size formatting, SHA-256, CRC-32, ZIP, QR encode/decode (with a real decoder), the OPFS store, ICE/Metered credentials, the ICE fetch deadline, signaling socket timeouts, room behaviour, transfer tuning, P-256, SPAKE2+ against the RFC 9383 vectors, the session fingerprint, browser-support detection, the speed meter, and the connection-failure wording.

## `npm run e2e` — the real flow in Chrome

Builds the client, starts the signaling server on 8797, launches the installed Chrome headless over CDP, and drives two tabs: three files, a text snippet, a folder as ZIP, a 96 MB transfer cut mid-flight and resumed, a 64 MB transfer cut, the receiver page reloaded, and the six security words compared on both sides. Exits non-zero on any mismatch. `--no-build` reuses `dist/`, `--size`/`--sizes` change the payloads, `E2E_CHROME` points at another Chrome.

## `npm run matrix` — other engines

The same core flow (code → connect → 1 MB file → hash → six words) through playwright. Start a signaling server on 8899 first: `PORT=8899 node server/signal.mjs` (macOS/Linux) or `$env:PORT=8899; node server/signal.mjs` (PowerShell). `POL_HOST` and `POL_SIGNAL_PORT` override the default `[::1]:8899`.

On this Windows machine the honest result is:

```
✓ chromium  size ok, fingerprint ok, console errors: 0
◐ firefox   API surface verified — transfer e2e not runnable on this machine
⊘ webkit    skipped: no WebRTC in this platform's build
```

- **Chromium** passes end to end.
- **Firefox**: playwright's build here gathers zero ICE candidates even for a bare `RTCPeerConnection` with STUN, so the transfer cannot run. The matrix still verifies that `RTCPeerConnection`, `RTCDataChannel` and `RTCIceCandidate` exist — Pol only uses standardized APIs. A real Firefox transfer needs a macOS/Linux runner or a manually installed Firefox.
- **WebKit**: playwright's Windows build ships without WebRTC (`RTCPeerConnection` is undefined). Safari must be tested on macOS/iOS.

The matrix runs on `[::1]`, not `localhost`: a local dev gateway on the development machine owns `127.0.0.1:8899`, and Firefox resolves `localhost` there. That is an environment collision, not a Pol bug. In production nothing else shares the port.

## `npm run a11y` — the page

A 23-point audit executed against the live page with the signaling server on 8899 (same `POL_HOST`/`POL_SIGNAL_PORT` overrides): landmarks, a single `h1`, `lang`/`dir`, accessible names on every visible interactive element, a global `:focus-visible` rule, `aria-live` for status and code, `role=alert`, a progressbar with `valuenow`, reduced-motion showing everything in its final state, labels on every input, and measured contrast for four real element pairs in both themes against the effective (non-transparent) background.

Current result: 23/23; minimum contrast 4.73 in light and 6.4 in dark.

## `npm run failure-messages` — what a failed connection says

When two browsers cannot reach each other, the app names the cause it can prove. This check makes each cause happen in a real browser and reads the alert card as rendered. Start the signaling server on 8899 as for the matrix.

It runs three scenarios. A healthy transfer first, with the real ICE list. Then two failures, where the ICE list is replaced and the direct path is closed on both sides so the relay is the only way through: a relay whose name does not exist (nothing answers), and the live Metered relay asked with a made-up password (it answers and refuses).

A scenario passes only if both sides show an alert, it carries the route line and an error code, it names its own cause and none of the others, it does not blame DNS, and the two sides give up within six seconds of each other.

Two things this check exists to remember:

- **The receiver used to wait forever.** The sender restarts ICE once, which makes the receiver answer again; each answer re-armed the receiver's give-up clock. The sender offered a retry while the other screen still said it was waiting.
- **"Host lookup received error" is not a DNS failure.** Chrome logs it for the IPv6 attempt on every network without IPv6, even when the name resolves on IPv4 and the server then works. Measured for Google, Cloudflare and Metered STUN: all three log it and all three still return a public candidate. So the app never blames DNS.

The refused scenario needs the live relay, which is why this is not in CI.

## `npm run demo` — the README recording

Serves the app to two iframes on different origins (`127.0.0.1` and `localhost`), drives a real transfer, records the page, and encodes `docs/demo.gif`. Needs a normal ffmpeg with GIF support (`FFMPEG=/path/to/ffmpeg`, or `winget install Gyan.FFmpeg`, `brew install ffmpeg`, `apt install ffmpeg`); playwright's bundled ffmpeg is a cut-down build without `palettegen`.
