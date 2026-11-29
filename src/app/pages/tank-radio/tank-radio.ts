import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { TankRadioService } from '../../services/tank-radio-service';
import { Channel, CHANNEL_INFO, CHANNELS, RadioMessage } from '../../interfaces/tank-radio.interface';
import { RadioStatic } from './radio-static';

type LogRow =
  | { kind: 'divider'; key: string; title: string; }
  | { kind: 'message'; key: string; message: RadioMessage; };

/** Units that get their own colour; anything else falls back to a neutral one. */
const KNOWN_UNITS = new Set(['badger', 'cobra', 'hammer', 'thunder', 'fox']);
/** How close to the bottom (px) still counts as "at the bottom" for auto-scroll. */
const STICK_THRESHOLD_PX = 48;

@Component({
  selector: 'app-tank-radio',
  imports: [DatePipe, MatButtonModule, MatIconModule, MatSnackBarModule],
  providers: [TankRadioService],
  templateUrl: './tank-radio.html',
  styleUrl: './tank-radio.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TankRadioComponent implements OnInit {
  private readonly radio = inject(TankRadioService);
  private readonly snackBar = inject(MatSnackBar);
  private readonly destroyRef = inject(DestroyRef);

  readonly channels = CHANNELS;
  readonly channelInfo = CHANNEL_INFO;

  readonly status = this.radio.status;
  readonly messages = this.radio.messages;
  readonly selectedChannels = this.radio.selectedChannels;

  readonly pendingAcks = signal<ReadonlySet<number>>(new Set());
  readonly soundOn = signal(false);
  readonly showJumpToLatest = signal(false);
  /** Live messages that arrived while the user was scrolled up. */
  readonly newWhileAway = signal(0);
  /** Message briefly highlighted after jumping to it. */
  readonly highlightedId = signal<number | null>(null);

  /** Messages for HQ that still wait for an acknowledgement, oldest first. */
  readonly awaitingAck = computed(() => this.messages().filter(m => m.requiresAck && !m.acknowledged));

  readonly channelCounts = computed(() => {
    const counts: Record<Channel, number> = { intercom: 0, platoon: 0, company: 0, artillery: 0 };
    for (const m of this.messages()) counts[m.channel] = (counts[m.channel] ?? 0) + 1;
    return counts;
  });

  readonly currentScenario = computed(() => {
    const list = this.messages();
    return list.length ? list[list.length - 1].scenario?.title ?? null : null;
  });
  /** Typewriter state for the newest live message. */
  readonly typing = signal<{ id: number; shown: number; } | null>(null);

  readonly rows = computed<LogRow[]>(() => {
    const rows: LogRow[] = [];
    let previousScenario: string | undefined;
    for (const message of this.messages()) {
      if (message.scenario?.id !== previousScenario) {
        rows.push({ kind: 'divider', key: `d-${message.id}`, title: message.scenario?.title ?? 'Unknown scenario' });
        previousScenario = message.scenario?.id;
      }
      rows.push({ kind: 'message', key: `m-${message.id}`, message });
    }
    return rows;
  });

  private readonly log = viewChild<ElementRef<HTMLElement>>('log');
  private stickToBottom = true;
  private readonly staticSound = new RadioStatic();
  private typingTimer: ReturnType<typeof setInterval> | null = null;
  private readonly reducedMotion =
    typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  constructor() {
    // Keep the log pinned to the newest message, unless the user scrolled up to read.
    afterRenderEffect(() => {
      this.rows();
      this.typing();
      const el = this.log()?.nativeElement;
      if (el && this.stickToBottom) el.scrollTop = el.scrollHeight;
    });

    this.destroyRef.onDestroy(() => {
      this.stopTyping();
      this.staticSound.dispose();
    });
  }

  ngOnInit(): void {
    this.radio.incoming$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(message => {
      if (this.soundOn()) this.staticSound.play();
      if (!this.stickToBottom) this.newWhileAway.update(n => n + 1);
      this.startTyping(message);
    });
    this.radio.connect();
  }

  // ---- Channels ----

  isSelected(channel: Channel): boolean {
    return this.selectedChannels().includes(channel);
  }

  /** The last selected channel can't be turned off: the server rejects an empty list. */
  isLastSelected(channel: Channel): boolean {
    const selected = this.selectedChannels();
    return selected.length === 1 && selected[0] === channel;
  }

  async toggleChannel(channel: Channel): Promise<void> {
    const selected = this.selectedChannels();
    const next = selected.includes(channel) ? selected.filter(c => c !== channel) : [...selected, channel];
    if (next.length === 0) return;
    await this.applyChannels(next);
  }

  async selectAllChannels(): Promise<void> {
    if (this.selectedChannels().length === CHANNELS.length) return;
    await this.applyChannels([...CHANNELS]);
  }

  private async applyChannels(channels: Channel[]): Promise<void> {
    this.stickToBottom = true;
    const error = await this.radio.setChannels(channels);
    if (error) this.snackBar.open(`Could not switch channels: ${error}`, 'Close', { panelClass: ['snackbar-error'], duration: 8000 });
  }

  // ---- Acknowledge ----

  async acknowledge(message: RadioMessage): Promise<void> {
    if (this.pendingAcks().has(message.id)) return;
    this.pendingAcks.update(set => new Set(set).add(message.id));
    const outcome = await this.radio.acknowledge(message.id);
    this.pendingAcks.update(set => {
      const next = new Set(set);
      next.delete(message.id);
      return next;
    });
    if (outcome === 'not_found') {
      this.snackBar.open('That message is too old to acknowledge now.', 'Close', { duration: 6000 });
    } else if (outcome === 'failed') {
      this.snackBar.open('Acknowledge failed. Check the connection and try again.', 'Close', { panelClass: ['snackbar-error'], duration: 8000 });
    }
  }

  // ---- Log scrolling ----

  onLogScroll(): void {
    const el = this.log()?.nativeElement;
    if (!el) return;
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < STICK_THRESHOLD_PX;
    this.stickToBottom = atBottom;
    this.showJumpToLatest.set(!atBottom);
    if (atBottom) this.newWhileAway.set(0);
  }

  jumpToLatest(): void {
    const el = this.log()?.nativeElement;
    if (!el) return;
    this.stickToBottom = true;
    this.showJumpToLatest.set(false);
    this.newWhileAway.set(0);
    el.scrollTo({ top: el.scrollHeight, behavior: this.reducedMotion ? 'auto' : 'smooth' });
  }

  /** Scrolls the log to one message and flashes it, e.g. from the "Waiting for you" list. */
  scrollToMessage(id: number): void {
    const el = this.log()?.nativeElement.querySelector<HTMLElement>(`#radio-msg-${id}`);
    if (!el) return;
    this.stickToBottom = false;
    el.scrollIntoView({ block: 'center', behavior: this.reducedMotion ? 'auto' : 'smooth' });
    this.highlightedId.set(id);
    setTimeout(() => {
      if (this.highlightedId() === id) this.highlightedId.set(null);
    }, 1600);
  }

  // ---- Sound ----

  toggleSound(): void {
    const on = !this.soundOn();
    if (on) this.staticSound.enable();
    this.soundOn.set(on);
  }

  // ---- Display helpers ----

  unitClass(callsign: string | undefined): string {
    const unit = (callsign ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
    return KNOWN_UNITS.has(unit) ? `unit-${unit}` : 'unit-other';
  }

  displayText(message: RadioMessage): string {
    const typing = this.typing();
    return typing && typing.id === message.id ? message.text.slice(0, typing.shown) : message.text;
  }

  private startTyping(message: RadioMessage): void {
    this.stopTyping();
    if (this.reducedMotion || !message.text) return;
    this.typing.set({ id: message.id, shown: 0 });
    this.typingTimer = setInterval(() => {
      const current = this.typing();
      if (!current || current.shown >= message.text.length) {
        this.stopTyping();
        return;
      }
      this.typing.set({ id: message.id, shown: Math.min(message.text.length, current.shown + 2) });
    }, 20);
  }

  private stopTyping(): void {
    if (this.typingTimer) clearInterval(this.typingTimer);
    this.typingTimer = null;
    this.typing.set(null);
  }
}
