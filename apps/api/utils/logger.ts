import * as Sentry from '@sentry/node';
import * as winston from 'winston';
import TransportStream from 'winston-transport';

import { env } from '../config/env.js';

import { redactPii } from './logRedaction.js';

const LOG_LEVEL = env.LOG_LEVEL;

// No-op unless Sentry initialised (instrument.ts). SDK v11 sends logs whenever
// a logging integration is in use, so this transport is the only switch.
const SentryWinstonTransport = Sentry.createSentryWinstonTransport(TransportStream, {
  levels: ['warn', 'error'],
});

const RESPONSE_DATA_MAX = 2000;

interface AxiosLike {
  isAxiosError: true;
  config?: { method?: string; url?: string; baseURL?: string };
  response?: { data?: unknown };
}

function isAxiosLike(value: unknown): value is AxiosLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { isAxiosError?: unknown }).isAxiosError === true
  );
}

/**
 * Das, was an einem Axios-Fehler zum Verstehen nötig ist. `config`, `request`
 * und `response` tragen die Request-Header samt `Authorization`, die Query der
 * URL oft ein Token — beides fällt weg.
 */
function axiosSummary(err: AxiosLike): Record<string, unknown> {
  const url = err.config?.url ? err.config.url.split('?')[0] : null;
  const data = err.response?.data;
  const text = data === undefined ? null : typeof data === 'string' ? data : JSON.stringify(data);
  return {
    method: err.config?.method?.toUpperCase() ?? null,
    url,
    responseData:
      text && text.length > RESPONSE_DATA_MAX ? `${text.slice(0, RESPONSE_DATA_MAX)}…` : text,
  };
}

// Läuft auf Logger-Ebene, also vor Console und GlitchTip. Zwei Formen: winston
// spreizt ein als Meta übergebenes Error-Objekt (`log.error(msg, err)`) in den
// Record selbst, `log.error(msg, { error })` legt es eine Ebene tiefer.
const compactAxiosErrors = winston.format((info) => {
  if (isAxiosLike(info)) {
    const summary = axiosSummary(info);
    delete (info as Record<string, unknown>).config;
    delete (info as Record<string, unknown>).request;
    delete (info as Record<string, unknown>).response;
    Object.assign(info, summary);
  }
  for (const [key, value] of Object.entries(info)) {
    if (isAxiosLike(value) && value instanceof Error) {
      info[key] = {
        name: value.name,
        message: value.message,
        code: (value as { code?: unknown }).code ?? null,
        status: (value as { status?: unknown }).status ?? null,
        ...axiosSummary(value),
        stack: value.stack,
      };
    }
  }
  return info;
});

// Ohne printf-Platzhalter macht splat() `Object.assign(info, arg)` auf jedes
// weitere Argument: ein String wird zu `{"0":"c","1":"o",…}`, und jedes Argument
// überschreibt die Indizes des vorigen. Konsolenartige Aufrufe
// (`log.debug('filter:', JSON.stringify(f), 'ids:', ids)`) hängen ihre
// Nicht-Objekte deshalb hier an die Nachricht; Objekte bleiben Meta (#6124).
// Dasselbe Symbol wie SPLAT aus triple-beam (winstons Abhängigkeit, bei uns nicht direkt).
const SPLAT = Symbol.for('splat');
const appendConsoleStyleArgs = winston.format((info) => {
  const splat = (info as Record<symbol, unknown>)[SPLAT];
  if (!Array.isArray(splat) || typeof info.message !== 'string') return info;
  if (/%[sdifjoO%]/.test(info.message)) return info;
  const isMeta = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
  const extras = splat.filter((v) => !isMeta(v));
  if (extras.length === 0) return info;
  const text = extras.map((v) => (Array.isArray(v) ? JSON.stringify(v) : String(v)));
  info.message = [info.message, ...text].join(' ');
  (info as Record<symbol, unknown>)[SPLAT] = splat.filter(isMeta);
  return info;
});

// Sentry serialises an Error attribute as "{}"; send its stack text instead.
const errorsToText = winston.format((info) => {
  for (const [key, value] of Object.entries(info)) {
    if (value instanceof Error) info[key] = value.stack ?? `${value.name}: ${value.message}`;
  }
  return info;
});

// GlitchTip is a third party: warn/error records leave the process, so scrub
// personal data there. The Console transport keeps the full record. Runs after
// errorsToText so stack text is scrubbed too, and rebuilds values instead of
// mutating them (nested objects are shared with the Console transport).
const redactForGlitchTip = winston.format((info) => {
  for (const [key, value] of Object.entries(info)) {
    if (key === 'level') continue;
    info[key] = redactPii(value);
  }
  return info;
});

const logger = winston.createLogger({
  level: LOG_LEVEL,
  format: winston.format.combine(
    winston.format.timestamp({ format: 'HH:mm:ss' }),
    // splat() processes printf-style %s/%j/%d substitutions in log calls like
    // `log.info('user %s did %s', userId, action)`. Without it, the format
    // specifiers appear literally in output. Template literals continue to
    // work either way; splat only activates when extra args are passed.
    appendConsoleStyleArgs(),
    winston.format.splat(),
    // Nach splat(): splat mischt die Meta-Objekte aus info[SPLAT] erneut in den
    // Record und brächte die Header sonst zurück.
    compactAxiosErrors(),
    winston.format.printf(({ level, message, timestamp, service, ...rest }) => {
      const svc = service ? `[${service}]` : '';
      // Serialize structured metadata so log.error('msg', { error }) actually
      // surfaces the error in stdout. Without this, second-arg objects are
      // silently dropped by the formatter and failures look mysterious in CI.
      // The WeakSet drops circular refs: Axios errors carry a ClientRequest
      // whose req/res close a cycle, and an unguarded JSON.stringify would
      // throw mid-log and surface as an unhandled 500 instead of the error.
      const seen = new WeakSet<object>();
      const meta = Object.keys(rest).length
        ? ' ' +
          JSON.stringify(rest, (_k: string, v: unknown) => {
            if (v instanceof Error) return { name: v.name, message: v.message, stack: v.stack };
            if (typeof v === 'object' && v !== null) {
              if (seen.has(v)) return '[Circular]';
              seen.add(v);
            }
            return v;
          })
        : '';
      return `${timestamp} ${level.toUpperCase().padEnd(5)} ${svc} ${message}${meta}`;
    })
  ),
  transports: [
    new winston.transports.Console(),
    new SentryWinstonTransport({
      format: winston.format.combine(errorsToText(), redactForGlitchTip()),
    }),
  ],
});

export const createLogger = (service: string): winston.Logger => logger.child({ service });
export default logger;
