import { pino } from 'pino';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { repeatEvery } from '../../src/shared/repeat';

const INTERVAL = 60_000;

// A task whose runs end only when the test says so, to see what happens in between.
function controllableTask() {
  const finishers: Array<() => void> = [];
  const task = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finishers.push(resolve);
      }),
  );
  const finishRun = async () => {
    finishers.shift()?.();
    await vi.advanceTimersByTimeAsync(0); // let the finished run schedule the next one
  };
  return { task, finishRun };
}

function silentLogger() {
  const lines: { level: number; msg: string }[] = [];
  const logger = pino({ level: 'info' }, { write: (line: string) => lines.push(JSON.parse(line)) });
  return { logger, lines };
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('repeatEvery', () => {
  it('runs at once, then again an interval after each run has ended', async () => {
    const { task, finishRun } = controllableTask();
    const stop = repeatEvery(INTERVAL, task, silentLogger().logger);
    expect(task).toHaveBeenCalledTimes(1);

    await finishRun();
    await vi.advanceTimersByTimeAsync(INTERVAL - 1);
    expect(task).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(task).toHaveBeenCalledTimes(2);

    await finishRun();
    await stop();
  });

  it('never starts a run while the last one is still going', async () => {
    const { task, finishRun } = controllableTask();
    const stop = repeatEvery(INTERVAL, task, silentLogger().logger);

    await vi.advanceTimersByTimeAsync(INTERVAL * 5); // the first run is still going

    expect(task).toHaveBeenCalledTimes(1);
    await finishRun();
    await stop();
  });

  it('logs a failed run, and the next run still comes', async () => {
    const { logger, lines } = silentLogger();
    const task = vi
      .fn()
      .mockRejectedValueOnce(new Error('database is down'))
      .mockResolvedValue(undefined);
    const stop = repeatEvery(INTERVAL, task, logger);

    await vi.advanceTimersByTimeAsync(INTERVAL);

    expect(task).toHaveBeenCalledTimes(2);
    expect(lines).toEqual([
      expect.objectContaining({ level: 50, msg: 'Background job failed, will try again' }),
    ]);
    await stop();
  });

  it('stop() waits for the run that is going on, and no run starts after it', async () => {
    const { task, finishRun } = controllableTask();
    const stop = repeatEvery(INTERVAL, task, silentLogger().logger);

    let stopped = false;
    const stopping = stop().then(() => {
      stopped = true;
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(stopped).toBe(false); // the first run hasn't ended yet

    await finishRun();
    await stopping;
    expect(stopped).toBe(true);

    await vi.advanceTimersByTimeAsync(INTERVAL * 3);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
