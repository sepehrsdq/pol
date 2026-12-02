/**
 * Explain why two browsers failed to reach each other, from what ICE reported.
 *
 * The browser only says "failed"; these helpers turn what it gathered and the
 * errors it logged into a sentence the person can act on. Pure: no DOM, no
 * network, so the wording is unit-tested.
 */

/** One `icecandidateerror`, kept structured so the wording never re-parses strings. */
export interface IceError {
  code: number;
  /** Browser text, e.g. "TURN allocate error." or "Failed to establish connection". */
  text: string;
  /** The ICE server URL the error is about, when the browser gives one. */
  url: string;
}

export interface RouteReport {
  /** Candidate types this browser gathered: host, srflx, relay, prflx. */
  candidates: readonly string[];
  /** Every `icecandidateerror` of this peer connection. */
  iceErrors: readonly IceError[];
  /** A TURN server was in the ICE list for this session. */
  hasTurn: boolean;
}

/** What this browser could actually get. */
export interface RouteFacts {
  host: boolean;
  publicAddress: boolean;
  relay: boolean;
  /** TURN was configured, a TURN attempt errored, and no relay candidate came. */
  relayUnreachable: boolean;
}

function isRelayError(error: IceError): boolean {
  // A "stun:" entry with the relay's hostname is the lookup for the TURN
  // server itself; it says nothing about whether TURN allocated.
  return /^turns?:/i.test(error.url.trim());
}

/**
 * The relay answered and refused the allocation: wrong or expired credentials
 * (400/401/438) or a server-side problem (5xx).
 *
 * 701 is deliberately not treated as a cause. Chrome logs
 * "701 STUN host lookup received error" for the IPv6 attempt on every network
 * without IPv6, even when the name resolves on IPv4 and the server then
 * works: measured for google, cloudflare and metered STUN, all of which still
 * returned a srflx candidate. So 701 only means "no answer from that attempt".
 */
function isAllocateRejection(error: IceError): boolean {
  return error.code >= 400 && error.code < 600;
}

export function routeFacts(report: RouteReport): RouteFacts {
  const relay = report.candidates.includes('relay');
  const relayErrors = report.iceErrors.filter(isRelayError);
  return {
    host: report.candidates.includes('host'),
    publicAddress: report.candidates.includes('srflx'),
    relay,
    relayUnreachable: report.hasTurn && !relay && relayErrors.length > 0,
  };
}

/** Short technical line under the message, for the person and for bug reports. */
export function describeIceErrors(iceErrors: readonly IceError[]): string {
  const codes = [...new Set(iceErrors.map((error) => String(error.code)))];
  return codes.length > 0 ? `کدهای خطای مسیر: ${codes.join('، ')}` : '';
}

/**
 * One actionable sentence, built only from what this browser saw.
 */
export function explainConnectionFailure(report: RouteReport): string {
  const facts = routeFacts(report);

  if (facts.relayUnreachable) {
    const rejected = report.iceErrors.some((error) => isRelayError(error) && isAllocateRejection(error));
    if (rejected) {
      return 'سرور رله درخواست این شبکه را رد کرد. اگر VPN یا فیلترشکن روشن است خاموشش کن یا شبکه را عوض کن و دوباره بزن.';
    }
    return 'سرور رله از این شبکه در دسترس نیست. اگر VPN یا فیلترشکن روشن است خاموشش کن یا شبکه را عوض کن؛ بدون رله، دستگاه‌های پشت شبکه‌های سخت به هم نمی‌رسند.';
  }
  if (!facts.host && !facts.publicAddress && !facts.relay) {
    return 'مرورگر هیچ مسیری برای اتصال پیدا نکرد. اگر فایروال یا آنتی‌ویروس جلوی مرورگر را گرفته، اجازه‌اش بده و دوباره تلاش کن.';
  }
  if (!facts.publicAddress && !facts.relay) {
    if (facts.host && !report.hasTurn) {
      return 'دو دستگاه روی یک شبکه دیده شدند، ولی به هم نرسیدند. فایروال ویندوز یا جداسازی کلاینت در روتر معمولاً همین کار را می‌کند.';
    }
    return 'این شبکه راهی به بیرون پیدا نکرد. اتصال اینترنت یا اجازهٔ شبکه به مرورگر را چک کن.';
  }
  if (facts.relay) {
    // This side did get a relay, so the missing link is between the two
    // networks. A relay on both ends still fails when one side sits behind a
    // VPN or a carrier NAT the relay cannot punch; saying "try without the
    // VPN, or share one network" is advice, not a diagnosis.
    return 'از این طرف مسیر رله پیدا شد، ولی دستگاه‌ها به هم نرسیدند. اگر روی یکی از دو دستگاه VPN یا فیلترشکن روشن است، خاموشش کنید و دوباره بزن؛ یا هر دو را به یک وای‌فای وصل کنید تا مسیر مستقیم باز شود.';
  }
  return 'دو دستگاه به هم نرسیدند. اگر VPN یا فیلترشکن روشن است خاموشش کن، یا شبکه را عوض کن و دوباره بزن.';
}
