import type { Logger } from 'pino';

// Runs `task` now, and again `intervalMs` after each run has ENDED. Not setInterval: that
// would start the next run on time even if the last one is still going, so two could
// overlap. A failed run is logged, and the next one still comes.
//
// Returns stop(): no new runs after it, and its promise waits for a run that is going on,
// so shutdown can close the database pool only after the run has finished.
export function repeatEvery(
  intervalMs: number,
  task: () => Promise<void>,
  logger: Logger,
): () => Promise<void> {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> = Promise.resolve();

  async function runOnce() {
    try {
      await task();
    } catch (error) {
      logger.error({ err: error }, 'Background job failed, will try again');
    }
    if (!stopped) {
      timer = setTimeout(start, intervalMs);
    }
  }

  function start() {
    running = runOnce();
  }

  start();

  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
  };
}
