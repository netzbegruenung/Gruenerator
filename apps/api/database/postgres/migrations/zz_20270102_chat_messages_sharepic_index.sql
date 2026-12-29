-- „Zuletzt" in the sidebar marks the chats a sharepic was made in. The variants
-- sit in chat_messages.tool_results; without this index every list request
-- would read and decompress each message's whole JSON.
--
-- The predicate must stay identical to threadHasSharepicSql()
-- (apps/api/services/groups/projectThreadScope.ts), or the index is not used.

CREATE INDEX IF NOT EXISTS idx_chat_messages_sharepic
  ON chat_messages (thread_id)
  WHERE tool_results @> '{"toolCalls":[{"toolName":"sharepic","result":{"variants":[{}]}}]}'
     OR tool_results @> '{"toolCalls":[{"toolName":"edit_sharepic","result":{"variants":[{}]}}]}';
