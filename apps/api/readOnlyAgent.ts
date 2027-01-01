/**
 * One read-only Claude agent run over a checkout, with a schema-checked JSON
 * answer. Used by the docs freshness check and the changelog.
 *
 * It authenticates with CLAUDE_CODE_OAUTH_TOKEN (Claude Max subscription, from
 * `claude setup-token`) or ANTHROPIC_API_KEY; locally it falls back to the
 * stored login of the Claude CLI.
 */

import { query } from '@anthropic-ai/claude-agent-sdk';
import { jsonrepair } from 'jsonrepair';
import { type z } from 'zod';

const READ_ONLY_TOOLS = ['Read', 'Grep', 'Glob'];

const retryNote = (problem: string): string =>
  `\n\nIMPORTANT: your previous answer to this task was rejected: ${problem}\n` +
  'Re-do the task and pay close attention to the JSON output rules: no backticks or code fences inside ' +
  'string values, no unescaped quotes, no literal newlines inside a string.';

/**
 * Thrown only when the agent DID finish but its answer didn't parse as the expected
 * JSON — the one failure mode a retry can plausibly fix. Agent-level failures (max
 * turns, timeouts, ...) get a plain Error and no retry: the retry note would be wrong
 * for those, and a task that can't finish in its turns won't finish in as many again.
 */
class JsonAnswerError extends Error {}

/** The last ```json block of an answer, or the outermost braces if it has none. */
export function parseAgentJson<T>(text: string, schema: z.ZodType<T>): T {
  const blocks = [...text.matchAll(/```json\s*([\s\S]*?)```/g)];
  let raw: string;
  if (blocks.length > 0) {
    raw = blocks[blocks.length - 1][1].trim();
  } else {
    const first = text.indexOf('{');
    const last = text.lastIndexOf('}');
    if (first === -1 || last <= first) {
      throw new Error('no JSON found in agent output');
    }
    raw = text.slice(first, last + 1);
  }
  return schema.parse(JSON.parse(jsonrepair(raw)));
}

export interface ReadOnlyAgentRequest<T> {
  prompt: string;
  systemPrompt: string;
  schema: z.ZodType<T>;
  model: string;
  cwd: string;
  maxTurns?: number;
}

/** The agent needs no GitHub access, so a prompt injection finds no token to use. */
function envWithoutGithubToken(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  delete env.GH_TOKEN;
  delete env.GITHUB_TOKEN;
  return env;
}

async function runOnce<T>(request: ReadOnlyAgentRequest<T>, note = ''): Promise<T> {
  let finalText = '';
  let endedBadly: string | null = null;

  for await (const message of query({
    prompt: request.prompt + note,
    options: {
      model: request.model,
      cwd: request.cwd,
      systemPrompt: request.systemPrompt,
      maxTurns: request.maxTurns ?? 40,
      // `tools` is the allowlist. `allowedTools` only skips the permission prompt,
      // which bypassPermissions does for every tool anyway.
      tools: READ_ONLY_TOOLS,
      allowedTools: READ_ONLY_TOOLS,
      strictMcpConfig: true,
      // /proc holds the environment of this process, including the Claude token.
      disallowedTools: ['Read(//proc/**)', 'Grep(//proc/**)', 'Glob(//proc/**)'],
      permissionMode: 'bypassPermissions',
      allowDangerouslySkipPermissions: true,
      settingSources: [],
      env: envWithoutGithubToken(),
    },
  })) {
    if (message.type === 'result') {
      if (message.subtype === 'success') {
        finalText = message.result;
      } else {
        endedBadly = message.subtype;
      }
    }
  }

  if (endedBadly) {
    throw new Error(`agent ended: ${endedBadly}`);
  }
  try {
    return parseAgentJson(finalText, request.schema);
  } catch (err) {
    throw new JsonAnswerError(err instanceof Error ? err.message : String(err));
  }
}

/**
 * An answer that misses the schema is usually a slip, not a substantive failure: one
 * retry that names the problem recovers most of them.
 */
export async function askReadOnlyAgent<T>(request: ReadOnlyAgentRequest<T>): Promise<T> {
  let problem: string;
  try {
    return await runOnce(request);
  } catch (err) {
    if (!(err instanceof JsonAnswerError)) throw err;
    problem = err.message;
  }
  try {
    return await runOnce(request, retryNote(problem));
  } catch (err) {
    throw new Error(`${err instanceof Error ? err.message : String(err)} (after retry)`, {
      cause: err,
    });
  }
}
