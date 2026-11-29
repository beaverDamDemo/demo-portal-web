import { TestBed } from '@angular/core/testing';
import { TankRadioService } from './tank-radio-service';
import { CHANNELS, RadioMessage } from '../interfaces/tank-radio.interface';

function msg(id: number, overrides: Partial<RadioMessage> = {}): RadioMessage {
  return {
    id,
    timestamp: new Date(2026, 0, 1, 12, 0, id).toISOString(),
    scenario: { id: 'hill-312', title: 'Hill 312' },
    channel: 'platoon',
    from: { callsign: 'Badger 2', role: 'Tank commander' },
    to: 'Badger 1',
    priority: 'routine',
    text: `Message ${id}`,
    requiresAck: false,
    acknowledged: false,
    source: 'script',
    ...overrides,
  };
}

/** Minimal stand-in for a connected Socket.IO socket. */
function fakeSocket(joinReply: unknown = { ok: true, channels: ['intercom'] }) {
  const emitWithAck = jasmine.createSpy('emitWithAck').and.callFake((event: string) =>
    Promise.resolve(event === 'join' ? joinReply : { ok: true }));
  return {
    connected: true,
    emitWithAck,
    timeout: () => ({ emitWithAck }),
    off: () => { },
    disconnect: () => { },
    io: { off: () => { } },
  };
}

describe('TankRadioService', () => {
  let service: TankRadioService;
  // Socket handlers are private; reach them the same way Socket.IO would call them.
  let handlers: any;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [TankRadioService] });
    service = TestBed.inject(TankRadioService);
    handlers = service as any;
  });

  it('replaces the log with history instead of appending', () => {
    handlers.onHistory([msg(1), msg(2)]);
    handlers.onHistory([msg(5)]);
    expect(service.messages().map(m => m.id)).toEqual([5]);
  });

  it('dedupes live messages by id and keeps them sorted', () => {
    handlers.onHistory([msg(1), msg(3)]);
    handlers.onMessage(msg(3));
    handlers.onMessage(msg(2));
    handlers.onMessage(msg(4));
    expect(service.messages().map(m => m.id)).toEqual([1, 2, 3, 4]);
  });

  it('only emits incoming$ for messages that were actually added', () => {
    const seen: number[] = [];
    service.incoming$.subscribe(m => seen.push(m.id));
    handlers.onMessage(msg(1));
    handlers.onMessage(msg(1));
    expect(seen).toEqual([1]);
  });

  it('keeps the log bounded to the last 200 messages', () => {
    for (let id = 1; id <= 250; id++) handlers.onMessage(msg(id));
    const ids = service.messages().map(m => m.id);
    expect(ids.length).toBe(200);
    expect(ids[0]).toBe(51);
    expect(ids[199]).toBe(250);
  });

  it('marks a message acknowledged in place on the acknowledged event', () => {
    handlers.onHistory([msg(1, { requiresAck: true }), msg(2)]);
    handlers.onAcknowledged({ messageId: 1 });
    expect(service.messages()[0].acknowledged).toBeTrue();
    expect(service.messages()[1].acknowledged).toBeFalse();
  });

  it('treats already_acknowledged as done', async () => {
    const socket = fakeSocket();
    socket.emitWithAck.and.resolveTo({ ok: false, error: 'already_acknowledged' });
    handlers.socket = socket;
    handlers.onHistory([msg(7, { requiresAck: true })]);

    expect(await service.acknowledge(7)).toBe('acknowledged');
    expect(service.messages()[0].acknowledged).toBeTrue();
  });

  it('re-joins the selected subset after a reconnect', async () => {
    const socket = fakeSocket({ ok: true, channels: ['intercom'] });
    handlers.socket = socket;
    await service.setChannels(['intercom']);
    socket.emitWithAck.calls.reset();

    handlers.onConnect();
    expect(service.status()).toBe('connected');
    expect(socket.emitWithAck).toHaveBeenCalledWith('join', { channels: ['intercom'] });
  });

  it('does not re-join when all channels are selected', () => {
    const socket = fakeSocket();
    handlers.socket = socket;
    handlers.onConnect();
    expect(socket.emitWithAck).not.toHaveBeenCalled();
    expect(service.selectedChannels()).toEqual(CHANNELS);
  });

  it('refuses an empty channel selection', async () => {
    expect(await service.setChannels([])).not.toBeNull();
    expect(service.selectedChannels()).toEqual(CHANNELS);
  });

  it('stays "connecting" until the first connect, then reports "reconnecting"', () => {
    handlers.onConnectError();
    expect(service.status()).toBe('connecting');
    handlers.socket = fakeSocket();
    handlers.onConnect();
    handlers.onDisconnect('transport close');
    expect(service.status()).toBe('reconnecting');
  });
});
