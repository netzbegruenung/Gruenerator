import { useAuiState } from '@assistant-ui/react-native';
import {
  getToolMeta,
  isSearchProgressTool,
  parseGenericFallback,
  parseSchedulePoll,
  resolveToolEntry,
  selectApprovalLabels,
  selectNarration,
  toolErrorMessage,
  toolOutcome,
  TOOL_GRANT_TOOL_NAME,
  type McpToolGrant,
  type PartLike,
  type ToolApprovalState,
} from '@gruenerator/chat';
import { Text, StyleSheet } from 'react-native';
import { useShallow } from 'zustand/shallow';

import { useTheme } from '../../../hooks/useTheme';
import { spacing, chatType } from '../../../theme';
import { ShimmerStatusLine } from '../ShimmerStatusLine';
import { AskHumanCard } from '../tool-ui/AskHumanCard';
import { ExampleResultsCard } from '../tool-ui/ExampleResultsCard';
import { ImageResultCard } from '../tool-ui/ImageResultCard';
import { KeyValueCard } from '../tool-ui/KeyValueCard';
import { PersonResultCard } from '../tool-ui/PersonResultCard';
import { PressemitteilungExamplesCard } from '../tool-ui/PressemitteilungExamplesCard';
import { ResearchArtifactCard } from '../tool-ui/ResearchArtifactCard';
import { RunPythonCard } from '../tool-ui/RunPythonCard';
import { SchedulePollCard } from '../tool-ui/SchedulePollCard';
import { ScrapeUrlCard } from '../tool-ui/ScrapeUrlCard';
import { ToolApprovalCard } from '../tool-ui/ToolApprovalCard';
import { ToolErrorCard } from '../tool-ui/ToolErrorCard';
import { ToolGrantCard } from '../tool-ui/ToolGrantCard';
import { ToolResultCard } from '../tool-ui/ToolResultCard';

interface ToolCallProps {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  result?: unknown;
  addResult: (result: string) => void;
  approval?: ToolApprovalState;
  respondToApproval?: (response: { approved: boolean; optionId?: string; reason?: string }) => void;
}

// Persistent planner narration above the tool row (split-gather mode). Reads
// the raw part via useAuiState — assistant-ui's typed tool props don't carry the
// custom `narration` field, but it survives on message.parts. Mirrors web's
// ToolNarration; the selection rule is unit-tested in narrationView.vitest.ts.
function ToolNarration({ toolCallId }: { toolCallId: string }) {
  const theme = useTheme();
  const narration = useAuiState((s) =>
    selectNarration((s.message?.parts ?? []) as ReadonlyArray<PartLike>, toolCallId)
  );
  if (!narration) return null;
  return (
    <Text numberOfLines={2} style={[styles.narration, { color: theme.textSecondary }]}>
      {narration}
    </Text>
  );
}

/** Every tool card, with its narration line above it. Run chrome is `ToolCallGroup`'s. */
export function AssistantToolCallPartWithNarration(props: ToolCallProps) {
  return (
    <>
      <ToolNarration toolCallId={props.toolCallId} />
      <ApprovalOrPart {...props} />
    </>
  );
}

/**
 * Trägt der Part ein Freigabe-Gate, ersetzt die Karte den normalen Render —
 * dieselbe Regel wie webs `renderApproval`: solange nichts entschieden ist,
 * gibt es kein Ergebnis zu zeigen. Ohne das blieb auf Mobile ein Shimmer
 * stehen, der nie auflöste.
 */
function ApprovalOrPart(props: ToolCallProps) {
  const theme = useTheme();
  const { approval, respondToApproval, toolName, toolCallId } = props;
  const labels = useAuiState(
    useShallow((s) =>
      selectApprovalLabels((s.message?.parts ?? []) as ReadonlyArray<PartLike>, toolCallId)
    )
  );
  if (!approval || !respondToApproval) return <AssistantToolCallPart {...props} />;
  return (
    <ToolApprovalCard
      toolName={toolName}
      args={props.args}
      approval={approval}
      respondToApproval={respondToApproval}
      theme={theme}
      {...(labels.title != null && { title: labels.title })}
      {...(labels.serverName != null && { serverName: labels.serverName })}
    />
  );
}

function AssistantToolCallPart(props: ToolCallProps) {
  // `site_skizze` drew the old creator's phone, never the chat (threads from before 12/2026).
  if (props.toolName === 'site_skizze') return null;
  return <ToolCallBody {...props} />;
}

function ToolCallBody(props: ToolCallProps) {
  const theme = useTheme();
  const { toolName, args, result, addResult } = props;

  // Retrieval steps report through the one status line above the message
  // (ChatProgressIndicator, fed by selectSearchStatusLabel) — no card, running
  // or finished, so nothing is left standing once the answer text arrives.
  if (isSearchProgressTool(toolName)) return null;
  // Interactive: asks a clarifying question and submits the answer back into the
  // run (handles both the awaiting-input and the answered states itself).
  if (toolName === 'ask_human') {
    return <AskHumanCard args={args} result={result} addResult={addResult} theme={theme} />;
  }
  // Freigabe-Karte für neue/geänderte Konnektor-Werkzeuge — die Argumente SIND
  // der Grant (toolGrantPartFields in @gruenerator/chat).
  if (toolName === TOOL_GRANT_TOOL_NAME) {
    return <ToolGrantCard grant={args as unknown as McpToolGrant} theme={theme} />;
  }
  // Research has its own rich card that handles both loading and result states.
  if (toolName === 'research') {
    return <ResearchArtifactCard part={props} theme={theme} />;
  }
  // run_python owns running/failed/done itself (registry maps it to the
  // 'interactive' kind, which would wrongly render AskHumanCard here).
  if (toolName === 'run_python') {
    return <RunPythonCard args={args} result={result} theme={theme} />;
  }
  // The drawing and then the picture say it (AssistantMessage), as on web; only
  // a failed call keeps its card.
  if (
    toolName === 'sharepic' &&
    (result === undefined || toolOutcome(result, 'result') !== 'error')
  ) {
    return null;
  }
  // Still running: the same shimmering line the streaming stage uses. It was a
  // bordered card with a spinner, a sparkle and its own label table whose
  // fallback was the RAW tool name — which is how an internal stage id ended up
  // on screen as "generating". `getToolMeta` is the shared source web reads and
  // never yields an internal name.
  if (result === undefined) {
    // Verb pair: the present-tense label while it runs ("Lade Schreibvorgaben"),
    // falling back to the resting label for tools that declare no activeLabel.
    // Same shared metadata web reads — the two platforms say the same words.
    const meta = getToolMeta(toolName);
    return <ShimmerStatusLine label={meta.activeLabel ?? meta.label} theme={theme} />;
  }
  // Fehlgeschlagen: eigene Karte statt der Erfolgs-Karte mit grauer Notiz.
  // `toolOutcome` prüft beide Kanäle (`ok:false` live, `error` nach Reload),
  // damit Livestream und neu geladener Thread dasselbe sagen.
  if (toolOutcome(result, 'result') === 'error') {
    return (
      <ToolErrorCard
        toolName={toolName}
        args={args}
        message={toolErrorMessage(result) ?? 'Das Werkzeug ist fehlgeschlagen.'}
        theme={theme}
      />
    );
  }
  if (toolName.startsWith('terminumfrage')) {
    const poll = parseSchedulePoll(result);
    if (poll) return <SchedulePollCard poll={poll} theme={theme} />;
  }
  // Completed — the shared registry parses the result to a platform-neutral
  // view-model; this switch only maps its kind to the native component.
  const vm = resolveToolEntry(toolName).parse(args, result);
  switch (vm.kind) {
    case 'person':
      return <PersonResultCard result={result} theme={theme} />;
    case 'snippets':
      return <ExampleResultsCard part={props} theme={theme} />;
    case 'link-preview':
      return <ScrapeUrlCard part={props} theme={theme} />;
    case 'press-examples':
      return <PressemitteilungExamplesCard part={props} theme={theme} />;
    case 'image':
      return <ImageResultCard vm={vm} theme={theme} />;
    case 'text-note':
      return <ToolResultCard part={props} citations={[]} note={vm.text} theme={theme} />;
    case 'citations':
      return <ToolResultCard part={props} citations={vm.citations} theme={theme} />;
    case 'key-value':
      return <KeyValueCard part={props} vm={vm} theme={theme} />;
    case 'markdown-report':
      // research is handled above; defensive for a future markdown-report tool.
      return <ResearchArtifactCard part={props} theme={theme} />;
    case 'interactive':
      return <AskHumanCard args={args} result={result} addResult={addResult} theme={theme} />;
    default: {
      // Future view kinds must never vanish silently — degrade to the generic
      // fallback parse the registry uses for unknown tools.
      const fallback = parseGenericFallback(args, result);
      if (fallback.kind === 'key-value') {
        return <KeyValueCard part={props} vm={fallback} theme={theme} />;
      }
      return (
        <ToolResultCard
          part={props}
          citations={[]}
          note={fallback.kind === 'text-note' ? fallback.text : null}
          theme={theme}
        />
      );
    }
  }
}

const styles = StyleSheet.create({
  narration: {
    ...chatType.chatSecondary,
    paddingHorizontal: spacing.small,
    marginTop: spacing.xxsmall,
  },
});
