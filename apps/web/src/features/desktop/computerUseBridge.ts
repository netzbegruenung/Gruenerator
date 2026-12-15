/**
 * Tauri-Bridge für Computer-Use (Phase 2): ruft die Rust-Commands in
 * `apps/desktop/src-tauri/src/computer_use.rs` auf. Wird in der Desktop-App in
 * die ChatConfig injiziert (`GlobalChatProvider`), damit `packages/chat` die
 * `browser_action`/`desktop_action`-Interrupts lokal ausführen kann.
 *
 * `invoke` wird dynamisch importiert — im reinen Web-Bundle existiert
 * `@tauri-apps/api` zwar als Dep, aber ohne Tauri-Runtime schlägt invoke fehl;
 * deshalb wird die Bridge nur gebaut, wenn `isDesktopApp()` wahr ist.
 */
import { isDesktopApp } from '../../utils/platform';

import type { ComputerUseBridge } from '@gruenerator/chat';
import type { ComputerUseResult, ComputerUseTarget } from '@gruenerator/contracts';

async function invokeComputerUse<T>(command: string, args: Record<string, unknown>): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}

export function createComputerUseBridge(): ComputerUseBridge {
  return {
    startRun: (targets: ComputerUseTarget[]) =>
      invokeComputerUse<string>('computer_use_start', { targets }),
    execute: (runId: string, toolCallId: string, action: unknown) =>
      invokeComputerUse<ComputerUseResult>('computer_use_action', {
        runId,
        toolCallId,
        action,
      }),
    confirm: (runId: string, toolCallId: string, approved: boolean) =>
      invokeComputerUse<unknown>('computer_use_confirm', { runId, toolCallId, approved }),
    stop: (runId: string) => invokeComputerUse<void>('computer_use_stop', { runId }),
  };
}

/** Nur in der Desktop-App eine Bridge — im Browser gibt es keinen lokalen Executor. */
export function computerUseBridgeOrNull(): ComputerUseBridge | null {
  return isDesktopApp() ? createComputerUseBridge() : null;
}
