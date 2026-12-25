import { afterEach, describe, expect, it, vi } from 'vitest';
import { SignalClient } from './signal';

class FakeSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readyState = FakeSocket.CONNECTING;
  readonly sent: string[] = [];
  closed = false;

  constructor(readonly url: string) {
    super();
  }

  send(data: string): void {
    this.sent.push(data);
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.readyState = FakeSocket.CLOSED;
    this.dispatchEvent(new Event('close'));
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    this.dispatchEvent(new Event('open'));
  }
}

function installSocket(): { current: () => FakeSocket } {
  let instance: FakeSocket | null = null;
  vi.stubGlobal(
    'WebSocket',
    class extends FakeSocket {
      constructor(url: string) {
        super(url);
        instance = this;
      }
    },
  );
  return {
    current: () => {
      if (!instance) throw new Error('socket was not created');
      return instance;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('SignalClient', () => {
  it('gives up on a socket stuck in CONNECTING and reports the close once', async () => {
    const socket = installSocket();
    const onClose = vi.fn();
    new SignalClient('wss://example.test/signal', 'room', 'receiver', { onMessage: vi.fn(), onClose }, 25);

    expect(socket.current().closed).toBe(false);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(socket.current().closed).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('joins and keeps the socket when it opens before the deadline', async () => {
    const socket = installSocket();
    const onClose = vi.fn();
    new SignalClient('wss://example.test/signal', 'room', 'receiver', { onMessage: vi.fn(), onClose }, 25);

    socket.current().open();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(socket.current().closed).toBe(false);
    expect(onClose).not.toHaveBeenCalled();
    expect(socket.current().sent[0]).toContain('"t":"join"');
    expect(socket.current().sent[0]).toContain('"room":"room"');
  });
});
