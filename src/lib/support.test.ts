import { describe, expect, it } from 'vitest';
import {
  missingWebRtcReport,
  peerConnectionCtor,
  type NavigatorLike,
  type PeerConnectionCtor,
} from './support';

const fakeCtor = (label: string): PeerConnectionCtor =>
  function FakePeerConnection() {
    throw new Error(label);
  } as unknown as PeerConnectionCtor;

const UA = {
  androidWebView:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/AP2A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
  androidFirefox: 'Mozilla/5.0 (Android 14; Mobile; rv:131.0) Gecko/131.0 Firefox/131.0',
  androidSamsung:
    'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
  iosChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/141.0.7390.94 Mobile/15E148 Safari/604.1',
  iosInApp:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  iosSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
  ipadDesktopMode:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  desktopChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
} satisfies Record<string, string>;

describe('peerConnectionCtor', () => {
  it('prefers the standard constructor when both it and a prefixed one exist', () => {
    const standard = fakeCtor('standard');
    const webkit = fakeCtor('webkit');
    expect(
      peerConnectionCtor({ RTCPeerConnection: standard, webkitRTCPeerConnection: webkit }),
    ).toBe(standard);
  });

  it('falls back to webkitRTCPeerConnection, then mozRTCPeerConnection', () => {
    const webkit = fakeCtor('webkit');
    const moz = fakeCtor('moz');
    expect(peerConnectionCtor({ webkitRTCPeerConnection: webkit, mozRTCPeerConnection: moz })).toBe(
      webkit,
    );
    expect(peerConnectionCtor({ mozRTCPeerConnection: moz })).toBe(moz);
  });

  it('returns null when nothing callable exists, including non-function placeholders', () => {
    expect(peerConnectionCtor({})).toBeNull();
    expect(peerConnectionCtor({ RTCPeerConnection: undefined })).toBeNull();
    // A privacy extension sometimes leaves a truthy non-function behind.
    expect(peerConnectionCtor({ RTCPeerConnection: {} as unknown })).toBeNull();
    expect(
      peerConnectionCtor({ RTCPeerConnection: 'disabled' as unknown, webkitRTCPeerConnection: null }),
    ).toBeNull();
  });
});

describe('missingWebRtcReport', () => {
  const report = (userAgent: string, extra: Partial<NavigatorLike> = {}) =>
    missingWebRtcReport({ userAgent, ...extra });

  it('names an Android in-app WebView and tells the person how to open real Chrome', () => {
    const out = report(UA.androidWebView);
    expect(out.meta).toBe('مرورگر: WebView · Android · داخل اپ');
    expect(out.message).toContain('WebRTC ندارد');
    expect(out.message).toContain('داخل مرورگر خودِ یک اپ');
    expect(out.message).toContain('نوار آدرس کروم');
  });

  it('treats Android Chrome as Chrome and points at extensions or another app shell', () => {
    const out = report(UA.androidChrome);
    expect(out.meta).toBe('مرورگر: Chrome 141 · Android');
    expect(out.message).toContain('کروم اندروید');
    expect(out.message).toContain('افزونه‌ها');
    expect(out.message).not.toContain('WebView');
  });

  it('labels Android WebView by its Version/ token even without a wv flag', () => {
    const out = report(
      'Mozilla/5.0 (Linux; Android 13; SM-A536B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/122.0.0.0 Mobile Safari/537.36',
    );
    expect(out.meta).toContain('WebView');
  });

  it('recognizes other Android browsers', () => {
    expect(report(UA.androidFirefox).meta).toBe('مرورگر: Firefox 131 · Android');
    expect(report(UA.androidSamsung).meta).toBe('مرورگر: Samsung Internet 27 · Android');
  });

  it('on iPhone Chrome sends the person to Safari and names Lockdown Mode', () => {
    const out = report(UA.iosChrome);
    expect(out.meta).toBe('مرورگر: Chrome 141 · iOS');
    expect(out.message).toContain('iOS 14.3');
    expect(out.message).toContain('سافاری');
    expect(out.message).toContain('Lockdown Mode');
  });

  it('on an iPhone in-app shell names the shell and still sends them to Safari', () => {
    const out = report(UA.iosInApp);
    expect(out.meta).toBe('مرورگر: مرورگر داخلی اپ · iOS');
    expect(out.message).toContain('سافاری');
    expect(out.message).not.toContain('WebView');
  });

  it('detects iPadOS even when its user agent says Macintosh', () => {
    const out = report(UA.ipadDesktopMode, { platform: 'MacIntel', maxTouchPoints: 5 });
    expect(out.meta).toBe('مرورگر: Safari 18 · iOS');
    expect(out.message).toContain('سافاری');
  });

  it('does not mistake a real desktop Safari for iPadOS', () => {
    const out = report(UA.ipadDesktopMode, { platform: 'MacIntel', maxTouchPoints: 0 });
    expect(out.meta).toBe('مرورگر: Safari 18 · دسکتاپ');
    expect(out.message).toContain('chrome://flags');
  });

  it('on desktop Chrome mentions extensions and chrome://flags', () => {
    const out = report(UA.desktopChrome);
    expect(out.meta).toBe('مرورگر: Chrome 141 · دسکتاپ');
    expect(out.message).toContain('WebRTC Control');
    expect(out.message).toContain('chrome://flags');
  });

  it('never includes the page URL or a query string', () => {
    const out = missingWebRtcReport({ userAgent: `${UA.androidChrome} ?apiKey=SECRET` });
    expect(out.message).not.toContain('SECRET');
    expect(out.meta).not.toContain('SECRET');
  });
});
