/**
 * What this browser can do for the one API Pol cannot work without.
 *
 * `RTCPeerConnection` is missing in some in-app browsers, in Chrome on older
 * iOS, and when Lockdown Mode or a privacy extension blocks WebRTC. The
 * generic "use a normal browser" message sent a Chrome-on-phone user in a
 * circle, so this tells them which environment was detected and what to do
 * next in that environment. Pure, so the wording is unit-tested.
 */

export type PeerConnectionCtor = new (configuration?: RTCConfiguration) => RTCPeerConnection;

/** Just the globals we read, so node tests can pass a fake window. */
export interface SupportScope {
  RTCPeerConnection?: unknown;
  webkitRTCPeerConnection?: unknown;
  mozRTCPeerConnection?: unknown;
}

/**
 * The standard constructor, or a prefixed one older engines exposed. Callers
 * build through this instead of the bare global so those engines still work.
 */
export function peerConnectionCtor(
  scope: SupportScope = globalThis as unknown as SupportScope,
): PeerConnectionCtor | null {
  const names = ['RTCPeerConnection', 'webkitRTCPeerConnection', 'mozRTCPeerConnection'] as const;
  for (const name of names) {
    const candidate = scope[name];
    if (typeof candidate === 'function') return candidate as PeerConnectionCtor;
  }
  return null;
}

export interface NavigatorLike {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
}

export interface MissingWebRtcReport {
  /** The Persian sentence shown in the alert. */
  message: string;
  /** One muted diagnostic line: detected browser/OS, safe to screenshot. */
  meta: string;
}

type ClientOs = 'ios' | 'android' | 'desktop';

interface ClientEnv {
  os: ClientOs;
  /** e.g. "Chrome 141", "Safari 18", "WebView", "مرورگر داخلی اپ". */
  browser: string;
  /** True when the page runs inside another app's embedded browser. */
  inApp: boolean;
}

function versionOf(ua: string, token: RegExp): string | null {
  return ua.match(token)?.[1] ?? null;
}

function detectEnv(nav: NavigatorLike): ClientEnv {
  const ua = nav.userAgent ?? '';
  const touchMac = /Macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1;
  const ios = /iPhone|iPad|iPod/i.test(ua) || touchMac;
  const android = /Android/i.test(ua);

  if (ios) {
    const crios = versionOf(ua, /CriOS\/(\d+)/);
    const fxios = versionOf(ua, /FxiOS\/(\d+)/);
    const edgios = versionOf(ua, /EdgiOS\/(\d+)/);
    const opios = versionOf(ua, /(?:OPiOS|OPT)\/(\d+)/);
    const safari = /Version\//.test(ua) ? versionOf(ua, /Version\/(\d+)/) : null;
    if (crios) return { os: 'ios', browser: `Chrome ${crios}`, inApp: false };
    if (fxios) return { os: 'ios', browser: `Firefox ${fxios}`, inApp: false };
    if (edgios) return { os: 'ios', browser: `Edge ${edgios}`, inApp: false };
    if (opios) return { os: 'ios', browser: `Opera ${opios}`, inApp: false };
    if (safari) return { os: 'ios', browser: `Safari ${safari}`, inApp: false };
    return { os: 'ios', browser: 'مرورگر داخلی اپ', inApp: true };
  }

  if (android) {
    // Android WebView and most in-app browsers add "; wv)" and a "Version/4.0"
    // token to an otherwise Chrome-looking user agent.
    const inApp = /;\s*wv\b|\bVersion\/[\d.]+/i.test(ua);
    if (inApp) return { os: 'android', browser: 'WebView', inApp: true };
    const samsung = versionOf(ua, /SamsungBrowser\/(\d+)/);
    if (samsung) return { os: 'android', browser: `Samsung Internet ${samsung}`, inApp: false };
    const firefox = versionOf(ua, /Firefox\/(\d+)/);
    if (firefox) return { os: 'android', browser: `Firefox ${firefox}`, inApp: false };
    const edge = versionOf(ua, /EdgA\/(\d+)/);
    if (edge) return { os: 'android', browser: `Edge ${edge}`, inApp: false };
    const opera = versionOf(ua, /OPR\/(\d+)/);
    if (opera) return { os: 'android', browser: `Opera ${opera}`, inApp: false };
    const chrome = versionOf(ua, /Chrome\/(\d+)/);
    if (chrome) return { os: 'android', browser: `Chrome ${chrome}`, inApp: false };
    return { os: 'android', browser: 'مرورگر ناشناس', inApp: false };
  }

  const edge = versionOf(ua, /Edg\/(\d+)/);
  if (edge) return { os: 'desktop', browser: `Edge ${edge}`, inApp: false };
  const firefox = versionOf(ua, /Firefox\/(\d+)/);
  if (firefox) return { os: 'desktop', browser: `Firefox ${firefox}`, inApp: false };
  const chrome = versionOf(ua, /Chrome\/(\d+)/);
  if (chrome) return { os: 'desktop', browser: `Chrome ${chrome}`, inApp: false };
  const safari = versionOf(ua, /Version\/(\d+)[\d.]* Safari\//);
  if (safari) return { os: 'desktop', browser: `Safari ${safari}`, inApp: false };
  return { os: 'desktop', browser: 'مرورگر ناشناس', inApp: false };
}

/**
 * Advice for a tab where RTCPeerConnection is absent. Each branch names the
 * next step a person on that device can actually take.
 */
function adviceFor(env: ClientEnv): string {
  if (env.os === 'ios') {
    return (
      'روی آیفون WebRTC در کروم و اپ‌های داخلی فقط از iOS 14.3 به بعد باز است. ' +
      'همین آدرس را در سافاری باز کن؛ اگر در سافاری هم همین پیام آمد، ' +
      'حالت قفل‌شدن (Lockdown Mode) را در تنظیمات ← حریم خصوصی و امنیت خاموش کن یا این سایت را از آن مستثنی کن.'
    );
  }
  if (env.os === 'android') {
    if (env.inApp) {
      return (
        'این صفحه داخل مرورگر خودِ یک اپ باز شده، نه کروم. ' +
        'منوی همان اپ را بزن و «باز کردن در مرورگر» را انتخاب کن، ' +
        'یا همین آدرس را مستقیم در نوار آدرس کروم بنویس.'
      );
    }
    return (
      'در کروم اندروید WebRTC معمولاً فعال است؛ اول همین آدرس را مستقیم از نوار آدرس کروم باز کن (نه از داخل اپ). ' +
      'اگر باز هم این پیام آمد، افزونه‌ها یا ابزارهای حریم خصوصی‌ای را که WebRTC را می‌بندند خاموش کن.'
    );
  }
  return (
    'اگر افزونه‌ای مثل WebRTC Control نصب است خاموشش کن؛ ' +
    'در کروم گزینهٔ مربوط به WebRTC را در chrome://flags چک کن یا با کروم، فایرفاکس یا سافاری معمولی بازش کن.'
  );
}

/** The alert message and its diagnostic line when the WebRTC API is absent. */
export function missingWebRtcReport(nav: NavigatorLike): MissingWebRtcReport {
  const env = detectEnv(nav);
  const osLabel = env.os === 'ios' ? 'iOS' : env.os === 'android' ? 'Android' : 'دسکتاپ';
  const parts = [env.browser, osLabel];
  if (env.inApp && env.browser !== 'مرورگر داخلی اپ') parts.push('داخل اپ');
  const intro = 'این مرورگر WebRTC ندارد یا دسترسی‌اش بسته است. ';
  return {
    message: `${intro}${adviceFor(env)}`,
    meta: `مرورگر: ${parts.join(' · ')}`,
  };
}
