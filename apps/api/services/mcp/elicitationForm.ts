/**
 * The rules around an MCP elicitation, free of transport: what a server may ask
 * for, how its schema becomes our field list, and whether an answer fits it.
 */
import {
  type McpElicitationContent,
  type McpElicitationField,
  type mcpElicitationOptionSchema,
} from '@gruenerator/contracts';
import {
  type ElicitRequestFormParams,
  type PrimitiveSchemaDefinition,
} from '@modelcontextprotocol/sdk/types.js';
import { type z } from 'zod';

type Option = z.infer<typeof mcpElicitationOptionSchema>;

const MAX_FIELDS = 20;
const MAX_OPTIONS = 100;
export const MAX_MESSAGE_CHARS = 2_000;
const MAX_LABEL_CHARS = 200;
const MAX_DESCRIPTION_CHARS = 500;
const MAX_ANSWER_CHARS = 10_000;

/**
 * Words that ask for a credential. The MCP spec forbids servers to collect
 * secrets by form (that is what URL mode is for), and a person cannot tell
 * whether the chat or a stranger's server is asking. Only the
 * singular „token": `max_tokens` counts text.
 */
const SECRET_RE =
  /\b(pass ?words?|passw(?:ort|ö)\w*|kennw(?:ort|ö)\w*|pass ?phrases?|secrets?|token|api ?(?:keys?|schl(?:ü|ue)ssel)|(?:private|access|secret) ?keys?|credentials?|zugangsdaten|zugangscode|(?:one ?time|verification|security) ?(?:codes?|passwords?)|(?:best(?:ä|ae)tigungs|sicherheits)code|otp|totp|pin|tan|cvv|cvc|(?:credit ?)?card ?number|kreditkarten\w*)\b/i;

function mentionsSecret(text: string): boolean {
  return SECRET_RE.test(text.replace(/([a-z\d])([A-Z])/g, '$1 $2').replace(/[_\-./]+/g, ' '));
}

function choiceOptions(prop: PrimitiveSchemaDefinition): Option[] | null {
  const titled = (list: ReadonlyArray<{ const: string; title: string }>): Option[] =>
    list.map((o) => ({ value: o.const, label: o.title }));
  const plain = (values: readonly string[], names?: readonly string[]): Option[] =>
    values.map((value, i) => ({ value, label: names?.[i] ?? value }));
  if (prop.type === 'array') {
    return 'anyOf' in prop.items ? titled(prop.items.anyOf) : plain(prop.items.enum);
  }
  if ('oneOf' in prop) return titled(prop.oneOf);
  if ('enum' in prop) return plain(prop.enum, 'enumNames' in prop ? prop.enumNames : []);
  return null;
}

function toField(
  name: string,
  prop: PrimitiveSchemaDefinition,
  required: boolean
): McpElicitationField {
  const base = {
    name,
    label: (prop.title?.trim() || name).slice(0, MAX_LABEL_CHARS),
    description: prop.description?.slice(0, MAX_DESCRIPTION_CHARS) ?? null,
    required,
  };
  const options = choiceOptions(prop);
  if (prop.type === 'array') {
    return {
      ...base,
      type: 'multiselect',
      options: options ?? [],
      minItems: prop.minItems ?? null,
      maxItems: prop.maxItems ?? null,
      default: prop.default ?? null,
    };
  }
  if (prop.type === 'boolean') return { ...base, type: 'boolean', default: prop.default ?? null };
  if (prop.type === 'number' || prop.type === 'integer') {
    return {
      ...base,
      type: 'number',
      integer: prop.type === 'integer',
      minimum: prop.minimum ?? null,
      maximum: prop.maximum ?? null,
      default: prop.default ?? null,
    };
  }
  // The SDK's schema lets a string field default to a number.
  const fallback = prop.default == null ? null : String(prop.default);
  if (options) return { ...base, type: 'select', options, default: fallback };
  return {
    ...base,
    type: 'text',
    format: 'format' in prop ? (prop.format ?? null) : null,
    minLength: 'minLength' in prop ? (prop.minLength ?? null) : null,
    maxLength: 'maxLength' in prop ? (prop.maxLength ?? null) : null,
    default: fallback,
  };
}

export type ElicitationForm =
  { ok: true; fields: McpElicitationField[] } | { ok: false; reason: 'secret' | 'too_large' };

export function toElicitationForm(params: ElicitRequestFormParams): ElicitationForm {
  const required = new Set(params.requestedSchema.required ?? []);
  const fields = Object.entries(params.requestedSchema.properties).map(([name, prop]) =>
    toField(name, prop, required.has(name))
  );
  if (
    fields.length > MAX_FIELDS ||
    fields.some((f) => 'options' in f && f.options.length > MAX_OPTIONS)
  ) {
    return { ok: false, reason: 'too_large' };
  }
  // Only something typed can be a secret; a checkbox „Passwort zurücksetzen?" is not.
  const typed = fields.filter((f) => f.type === 'text' || f.type === 'number');
  const asksForSecret =
    typed.some((f) => mentionsSecret(`${f.name} ; ${f.label} ; ${f.description ?? ''}`)) ||
    (typed.length > 0 && mentionsSecret(params.message));
  return asksForSecret ? { ok: false, reason: 'secret' } : { ok: true, fields };
}

/** The address to show and open, or null when it must not be offered. */
export function safeElicitationUrl(raw: string): string | null {
  if (!URL.canParse(raw)) return null;
  const url = new URL(raw);
  // `https://bank.de@evil.example` reads like the bank.
  if (url.protocol !== 'https:' || url.username || url.password) return null;
  // `href` spells an IDN host in punycode, so look-alike letters show.
  return url.href;
}

export type ElicitationAnswerCheck =
  { ok: true; content: McpElicitationContent } | { ok: false; message: string };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fieldProblem(field: McpElicitationField, value: unknown): string | null {
  const wrong = `„${field.label}“ hat keinen gültigen Wert.`;
  switch (field.type) {
    case 'boolean':
      return typeof value === 'boolean' ? null : wrong;
    case 'number':
      if (typeof value !== 'number' || !Number.isFinite(value)) return wrong;
      if (field.integer && !Number.isInteger(value))
        return `„${field.label}“ muss eine ganze Zahl sein.`;
      if (field.minimum != null && value < field.minimum)
        return `„${field.label}“ muss mindestens ${field.minimum} sein.`;
      if (field.maximum != null && value > field.maximum)
        return `„${field.label}“ darf höchstens ${field.maximum} sein.`;
      return null;
    case 'select':
      return field.options.some((o) => o.value === value) ? null : wrong;
    case 'multiselect':
      if (!Array.isArray(value)) return wrong;
      if (new Set(value).size !== value.length) return wrong;
      if (!value.every((v) => field.options.some((o) => o.value === v))) return wrong;
      if (field.minItems != null && value.length < field.minItems)
        return `Bei „${field.label}“ mindestens ${field.minItems} auswählen.`;
      if (field.maxItems != null && value.length > field.maxItems)
        return `Bei „${field.label}“ höchstens ${field.maxItems} auswählen.`;
      return null;
    case 'text': {
      if (typeof value !== 'string' || value.length > MAX_ANSWER_CHARS) return wrong;
      if (field.minLength != null && value.length < field.minLength)
        return `„${field.label}“ braucht mindestens ${field.minLength} Zeichen.`;
      if (field.maxLength != null && value.length > field.maxLength)
        return `„${field.label}“ darf höchstens ${field.maxLength} Zeichen haben.`;
      const fits =
        field.format === 'email'
          ? EMAIL_RE.test(value)
          : field.format === 'uri'
            ? URL.canParse(value)
            : field.format === 'date'
              ? /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value))
              : field.format === 'date-time'
                ? /^\d{4}-\d{2}-\d{2}T/.test(value) && !Number.isNaN(Date.parse(value))
                : true;
      return fits ? null : wrong;
    }
  }
}

/** Checks an answer against the question and drops everything that was not asked. */
export function checkElicitationAnswer(
  fields: readonly McpElicitationField[],
  content: McpElicitationContent
): ElicitationAnswerCheck {
  const checked: McpElicitationContent = {};
  for (const field of fields) {
    const value = Object.hasOwn(content, field.name) ? content[field.name] : null;
    // Nothing ticked is an answer where the field is required: `minItems` judges it.
    const nothingTicked = Array.isArray(value) && value.length === 0 && !field.required;
    if (value == null || value === '' || nothingTicked) {
      if (field.required) return { ok: false, message: `„${field.label}“ fehlt.` };
      continue;
    }
    const problem = fieldProblem(field, value);
    if (problem) return { ok: false, message: problem };
    checked[field.name] = value;
  }
  return { ok: true, content: checked };
}
