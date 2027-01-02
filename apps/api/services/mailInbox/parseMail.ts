import { createHash } from 'node:crypto';

import { dkimVerify } from 'mailauth/lib/dkim/verify';
import { simpleParser, type ParsedMail as MimeMail } from 'mailparser';

import { createLogger } from '../../utils/logger.js';

import { lower, type DkimVerdict } from './authenticity.js';
import { headerBlock, headerFields, type HeaderField } from './headerBlock.js';
import { senderAddress } from './senderAddress.js';

const log = createLogger('mailInbox');

/** A larger mail is not decoded: only its header block is read. */
export const MAX_MAIL_BYTES = 25 * 1024 * 1024;

/** `message_key` sits in a btree index, which has a size limit per entry. */
const MAX_MESSAGE_ID_LENGTH = 500;

const PARSER_OPTIONS = { skipImageLinks: true, skipTextToHtml: true, skipTextLinks: true };

export interface ParsedMail {
  /** Message-ID without <>, else 'sha256:' + hash of the raw mail. */
  messageKey: string;
  /** Lowercase, exactly one address; '' if there is none or more than one. */
  fromAddress: string;
  fromDomain: string;
  subject: string | null;
  sentAt: Date | null;
  text: string;
  autoSubmitted: boolean;
  /** Every Authentication-Results value, unfolded, without the header name. */
  authResultsHeaders: string[];
  rawHeaders: string;
  dkim: DkimVerdict[];
  attachments: { name: string; mimeType: string; content: Buffer }[];
}

type DkimResolver = NonNullable<Parameters<typeof dkimVerify>[1]>['resolver'];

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

/** `null` instead of a rejection: a mail that throws would be fetched again forever. */
async function parseMime(source: Buffer): Promise<MimeMail | null> {
  try {
    return await simpleParser(source, PARSER_OPTIONS);
  } catch (error) {
    logFailure('parsing the mail', error, source.length);
    return null;
  }
}

/**
 * mailparser converts HTML only in some structures: not for an HTML-only alternative,
 * and not next to an empty text part. As the root of its own message it always does.
 */
async function bodyText(mail: MimeMail): Promise<string> {
  if (mail.text?.trim()) return mail.text;
  if (!mail.html) return '';
  const asRoot = await parseMime(
    Buffer.from(`Content-Type: text/html; charset=utf-8\r\n\r\n${mail.html}`)
  );
  return asRoot?.text ?? '';
}

async function verifyDkim(raw: Buffer, resolver: DkimResolver): Promise<DkimVerdict[]> {
  try {
    const { results } = await dkimVerify(raw, {
      resolver,
      minBitLength: 1024,
      rejectRsaSha1: true,
      maxSignatures: 10,
    });
    return results.flatMap((result) => {
      if (!result.signingDomain) return [];
      // With l= anyone can append to the body without breaking the signature.
      const wholeBody =
        !result.canonBodyLengthLimited ||
        (typeof result.canonBodyLengthTotal === 'number' &&
          result.canonBodyLength === result.canonBodyLengthTotal);
      return [
        {
          domain: lower(result.signingDomain),
          pass: result.status.result === 'pass' && wholeBody,
        },
      ];
    });
  } catch (error) {
    logFailure('the DKIM check', error, raw.length);
    return [];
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
  const rawHeaders = headers.toString('utf-8');
  const fields = headerFields(rawHeaders);

  const tooLarge = raw.length > MAX_MAIL_BYTES;
  const full = tooLarge ? null : await parseMime(raw);
  // Too large or broken: the headers alone still give the subject.
  const mail = full ?? (await parseMime(headers));

  const from = valuesOf(fields, 'from');
  const fromAddress = from.length === 1 ? senderAddress(from[0]) : '';

  return {
    messageKey: messageKeyOf(fields, raw),
    fromAddress,
    fromDomain: fromAddress.slice(fromAddress.indexOf('@') + 1),
    subject: mail?.subject ? withoutNul(mail.subject) : null,
    sentAt: sentAtOf(fields),
    text: full ? withoutNul(await bodyText(full)) : '',
    autoSubmitted: isAutoSubmitted(fields),
    authResultsHeaders: valuesOf(fields, 'authentication-results'),
    rawHeaders,
    dkim: tooLarge ? [] : await verifyDkim(raw, options.resolver),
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
