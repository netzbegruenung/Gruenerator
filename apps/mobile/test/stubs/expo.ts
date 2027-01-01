/**
 * `expo` stand-in for the Node lane: the real package reaches the native bridge
 * while it is being imported. Tests register the native modules a device would
 * carry in `nativeModules`; anything absent is null, as in a binary built
 * without that module.
 */
export const nativeModules: Record<string, unknown> = {};

export function requireOptionalNativeModule<T>(name: string): T | null {
  return (nativeModules[name] as T | undefined) ?? null;
}
