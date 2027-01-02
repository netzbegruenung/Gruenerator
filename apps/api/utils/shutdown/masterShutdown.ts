/**
 * Master Process Shutdown Handler
 * Handles graceful shutdown of cluster master and all workers
 */

import cluster from 'cluster';

import type { MasterShutdownOptions, MasterShutdownHandler, Logger } from './types.js';

// Below Docker's stop timeout of 10 s, or the container is killed before the master is done.
const DEFAULT_WORKER_TIMEOUT = 9000;

const defaultLogger: Logger = {
  info: (msg: string) => console.log(`[Master] ${msg}`),
  warn: (msg: string) => console.warn(`[Master] ${msg}`),
  error: (msg: string) => console.error(`[Master] ${msg}`),
  debug: (msg: string) => console.debug(`[Master] ${msg}`),
};

/**
 * Create a shutdown handler for the master process
 */
export function createMasterShutdownHandler(
  options: MasterShutdownOptions = {}
): MasterShutdownHandler {
  const logger = options.logger ?? defaultLogger;
  const workerTimeout = options.workerTimeout ?? DEFAULT_WORKER_TIMEOUT;
  let inProgress = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (inProgress) {
      logger.debug(`Shutdown already in progress, ignoring ${signal}`);
      return;
    }
    inProgress = true;

    logger.info(`Received ${signal}, initiating graceful shutdown`);

    const workers = Object.values(cluster.workers || {}).filter(
      (w): w is cluster.Worker => w !== undefined
    );

    // Wait for workers to shut down with timeout
    const shutdownPromises = workers.map((worker) => {
      return new Promise<void>((resolve) => {
        const timeout = setTimeout(() => {
          logger.warn(`Worker ${worker.process.pid} timeout, forcing kill`);
          worker.kill('SIGKILL');
          resolve();
        }, workerTimeout);

        worker.on('exit', () => {
          clearTimeout(timeout);
          logger.debug(`Worker ${worker.process.pid} shutdown complete`);
          resolve();
        });

        // The message goes first: `disconnect` closes the channel it travels on. Still needed,
        // it marks the exit as intended, so that the master forks no replacement.
        worker.send({ type: 'shutdown' });
        worker.disconnect();
      });
    });

    await Promise.all(shutdownPromises);

    logger.info('All workers shut down successfully');
    options.onComplete?.();
    process.exit(0);
  };

  const registerSignalHandlers = (): void => {
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  };

  return {
    get inProgress() {
      return inProgress;
    },
    shutdown,
    registerSignalHandlers,
  };
}

export default createMasterShutdownHandler;
