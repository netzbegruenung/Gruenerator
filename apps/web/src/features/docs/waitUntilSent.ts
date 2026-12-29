interface SyncingProvider {
  readonly hasUnsyncedChanges: boolean;
  on: (event: 'unsyncedChanges' | 'disconnect', listener: () => void) => unknown;
  off: (event: 'unsyncedChanges' | 'disconnect', listener: () => void) => unknown;
}

/**
 * Resolves true once the collab server has confirmed every own change, false without a
 * connection. No timeout: a connection that dies is reported as `disconnect`.
 */
export function waitUntilSent(
  provider: SyncingProvider | null,
  isConnected: boolean
): Promise<boolean> {
  if (!provider || !isConnected || navigator.onLine === false) return Promise.resolve(false);
  if (!provider.hasUnsyncedChanges) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (sent: boolean) => {
      provider.off('unsyncedChanges', onChange);
      provider.off('disconnect', onDisconnect);
      resolve(sent);
    };
    const onChange = () => {
      if (!provider.hasUnsyncedChanges) done(true);
    };
    const onDisconnect = () => done(false);
    provider.on('unsyncedChanges', onChange);
    provider.on('disconnect', onDisconnect);
  });
}
