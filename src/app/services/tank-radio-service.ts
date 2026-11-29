import { Injectable, OnDestroy, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { io, Socket } from 'socket.io-client';
import { environment } from '../../environments/environment';
import {
  AckOutcome,
  AckResult,
  Channel,
  CHANNELS,
  JoinResult,
  RadioConnectionStatus,
  RadioMessage,
} from '../interfaces/tank-radio.interface';

/** The feed runs forever, so only the most recent messages are kept. */
const MAX_MESSAGES = 200;
const EMIT_TIMEOUT_MS = 10_000;

/**
 * Socket.IO client for the Tank Radio feed.
 *
 * Not providedIn root on purpose: provide it in the page component so the socket
 * lives exactly as long as the page and is disconnected (with all listeners removed) on leave.
 */
@Injectable()
export class TankRadioService implements OnDestroy {
  // API_URL already ends in /demo-portal, so this is the /demo-portal/tank-radio namespace.
  private readonly url = `${environment.API_URL.replace(/\/+$/, '')}/tank-radio`;
  private socket: Socket | null = null;
  private everConnected = false;

  readonly status = signal<RadioConnectionStatus>('connecting');
  readonly messages = signal<RadioMessage[]>([]);
  readonly selectedChannels = signal<Channel[]>([...CHANNELS]);

  /** Emits each live `message` event (not history). */
  readonly incoming$ = new Subject<RadioMessage>();

  connect(): void {
    if (this.socket) return;
    const socket = io(this.url);
    this.socket = socket;

    socket.on('connect', this.onConnect);
    socket.on('disconnect', this.onDisconnect);
    socket.on('connect_error', this.onConnectError);
    socket.io.on('reconnect_attempt', this.onReconnectAttempt);
    socket.on('history', this.onHistory);
    socket.on('message', this.onMessage);
    socket.on('acknowledged', this.onAcknowledged);
  }

  disconnect(): void {
    const socket = this.socket;
    if (!socket) return;
    socket.off();
    socket.io.off('reconnect_attempt', this.onReconnectAttempt);
    socket.disconnect();
    this.socket = null;
  }

  ngOnDestroy(): void {
    this.disconnect();
    this.incoming$.complete();
  }

  /**
   * Switches channels on the server. The server answers with a fresh `history`, which refills the log.
   * Resolves to an error message, or null on success.
   */
  async setChannels(channels: Channel[]): Promise<string | null> {
    if (channels.length === 0) return 'Select at least one channel.';
    const ordered = CHANNELS.filter(c => channels.includes(c));
    const previous = this.selectedChannels();
    this.selectedChannels.set(ordered);

    // While offline, just remember the selection: the connect handler re-joins with it.
    if (!this.socket?.connected) return null;

    try {
      const res = await this.join(ordered);
      if (res.ok) {
        this.selectedChannels.set(CHANNELS.filter(c => res.channels.includes(c)));
        return null;
      }
      this.selectedChannels.set(previous);
      return res.error;
    } catch {
      this.selectedChannels.set(previous);
      return 'The radio did not answer. Try again.';
    }
  }

  async acknowledge(messageId: number): Promise<AckOutcome> {
    if (!this.socket?.connected) return 'failed';
    try {
      const res: AckResult = await this.socket.timeout(EMIT_TIMEOUT_MS).emitWithAck('acknowledge', { messageId });
      // Someone else being faster is still "done" for the user.
      if (res.ok || res.error === 'already_acknowledged') {
        this.markAcknowledged(messageId);
        return 'acknowledged';
      }
      return res.error === 'not_found' ? 'not_found' : 'failed';
    } catch {
      return 'failed';
    }
  }

  private join(channels: Channel[]): Promise<JoinResult> {
    const payload = channels.length === CHANNELS.length ? 'all' : channels;
    return this.socket!.timeout(EMIT_TIMEOUT_MS).emitWithAck('join', { channels: payload });
  }

  private markAcknowledged(messageId: number): void {
    this.messages.update(list => list.map(m => (m.id === messageId && !m.acknowledged ? { ...m, acknowledged: true } : m)));
  }

  // ---- Socket handlers (arrow functions so they can be removed by reference) ----

  private onConnect = () => {
    this.everConnected = true;
    this.status.set('connected');
    // On every (re)connect the server joins us to all channels again, so restore a narrower selection.
    const selected = this.selectedChannels();
    if (selected.length !== CHANNELS.length) {
      this.join(selected)
        .then(res => {
          if (!res.ok) this.selectedChannels.set([...CHANNELS]);
        })
        .catch(() => this.selectedChannels.set([...CHANNELS]));
    }
  };

  private onDisconnect = (reason: Socket.DisconnectReason) => {
    if (reason === 'io client disconnect') return;
    this.status.set('reconnecting');
    // The server closing the socket on purpose does not auto-reconnect.
    if (reason === 'io server disconnect') this.socket?.connect();
  };

  // Until the first successful connect this is most likely the Render cold start.
  private onConnectError = () => this.status.set(this.everConnected ? 'reconnecting' : 'connecting');
  private onReconnectAttempt = () => this.status.set(this.everConnected ? 'reconnecting' : 'connecting');

  /** `history` replaces the log; it does not append. */
  private onHistory = (messages: RadioMessage[]) => {
    const sorted = [...(messages ?? [])].sort((a, b) => a.id - b.id);
    this.messages.set(sorted.slice(-MAX_MESSAGES));
  };

  private onMessage = (message: RadioMessage) => {
    let added = false;
    this.messages.update(list => {
      if (list.some(m => m.id === message.id)) return list;
      added = true;
      const next = [...list, message];
      if (list.length > 0 && list[list.length - 1].id > message.id) next.sort((a, b) => a.id - b.id);
      return next.slice(-MAX_MESSAGES);
    });
    if (added) this.incoming$.next(message);
  };

  private onAcknowledged = ({ messageId }: { messageId: number; }) => this.markAcknowledged(messageId);
}
