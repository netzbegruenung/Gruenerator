// How an assistant message's parts group into tool runs — one rule for web and
// mobile, both of which render through assistant-ui's `MessagePrimitive.GroupedParts`.
//
// A run is a maximal stretch of adjacent grouped tool calls; it draws the chrome
// `computeToolGroupView` decides (live header while streaming, collapsed row once
// a long run is done). Standalone tool calls stay out of every run, so a finished
// run can never fold them away.

import { computeToolGroupView, type ToolGroupView } from './narrationView';
import { TOOL_GRANT_TOOL_NAME } from './toolGrant';
import { visibleToolNames } from './toolStatusLine';

/**
 * Cards that ask the person something or ARE the result of the turn. They must
 * stay visible, so they render on their own instead of inside a run.
 */
const STANDALONE_TOOL_NAMES: ReadonlySet<string> = new Set([
  'ask_human',
  TOOL_GRANT_TOOL_NAME,
  'sharepic',
  'research',
]);

/** The slice of a message part the grouping reads. */
export interface GroupablePart {
  readonly type: string;
  readonly toolName?: string;
  readonly parentId?: string;
  readonly approval?: unknown;
}

/**
 * A tool call that renders outside any run: the standalone tools above, and any
 * call carrying an approval gate. A gated call stays standalone after the
 * decision too — leaving the run then would remount its card under the reader.
 */
export function isStandaloneToolCall(part: GroupablePart): boolean {
  return (
    part.type === 'tool-call' &&
    (part.approval != null || STANDALONE_TOOL_NAMES.has(part.toolName ?? ''))
  );
}

/**
 * `groupBy` for `MessagePrimitive.GroupedParts`. Text runs group too, only so a
 * run knows its part indices (web folds a sharepic preamble by them). A
 * module-level function, so its identity is stable and the tree stays memoized.
 */
export function chatPartGroupBy(part: GroupablePart): ['group-tool'] | ['group-text'] | [] {
  if (part.type === 'tool-call') return isStandaloneToolCall(part) ? [] : ['group-tool'];
  if (part.type === 'text') return ['group-text'];
  return [];
}

/** Separator for the joined tool-name key; never occurs in tool names. */
const NAME_SEPARATOR = '\u0000';

export interface ToolRunState {
  /** Tool names of the run, joined — a primitive, so selectors can compare it. */
  readonly toolNamesKey: string;
  readonly sameParentRun: boolean;
  /** The run is the tail of a running message. */
  readonly isStreaming: boolean;
}

/**
 * The run at `indices` (a `group-tool` node's part indices, one contiguous
 * range). Returns only primitives: callers select it through `useShallow`, and
 * a fresh array per call would loop useSyncExternalStore into React #185.
 */
export function selectToolRunState(
  parts: ReadonlyArray<GroupablePart>,
  indices: ReadonlyArray<number>,
  isMessageRunning: boolean
): ToolRunState {
  const start = indices[0] ?? 0;
  const end = indices[indices.length - 1] ?? -1;
  const run = parts.slice(start, end + 1).filter((p) => p.type === 'tool-call');
  const lastIndex = parts.length - 1;
  const firstParentId = run[0]?.parentId;
  return {
    toolNamesKey: run.map((p) => p.toolName ?? 'unknown').join(NAME_SEPARATOR),
    sameParentRun:
      run.length >= 2 && firstParentId != null && run.every((p) => p.parentId === firstParentId),
    isStreaming: isMessageRunning && lastIndex >= start && lastIndex <= end,
  };
}

/**
 * The chrome a run draws. Retrieval steps stay in the run but out of the count:
 * they draw no card, and the header describes cards — counting them would
 * promise "3 Suchen" above a stack that renders two things.
 */
export function toolRunView(state: ToolRunState): ToolGroupView {
  const toolNames = visibleToolNames(
    state.toolNamesKey ? state.toolNamesKey.split(NAME_SEPARATOR) : []
  );
  return computeToolGroupView({
    toolNames,
    sameParentRun: state.sameParentRun && toolNames.length >= 2,
    isStreaming: state.isStreaming,
  });
}
