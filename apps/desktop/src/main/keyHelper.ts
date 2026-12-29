import { spawn, type ChildProcessWithoutNullStreams } from 'child_process';
import { existsSync } from 'fs';
import { dirname, join } from 'path';
import { createInterface } from 'readline';
import { app } from 'electron';
import { codeOfHelperKey, helperKeyOf, reservationOf } from '@echo/shared';

const MAX_FAILURES = 3;
const RESTART_DELAY_MS = 1000;
const STABLE_AFTER_MS = 60_000;

interface Listener {
  onKey: (code: string, isDown: boolean) => void;
  /** The combination Windows keeps for Echo was pressed. */
  onReservedKey: () => void;
  onReservedChange: (isReserved: boolean) => void;
  /** Keys may have been released unseen. */
  onInterrupted: () => void;
  /** The helper cannot run on this computer. */
  onUnavailable: () => void;
}

const helperPath = (): string =>
  app.isPackaged
    ? join(dirname(app.getPath('exe')), 'EchoKeys.exe')
    : join(app.getAppPath(), '../keys/bin/publish/EchoKeys.exe');

/**
 * Runs EchoKeys.exe, a small separate program that says when an assigned key goes down or up
 * without taking it from the active program. It only runs while there is a key to watch.
 */
export class KeyHelper {
  private process: ChildProcessWithoutNullStreams | null = null;
  private keys = '';
  private reservation = '';
  private hasReserved = false;
  private failures = 0;
  private restartTimer: NodeJS.Timeout | undefined;
  private isUsable = process.platform === 'win32' && existsSync(helperPath());

  constructor(private readonly listener: Listener) {
    app.on('will-quit', () => this.stop());
  }

  get isAvailable(): boolean {
    return this.isUsable;
  }

  watch(codes: Iterable<string>): void {
    const keys = [...codes].map(helperKeyOf).filter((key) => key !== null);
    this.keys = keys.join(' ');
    this.update();
  }

  /**
   * Asks Windows to keep a combination for Echo, so that opening Echo may take the keyboard from
   * a game. Null gives it back.
   */
  reserve(combo: string | null): void {
    const reservation = (combo && reservationOf(combo)) ?? '';
    if (reservation === this.reservation) return;
    this.reservation = reservation;
    this.setReserved(false);
    this.update();
  }

  /** While a new key is being chosen, or the computer is locked. */
  pause(): void {
    this.reserve(null);
    this.watch([]);
  }

  private update(): void {
    if (!this.keys && !this.reservation) this.stop();
    else if (this.process) this.sendKeys();
    else if (this.isUsable) this.start();
  }

  private setReserved(isReserved: boolean): void {
    if (this.hasReserved === isReserved) return;
    this.hasReserved = isReserved;
    this.listener.onReservedChange(isReserved);
  }

  private stop(): void {
    clearTimeout(this.restartTimer);
    const helper = this.process;
    this.process = null;
    // The helper ends by itself once nobody can write to it any more.
    helper?.stdin.end();
  }

  private sendKeys(): void {
    this.process?.stdin.write(`watch ${this.keys}\nreserve ${this.reservation}\n`);
  }

  private start(): void {
    clearTimeout(this.restartTimer);
    const helper = spawn(helperPath(), [], { windowsHide: true });
    const startedAt = Date.now();
    this.process = helper;

    let hasEnded = false;
    const handleEnd = (reason: unknown): void => {
      if (hasEnded) return;
      hasEnded = true;
      if (this.process !== helper) return;
      this.process = null;
      console.warn('[Echo Keys] The key helper ended:', reason);
      this.setReserved(false);
      this.listener.onInterrupted();
      this.failures = Date.now() - startedAt > STABLE_AFTER_MS ? 1 : this.failures + 1;
      if (this.failures < MAX_FAILURES) {
        this.restartTimer = setTimeout(() => this.start(), RESTART_DELAY_MS);
        return;
      }
      this.isUsable = false;
      this.listener.onUnavailable();
    };
    helper.on('error', handleEnd);
    helper.on('exit', handleEnd);
    // Writing to a helper that has just ended fails here; its end is handled above.
    helper.stdin.on('error', () => undefined);

    createInterface({ input: helper.stdout }).on('line', (line) => {
      if (this.process !== helper) return;
      if (line === 'o') return this.listener.onReservedKey();
      if (line.startsWith('reserved ')) return this.setReserved(line === 'reserved 1');
      const match = /^([du]) (m?\d+)$/.exec(line);
      const code = match?.[2] ? codeOfHelperKey(match[2]) : null;
      if (code) this.listener.onKey(code, match?.[1] === 'd');
    });
    this.sendKeys();
  }
}
