/**
 * The host's control messages (close, editor bar, dictation, page search),
 * parsed without zod: the web reads them in hooks on its boot path (#5891).
 * `parseHostMessage` (webviewBridgeParse.ts) adds the render and transfer
 * messages, whose sharepic payloads need the contracts' schemas.
 */
import {
  EDITOR_INSERT_TEXT_MAX_LENGTH,
  EDITOR_TITLE_MAX_LENGTH,
  type EditorCommand,
  PAGE_SEARCH_MAX_LENGTH,
  type WebViewInboundMessage,
} from './webviewBridge.js';

const EDITOR_COMMANDS: readonly EditorCommand[] = ['undo', 'redo', 'share'];

export const EDITOR_ACTION_ID_MAX_LENGTH = 64;

export type HostControlMessage = Extract<
  WebViewInboundMessage,
  {
    type:
      | 'REQUEST_CLOSE'
      | 'EDITOR_COMMAND'
      | 'EDITOR_RENAME'
      | 'EDITOR_INSERT_TEXT'
      | 'PAGE_SEARCH'
      | 'DICTATION_STATE'
      | 'EDITOR_ACTION';
  }
>;

/** A bridge message arrives as JSON or as an object; null for anything else. */
export function readBridgeMessage(raw: unknown): object | null {
  let candidate: unknown = raw;
  if (typeof raw === 'string') {
    try {
      candidate = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  return typeof candidate === 'object' ? candidate : null;
}

/** Returns null for anything that is not a well-formed control message. */
export function parseHostControlMessage(raw: unknown): HostControlMessage | null {
  const candidate = readBridgeMessage(raw);
  if (candidate === null) return null;
  const type = (candidate as { type?: unknown }).type;
  if (type === 'REQUEST_CLOSE') return { type: 'REQUEST_CLOSE' };
  if (type === 'EDITOR_COMMAND') {
    const command = (candidate as { command?: unknown }).command;
    const known = EDITOR_COMMANDS.find((c) => c === command);
    return known ? { type: 'EDITOR_COMMAND', command: known } : null;
  }
  if (type === 'EDITOR_RENAME') {
    const title = (candidate as { title?: unknown }).title;
    if (typeof title !== 'string') return null;
    const trimmed = title.trim();
    if (trimmed.length === 0 || trimmed.length > EDITOR_TITLE_MAX_LENGTH) return null;
    return { type: 'EDITOR_RENAME', title: trimmed };
  }
  if (type === 'EDITOR_INSERT_TEXT') {
    const text = (candidate as { text?: unknown }).text;
    if (typeof text !== 'string' || text.trim().length === 0) return null;
    if (text.length > EDITOR_INSERT_TEXT_MAX_LENGTH) return null;
    return { type: 'EDITOR_INSERT_TEXT', text };
  }
  if (type === 'PAGE_SEARCH') {
    const term = (candidate as { term?: unknown }).term;
    if (typeof term !== 'string' || term.length > PAGE_SEARCH_MAX_LENGTH) return null;
    return { type, term };
  }
  if (type === 'DICTATION_STATE') {
    const listening = (candidate as { listening?: unknown }).listening;
    if (typeof listening !== 'boolean') return null;
    return { type, listening };
  }
  if (type === 'EDITOR_ACTION') {
    const id = (candidate as { id?: unknown }).id;
    if (typeof id !== 'string' || id.length === 0 || id.length > EDITOR_ACTION_ID_MAX_LENGTH) {
      return null;
    }
    return { type: 'EDITOR_ACTION', id };
  }
  return null;
}
