/**
 * Worker Process Shutdown Handler
 * Handles graceful shutdown of worker processes with resource cleanup
 */

import type {
  WorkerShutdownOptions,
  WorkerShutdownHandler,
  ShutdownableResource,
  Logger,
  ClusterMessage,
} from './types.js';
import type { Server } from 'http';

// Open chat streams would hold `server.close()` for minutes. The rest of the master's
// worker timeout is left for the resources.
const DRAIN_TIMEOUT_MS = 6000;
const IDLE_SWEEP_MS = 100;

const defaultLogger: Logger = {
  info: (msg: string) => console.log(`[Worker] ${msg}`),
  warn: (msg: string) => console.warn(`[Worker] ${msg}`),
  error: (msg: string) => console.error(`[Worker] ${msg}`),
  debug: (msg: string) => console.debug(`[Worker] ${msg}`),
};

/**
 * Shutdown a single resource safely
 */
async function shutdownResource(resource: ShutdownableResource): Promise<void> {
  try {
    if (resource.shutdown) {
      await resource.shutdown();
    } else if (resource.quit) {
      await resource.quit();
    } else if (resource.terminate) {
      await resource.terminate();
    } else if (resource.close) {
      await new Promise<void>((resolve, reject) => {
        resource.close!((err?: Error) => {
          if (err) reject(err);
          else resolve();
        });
      });
    }
  } catch (error) {
    // Log but don't throw - we want to continue shutting down other resources
    console.error('[Worker] Resource shutdown error:', error);
  }
}

/** Take no new requests, let the running ones finish, cut them off at the limit. */
function drainServer(server: Server, logger: Logger): Promise<void> {
  return new Promise((resolve) => {
    // `close()` drops idle keep-alive connections only once. One that finishes its
    // request later would stay open until the keep-alive timeout.
    const idleSweep = setInterval(() => server.closeIdleConnections(), IDLE_SWEEP_MS);
    const finish = () => {
      clearInterval(idleSweep);
      clearTimeout(limit);
      resolve();
    };
    const limit = setTimeout(() => {
      logger.warn(
        `Worker ${process.pid} cuts off requests still open after ${DRAIN_TIMEOUT_MS} ms`
      );
      server.closeAllConnections();
      // Not left to the close callback: upgraded sockets (WebSockets) stay open.
      finish();
    }, DRAIN_TIMEOUT_MS);
    server.close(finish);
  });
}

/**
 * Create a shutdown handler for a worker process
 */
export function createWorkerShutdownHandler(options: WorkerShutdownOptions): WorkerShutdownHandler {
  const logger = options.logger ?? defaultLogger;
  const { resources, server, onComplete } = options;
  let inProgress = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (inProgress) {
      return;
    }
    inProgress = true;

    logger.debug(`Worker ${process.pid} received ${signal}`);

    try {
      // First the requests: they still use the resources, and what they consume has to be
      // in the buffers before those are written.
      if (server) {
        await drainServer(server, logger);
        logger.debug(`Worker ${process.pid} server closed`);
      }

      // In the given order
      for (const resource of resources) {
        await shutdownResource(resource);
      }

      onComplete?.();
      process.exit(0);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      logger.error(`Worker ${process.pid} shutdown error: ${err.message}`);
      process.exit(1);
    }
  };

  const handleMessage = async (msg: ClusterMessage): Promise<void> => {
    if (msg.type === 'shutdown' && !inProgress) {
      await shutdown('master-signal');
    }
  };

  const registerSignalHandlers = (): void => {
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('message', handleMessage);
  };

  return {
    get inProgress() {
      return inProgress;
    },
    shutdown,
    handleMessage,
    registerSignalHandlers,
  };
}

export default createWorkerShutdownHandler;
