import { invoke } from '@tauri-apps/api/core';

import type { ComputerUseBridge } from '@gruenerator/chat';

/** The commands of `apps/desktop/src-tauri/src/computer_use.rs`. */
export const computerUseBridge: ComputerUseBridge = {
  start: () => invoke('computer_use_start'),
  execute: (runId, toolCallId, action) =>
    invoke('computer_use_action', { runId, toolCallId, action }),
  stop: (runId) => invoke('computer_use_stop', { runId }),
};
