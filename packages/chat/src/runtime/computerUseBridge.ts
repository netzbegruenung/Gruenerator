import type { ComputerUseAction, ComputerUseResult } from '@gruenerator/contracts';

/** What the desktop app offers the chat; injected through the chat config like `runPython`. */
export interface ComputerUseBridge {
  /** Opens a tab in the person's Chrome and returns the run id. */
  start: () => Promise<string>;
  /** Runs one step. The same `toolCallId` never runs twice. */
  execute: (
    runId: string,
    toolCallId: string,
    action: ComputerUseAction
  ) => Promise<ComputerUseResult>;
  /** Ends the run, also while a step is running. */
  stop: (runId: string) => Promise<void>;
}
