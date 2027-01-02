import { createHash } from 'node:crypto';
import { Resolver } from 'node:dns/promises';

import { dkimVerify } from 'mailauth/lib/dkim/verify';
import { simpleParser, type ParsedMail as MimeMail } from 'mailparser';

import { createLogger } from '../../utils/logger.js';

import { isAligned, lower, type DkimVerdict } from './authenticity.js';
import { headerBlock, headerFields, type HeaderField } from './headerBlock.js';
import { senderAddress } from './senderAddress.js';

const log = createLogger('mailInbox');

/** A larger mail is not decoded: only its header block is read. */
export const MAX_MAIL_BYTES = 25 * 1024 * 1024;

/** `message_key` sits in a btree index, which has a size limit per entry. */
const MAX_MESSAGE_ID_LENGTH = 500;

/**
 * Headers RFC 5322 and MIME allow once. DKIM checks the bottom-most of a name while
 * mailparser and the message key take the first, so a second one could be put on top of
 * a signed mail: such a mail has no sender.
 */
const SINGLE_HEADERS = [
  'subject',
  'message-id',
  'date',
  'sender',
  'reply-to',
  'to',
  'cc',
  'content-type',
  'content-transfer-encoding',
  'mime-version',
];

/**
 * Converting HTML to text is synchronous and runs in the process that hands out the
 * connections, for strangers' mails too: longer HTML is not converted.
 */
export const MAX_HTML_LENGTH = 500_000;

const PARSER_OPTIONS = { skipImageLinks: true, skipTextToHtml: true, skipTextLinks: true };

/** The text of a mail that could not be read, which must not look like an empty one. */
export const UNREADABLE_TEXT = 'Der Inhalt dieser Mail ließ sich nicht lesen.';

/** For all lookups of one mail together: mailauth checks up to 10 signatures one by one. */
const DNS_DEADLINE_MS = 8_000;

export interface ParsedMail {
  /** Message-ID without <>, else 'sha256:' + hash of the raw mail. */
  messageKey: string;
  /** Lowercase, exactly one address; '' if there is none or more than one. */
  fromAddress: string;
  fromDomain: string;
  subject: string | null;
  /** Null without a signature for `fromDomain` that covers it: anyone could have set it. */
  sentAt: Date | null;
  text: string;
  autoSubmitted: boolean;
  /** Every Authentication-Results value, unfolded, without the header name. */
  authResultsHeaders: string[];
  dkim: DkimVerdict[];
  /**
   * No signature for `fromDomain` passed, and for one of them the DNS gave no answer
   * (a missing key is an answer): a later check may pass.
   */
  dkimUndecided: boolean;
  attachments: { name: string; mimeType: string; content: Buffer }[];
}

type DkimResolver = NonNullable<NonNullable<Parameters<typeof dkimVerify>[1]>['resolver']>;

const lookupTimedOut = () => Object.assign(new Error('DNS deadline passed'), { code: 'ETIMEOUT' });

/**
 * The DNS of one mail. The sender picks the names that are looked up: their name servers
 * must not hold up the queue, so each lookup is bounded and all of them share one
 * deadline. `stop` cancels what still runs. The DKIM check asks for TXT records only.
 */
function mailResolver(replacement: DkimResolver | null) {
  const dns = replacement ? null : new Resolver({ timeout: 2000, tries: 2 });
  const lookup: DkimResolver = replacement ?? ((name) => dns!.resolveTxt(name));
  let expired = false;
  let expire = () => {};
  const deadline = new Promise<never>((_resolve, reject) => {
    expire = () => {
      expired = true;
      // Before the cancel, so that a running lookup ends with the timeout too.
      reject(lookupTimedOut());
      dns?.cancel();
    };
  });
  deadline.catch(() => {});
  const timer = setTimeout(expire, DNS_DEADLINE_MS);
  const resolve: DkimResolver = (...args) =>
    expired ? Promise.reject(lookupTimedOut()) : Promise.race([lookup(...args), deadline]);
  return {
    resolve,
    stop: () => {
      clearTimeout(timer);
      dns?.cancel();
    },
  };
}

/** Postgres rejects NUL characters in TEXT. */
const withoutNul = (text: string) => text.replaceAll('\u0000', '');

/** Name and code only: the message of a parser error may quote the mail. */
function logFailure(step: string, error: unknown, bytes: number): void {
  log.warn(`[mailInbox] ${step} failed`, {
    errorName: error instanceof Error ? error.name : typeof error,
    errorCode: (error as { code?: unknown } | null)?.code ?? null,
    bytes,
  });
}

/**
 * `null` instead of a rejection: a mail that throws would be fetched again forever.
 * mailparser's limit counts per HTML part, and a mail can have a thousand of them. So the
 * first pass converts none (`textConversionError` if one was needed), and a second one
 * follows only if all of them together are short enough.
 */
async function parseMime(source: Buffer): Promise<MimeMail | null> {
  try {
    const mail = await simpleParser(source, { ...PARSER_OPTIONS, maxHtmlLengthToParse: 0 });
    if (!mail.textConversionError || !mail.html || mail.html.length > MAX_HTML_LENGTH) return mail;
    return await simpleParser(source, PARSER_OPTIONS);
  } catch (error) {
    logFailure('parsing the mail', error, source.length);
    return null;
  }
}

const wordsOf = (text: string) => new Set(text.toLowerCase().match(/\p{L}{3,}/gu));

/** Whether at least half of the words of the HTML body are in the text. */
function covers(text: string, fromHtml: string): boolean {
  // The converter adds link targets and image sources in brackets.
  const wanted = wordsOf(fromHtml.replace(/\[[^[\]\n]*\]/g, ' '));
  // No word to compare, as in „Ja, 5 €“: then the whole of it has to be there.
  if (wanted.size === 0) return text.includes(fromHtml.trim());
  const found = wordsOf(text);
  return [...wanted].filter((word) => found.has(word)).length * 2 >= wanted.size;
}

/**
 * mailparser converts HTML only in some structures: not for an HTML-only alternative,
 * and not next to an empty text part. Its text can then be empty, or only an appended
 * footer. As the root of its own message the HTML is always converted.
 */
async function bodyText(mail: MimeMail): Promise<string> {
  const text = mail.text ?? '';
  if (!mail.html) return text;
  const asRoot = await parseMime(
    Buffer.from(`Content-Type: text/html; charset=utf-8\r\n\r\n${mail.html}`)
  );
  const fromHtml = asRoot?.text ?? '';
  // Too deeply nested or too long for the converter.
  if (!asRoot || asRoot.textConversionError) {
    if (!text.trim()) return UNREADABLE_TEXT;
    // Set if mailparser needed that HTML too: then the text part is not the whole mail.
    return mail.textConversionError ? `${UNREADABLE_TEXT}\n\n${text}` : text;
  }
  if (!text.trim()) return fromHtml;
  return covers(text, fromHtml) ? text : `${fromHtml}\n\n${text}`;
}

/**
 * Whether the top-level Content-Type belongs to this body, for a mail whose signature does
 * not cover it (Gmail's do not). The signed body holds the boundary lines: another boundary,
 * or none, would show other parts than the sender sent.
 */
function typeFitsBody(mail: MimeMail | null, body: Buffer): boolean {
  // Not read, so no part of it is shown.
  if (!mail) return true;
  const text = body.toString('latin1');
  const start = text.startsWith('--') ? 0 : text.indexOf('\n--') + 1;
  const end = text.indexOf('\n', start);
  const delimiter = text.startsWith('--', start)
    ? text.slice(start, end === -1 ? undefined : end).trimEnd()
    : '';

  // Parsed by the library that also splits the body.
  const type = mail.headers.get('content-type') as
    { value?: string; params?: { boundary?: string } } | undefined;
  if (type?.value?.toLowerCase().startsWith('multipart/')) {
    return delimiter !== '' && delimiter === `--${type.params?.boundary ?? ''}`;
  }
  return delimiter.length <= 2 || !text.trimEnd().endsWith(`\n${delimiter}--`);
}

interface DkimCheck {
  dkim: DkimVerdict[];
  /** Domains with a passing signature that covers the Date. */
  datedBy: string[];
  /** The one From address mailauth sees, '' if it sees none or more; null: no check ran. */
  signedFrom: string | null;
  /** Signing domains whose key lookup got no answer. */
  unanswered: string[];
}

const NOT_CHECKED: DkimCheck = { dkim: [], datedBy: [], signedFrom: null, unanswered: [] };

/** `mustSign`: lowercase header names a signature has to cover to count. */
async function verifyDkim(
  raw: Buffer,
  mustSign: string[],
  replacement: DkimResolver | null
): Promise<DkimCheck> {
  const lookups = mailResolver(replacement);
  try {
    const { results, fromFields, fromSyntax, headerFrom } = await dkimVerify(raw, {
      resolver: lookups.resolve,
      minBitLength: 1024,
      rejectRsaSha1: true,
      maxSignatures: 10,
    });
    const oneFrom = fromFields === 1 && fromSyntax !== 'invalid' && headerFrom.length === 1;
    const datedBy: string[] = [];
    const dkim = results.flatMap((result) => {
      if (!result.signingDomain) return [];
      // With l= anyone can append to the body without breaking the signature.
      const wholeBody =
        !result.canonBodyLengthLimited ||
        (typeof result.canonBodyLengthTotal === 'number' &&
          result.canonBodyLength === result.canonBodyLengthTotal);
      // The headers that were hashed. One left out of h= can be replaced at will.
      const signed = new Set(
        (result.signingHeaders?.keys ?? '').split(':').map((name) => lower(name.trim()))
      );
      const domain = lower(result.signingDomain);
      const pass =
        result.status.result === 'pass' && wholeBody && mustSign.every((n) => signed.has(n));
      if (pass && signed.has('date')) datedBy.push(domain);
      return [{ domain, pass }];
    });
    // mailauth reports a missing key as 'neutral', every other lookup failure as 'temperror'.
    const unanswered = results.flatMap((result) =>
      result.status.result === 'temperror' && result.signingDomain ? [result.signingDomain] : []
    );
    return { dkim, datedBy, signedFrom: oneFrom ? lower(headerFrom[0]) : '', unanswered };
  } catch (error) {
    logFailure('the DKIM check', error, raw.length);
    return NOT_CHECKED;
  } finally {
    lookups.stop();
  }
}

const valuesOf = (fields: HeaderField[], name: string) =>
  fields.filter((field) => field.name === name).map((field) => field.value);

function messageKeyOf(fields: HeaderField[], raw: Buffer): string {
  const value = withoutNul(valuesOf(fields, 'message-id')[0] ?? '').trim();
  const id = (/<([^<>]*)>/.exec(value)?.[1] ?? value).trim();
  if (id && id.length <= MAX_MESSAGE_ID_LENGTH) return id;
  return `sha256:${createHash('sha256').update(raw).digest('hex')}`;
}

/** From the raw field: mailparser puts the current time where it cannot read a date. */
function sentAtOf(fields: HeaderField[]): Date | null {
  const date = new Date(valuesOf(fields, 'date')[0]?.trim() ?? '');
  const year = date.getUTCFullYear();
  // NaN fails both comparisons.
  return year >= 1970 && year <= 9999 ? date : null;
}

function isAutoSubmitted(fields: HeaderField[]): boolean {
  const auto = valuesOf(fields, 'auto-submitted').some(
    (value) => value.split(/[;(]/)[0].trim().toLowerCase() !== 'no'
  );
  const bulk = valuesOf(fields, 'precedence').some((value) =>
    ['bulk', 'junk', 'list'].includes(value.trim().toLowerCase())
  );
  // The topmost one is our mail server's. A missing Return-Path is not an empty one.
  const bounce = valuesOf(fields, 'return-path')[0]?.trim() === '<>';
  return auto || bulk || bounce;
}

/** Never rejects for a malformed mail. `options.resolver` replaces DNS in tests. */
export async function parseMail(
  raw: Buffer,
  options: { resolver?: DkimResolver } = {}
): Promise<ParsedMail> {
  const headers = headerBlock(raw);
  const { fields, malformed } = headerFields(headers.toString('utf-8'));

  const tooLarge = raw.length > MAX_MAIL_BYTES;
  const full = tooLarge ? null : await parseMime(raw);
  // Too large or broken: the headers alone still give the subject.
  const mail = full ?? (await parseMime(headers));

  // Not Message-ID: some signers leave it out.
  const mustSign = ['from'];
  if (valuesOf(fields, 'subject').length > 0) mustSign.push('subject');
  if (!typeFitsBody(full, raw.subarray(headers.length))) mustSign.push('content-type');
  const { dkim, datedBy, signedFrom, unanswered } = tooLarge
    ? NOT_CHECKED
    : await verifyDkim(raw, mustSign, options.resolver ?? null);

  // The From we report has to be the one a signature covers: any doubt means no sender.
  const from = valuesOf(fields, 'from');
  const repeated = SINGLE_HEADERS.some((name) => valuesOf(fields, name).length > 1);
  const ours = !malformed && !repeated && from.length === 1 ? senderAddress(from[0]) : '';
  const fromAddress = signedFrom === null || signedFrom === ours ? ours : '';
  const fromDomain = fromAddress.slice(fromAddress.indexOf('@') + 1);

  return {
    messageKey: messageKeyOf(fields, raw),
    fromAddress,
    fromDomain,
    subject: mail?.subject ? withoutNul(mail.subject) : null,
    sentAt: datedBy.some((domain) => isAligned(fromDomain, domain)) ? sentAtOf(fields) : null,
    // `full` is null without being too large: the parser rejected the mail.
    text: full ? withoutNul(await bodyText(full)) : tooLarge ? '' : UNREADABLE_TEXT,
    autoSubmitted: isAutoSubmitted(fields),
    authResultsHeaders: valuesOf(fields, 'authentication-results'),
    dkim,
    dkimUndecided:
      unanswered.some((domain) => isAligned(fromDomain, domain)) &&
      !dkim.some(({ domain, pass }) => pass && isAligned(fromDomain, domain)),
    attachments: (full?.attachments ?? []).map((attachment) => ({
      // A mail forwarded as attachment usually has no file name.
      name: withoutNul(
        attachment.filename ||
          (attachment.contentType === 'message/rfc822' ? 'weitergeleitet.eml' : 'anhang')
      ),
      mimeType: withoutNul(attachment.contentType),
      content: attachment.content,
    })),
  };
}
