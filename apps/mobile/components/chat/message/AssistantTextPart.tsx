import { useAuiState } from '@assistant-ui/react-native';
import { parseSourceLinkHref } from '@gruenerator/shared/utils';
import { router } from 'expo-router';
import { useCallback, useContext, useMemo } from 'react';

import { useTheme } from '../../../hooks/useTheme';
import { actionUrlToRoute } from '../../../utils/actionUrl';
import { makeCodeMarkdownRules } from '../code/codeMarkdownRules';
import { safeMarkdownImageRules } from '../markdownImageRule';
import { getMarkdownStyles } from '../markdownStyles';
import { MathText } from '../math/MathText';
import { makeCitationMarkdownRules } from '../tool-ui/citationMarkdownRules';

import { MessageCitationsContext } from './citationContext';

/** The `Text` slot of `MessagePrimitive.Parts`: markdown, math and citation chips. */
export function AssistantTextPart(props: { text: string }) {
  const theme = useTheme();
  const markdownStyles = useMemo(() => getMarkdownStyles(theme), [theme]);
  const citationCtx = useContext(MessageCitationsContext);
  const isStreaming = useAuiState((s) => s.thread.isRunning && s.message.isLast);
  // Code rules always; citation rules only when the message carries sources.
  // The two never touch the same node kind (`fence`/`code_block` vs `text`), so
  // the merge order is irrelevant — it is spelled out anyway so a future rule
  // collision is a visible decision rather than a silent overwrite.
  const rules = useMemo(
    () => ({
      ...safeMarkdownImageRules,
      ...makeCodeMarkdownRules(theme, isStreaming),
      ...(citationCtx
        ? makeCitationMarkdownRules(citationCtx.citationMap, citationCtx.onCitationPress)
        : {}),
    }),
    [theme, isStreaming, citationCtx]
  );
  // A source link `[Titel](quelle:N)` opens its citation's document; its
  // scheme must never reach Linking. While streaming, before the citations
  // arrive, the tap does nothing. A path of ours (`/boards/…`, `/projekte/…`,
  // as in a friend's or the daily briefing's message) has no scheme either:
  // it opens inside the app. Every other link opens as before.
  const onLinkPress = useCallback(
    (url: string) => {
      const id = parseSourceLinkHref(url);
      if (id === null) {
        if (!/^\/(?!\/)/.test(url)) return true;
        router.push(actionUrlToRoute(url));
        return false;
      }
      const citation = citationCtx?.citationMap.get(id);
      if (citation) citationCtx?.onSourceLinkPress(citation);
      return false;
    },
    [citationCtx]
  );
  return (
    <MathText
      text={props.text}
      markdownStyles={markdownStyles}
      rules={rules}
      theme={theme}
      onLinkPress={onLinkPress}
    />
  );
}
