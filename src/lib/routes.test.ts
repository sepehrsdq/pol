import { describe, expect, it } from 'vitest';
import { describeIceErrors, explainConnectionFailure, routeFacts, type IceError } from './routes';

// Every error list below is what Chrome actually reported for that case
// (captured with probe-errortext and probe-stun against the live relay), so
// the wording is pinned to real browser output rather than to what the error
// texts appear to say.
const METERED = 'standard.relay.metered.ca';

const LOOKUP: IceError = { code: 701, text: 'STUN host lookup received error.', url: `stun:${METERED}:80` };
const LOOKUP_TURN: IceError = {
  code: 701,
  text: 'TURN host lookup received error.',
  url: `turn:${METERED}:80?transport=udp`,
};
const REJECTED: IceError = {
  code: 400,
  text: 'TURN allocate error.',
  url: `turn:${METERED}:80?transport=udp`,
};
const BLOCKED: IceError = {
  code: 701,
  text: 'Failed to establish connection',
  url: `turn:${METERED}:443?transport=tcp`,
};

/** Chrome's full report for a wrong TURN password: the IPv6 lookup fails, IPv4 refuses. */
const WRONG_PASSWORD = [LOOKUP, LOOKUP_TURN, REJECTED];
/** A relay that never answered: only timeouts, no allocation was ever refused. */
const NO_ANSWER = [LOOKUP, LOOKUP_TURN, BLOCKED];

describe('routeFacts', () => {
  it('sees a relay that answered', () => {
    expect(
      routeFacts({ candidates: ['host', 'srflx', 'relay'], iceErrors: [BLOCKED], hasTurn: true }),
    ).toEqual({ host: true, publicAddress: true, relay: true, relayUnreachable: false });
  });

  it('flags a relay that was refused and gave no candidate', () => {
    expect(routeFacts({ candidates: ['host'], iceErrors: WRONG_PASSWORD, hasTurn: true }).relayUnreachable).toBe(true);
  });

  it('flags a relay that never answered', () => {
    expect(routeFacts({ candidates: [], iceErrors: NO_ANSWER, hasTurn: true }).relayUnreachable).toBe(true);
  });

  it('does not blame the relay when TURN was never configured', () => {
    const stunOnly: IceError = { ...LOOKUP, url: 'stun:stun.l.google.com:19302' };
    expect(routeFacts({ candidates: ['host'], iceErrors: [stunOnly], hasTurn: false }).relayUnreachable).toBe(false);
  });

  it('ignores STUN errors: those are not relay failures', () => {
    const stunOnly: IceError = { ...LOOKUP, url: 'stun:stun.l.google.com:19302' };
    expect(routeFacts({ candidates: ['host'], iceErrors: [stunOnly], hasTurn: true }).relayUnreachable).toBe(false);
  });
});

describe('explainConnectionFailure', () => {
  it('a refused allocation is reported as refused', () => {
    const text = explainConnectionFailure({ candidates: [], iceErrors: WRONG_PASSWORD, hasTurn: true });
    expect(text).toContain('رد کرد');
    expect(text).not.toContain('در دسترس نیست');
  });

  it('a relay that only timed out is reported as unreachable', () => {
    const text = explainConnectionFailure({ candidates: [], iceErrors: NO_ANSWER, hasTurn: true });
    expect(text).toContain('در دسترس نیست');
    expect(text).not.toContain('رد کرد');
  });

  it('never blames DNS: "host lookup received error" is the IPv6 attempt, not a broken resolver', () => {
    // Measured: the same text appears for google, cloudflare and metered STUN
    // while all three still return a srflx candidate. Whatever else happened,
    // the message must not send the person after their DNS settings.
    const relayErrors: IceError[][] = [WRONG_PASSWORD, NO_ANSWER, [LOOKUP, LOOKUP_TURN]];
    for (const errors of relayErrors) {
      const text = explainConnectionFailure({ candidates: ['host'], iceErrors: errors, hasTurn: true });
      expect(text).not.toContain('DNS');
      expect(text).not.toContain('حل نشد');
    }
  });

  it('keeps the same-network hint only when no relay was ever offered', () => {
    const text = explainConnectionFailure({ candidates: ['host'], iceErrors: [], hasTurn: false });
    expect(text).toContain('فایروال');
  });

  it('with a relay candidate, points at VPN and at joining one network', () => {
    // The phone screenshot: "مسیرهای پیدا شده: محلی، عمومی، رله".
    const text = explainConnectionFailure({ candidates: ['host', 'srflx', 'relay'], iceErrors: [], hasTurn: true });
    expect(text).toContain('VPN');
    expect(text).toContain('یک وای‌فای');
    expect(text).not.toContain('هات‌اسپات');
  });

  it('says nothing was found at all', () => {
    expect(explainConnectionFailure({ candidates: [], iceErrors: [], hasTurn: true })).toContain('هیچ مسیری');
  });
});

describe('describeIceErrors', () => {
  it('lists each code once', () => {
    expect(describeIceErrors([LOOKUP, BLOCKED, REJECTED])).toBe('کدهای خطای مسیر: 701، 400');
  });

  it('is empty when ICE logged nothing', () => {
    expect(describeIceErrors([])).toBe('');
  });
});
