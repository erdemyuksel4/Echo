import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Heartbeat } from '../src/renderer/src/services/heartbeat';

describe('heartbeat', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('reports a connection that stops answering, once', () => {
    const onDead = vi.fn();
    const ping = vi.fn();
    new Heartbeat(ping, onDead).start();
    vi.advanceTimersByTime(24_000);
    expect(ping).toHaveBeenCalledTimes(1);
    expect(onDead).not.toHaveBeenCalled();
    vi.advanceTimersByTime(120_000);
    expect(onDead).toHaveBeenCalledTimes(1);
  });

  it('leaves a connection alone that answers late but in time', () => {
    const onDead = vi.fn();
    const heartbeat: Heartbeat = new Heartbeat(
      () => setTimeout(() => heartbeat.heard(), 9_000),
      onDead,
    );
    heartbeat.start();
    vi.advanceTimersByTime(300_000);
    expect(onDead).not.toHaveBeenCalled();
  });

  it('stays quiet after it was stopped while waiting for an answer', () => {
    const onDead = vi.fn();
    const heartbeat = new Heartbeat(vi.fn(), onDead);
    heartbeat.start();
    vi.advanceTimersByTime(16_000);
    heartbeat.stop();
    vi.advanceTimersByTime(120_000);
    expect(onDead).not.toHaveBeenCalled();
  });
});
