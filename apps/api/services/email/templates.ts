import { type ContentSyncFinding, describeContentSyncFinding } from '@gruenerator/contracts';
import { escapeHtml } from '@gruenerator/shared/utils';

import { BRAND, PRIMARY_URL } from '../../config/domains.js';
import { CURRENT_PRODUCT } from '../../config/product.js';

// The Grünerator has its own colours, logo and party tagline. Every other
// product gets a neutral look with its name set as text.
const isGruenerator = CURRENT_PRODUCT.id === 'gruenerator';

export const PRIMARY_COLOR = isGruenerator ? '#316049' : '#1F5F8B';
export const HEADER_BG_COLOR = isGruenerator ? '#F5F1E9' : '#F1F5F9';
export const LOGO_URL = isGruenerator ? `${PRIMARY_URL}/images/gruenerator_logo_gruen.svg` : null;
const BORDER_COLOR = isGruenerator ? '#e8e2d0' : '#dde4ec';
const CHIP_BG_COLOR = isGruenerator ? '#eef2ee' : '#e8f0f6';
const TAGLINE = isGruenerator ? 'KI-Werkzeuge für Grüne' : 'KI-Werkzeuge für Vereine und Verbände';

export { escapeHtml };

export function baseLayout(content: string): string {
  const brand = LOGO_URL
    ? `<img src="${LOGO_URL}" alt="${escapeHtml(BRAND.name)}" width="180" style="max-width:180px;height:auto;" />`
    : `<span style="font-family:Raleway,Helvetica,Arial,sans-serif;font-size:24px;font-weight:700;color:${PRIMARY_COLOR};">${escapeHtml(BRAND.name)}</span>`;
  const taglineHtml = TAGLINE.replaceAll('ü', '&uuml;').replaceAll('ä', '&auml;');
  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(BRAND.name)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f4f4f4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f4f4f4;">
    <tr>
      <td align="center" style="padding:24px 16px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:8px;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:${HEADER_BG_COLOR};padding:24px 32px;text-align:center;border-bottom:1px solid ${BORDER_COLOR};">
              ${brand}
            </td>
          </tr>
          <!-- Content -->
          <tr>
            <td style="padding:32px;">
              ${content}
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:24px 32px;border-top:1px solid #e5e5e5;text-align:center;color:#666666;font-size:12px;line-height:1.5;">
              <p style="margin:0;">${escapeHtml(BRAND.name)} &mdash; ${taglineHtml}</p>
              <p style="margin:4px 0 0 0;">
                <a href="${PRIMARY_URL}" style="color:${PRIMARY_COLOR};text-decoration:none;">${PRIMARY_URL.replace('https://', '')}</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

// ----- Shared rich-notification building blocks -----

/** Format an ISO date (or yyyy-mm-dd) as dd.MM.yyyy; pass through unparseable input. */
export function formatDueDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    timeZone: 'Europe/Berlin',
  });
}

function renderCtaBlock(url: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 24px auto;">
      <tr>
        <td style="background-color:${PRIMARY_COLOR};border-radius:6px;">
          <a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 28px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">
            ${escapeHtml(label)}
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;color:#666666;line-height:1.5;">
      Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:<br>
      <a href="${escapeHtml(url)}" style="color:${PRIMARY_COLOR};word-break:break-all;">${escapeHtml(url)}</a>
    </p>`;
}

// Status/label colours are user-editable and land in a CSS `style` value, where
// escapeHtml does NOT neutralize CSS metacharacters (; : ( ) }). Allow only a
// hex or rgb(a) literal; anything else drops the colour dot rather than inject CSS.
function safeCssColor(color: string | undefined): string | null {
  if (!color) return null;
  const trimmed = color.trim();
  return /^#[0-9a-fA-F]{3,8}$|^rgba?\([\d.,\s%]+\)$/.test(trimmed) ? trimmed : null;
}

function renderChip(label: string, color?: string): string {
  const safeColor = safeCssColor(color);
  const dot = safeColor
    ? `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background-color:${safeColor};margin-right:6px;vertical-align:middle;"></span>`
    : '';
  return `<span style="display:inline-block;background-color:${CHIP_BG_COLOR};color:${PRIMARY_COLOR};font-size:12px;font-weight:600;padding:4px 10px;border-radius:12px;margin:0 6px 6px 0;">${dot}${escapeHtml(label)}</span>`;
}

export interface ResourcePreviewCardParams {
  title: string;
  chips?: string[];
  /** Per-chip color dots, index-aligned with `chips` (e.g. status color). */
  chipColors?: (string | undefined)[];
  snippet?: string | null;
  /** A quoted line \u2014 e.g. a comment's full text or an attachment filename. */
  eventLine?: string | null;
}

/** A bordered, card-styled preview block reused by board and document emails. */
function renderResourcePreviewCard(params: ResourcePreviewCardParams): string {
  const { title, chips = [], chipColors = [], snippet, eventLine } = params;

  const chipsBlock = chips.length
    ? `<div style="margin:0 0 4px 0;">${chips.map((c, i) => renderChip(c, chipColors[i])).join('')}</div>`
    : '';

  const snippetBlock = snippet
    ? `<p style="margin:8px 0 0 0;font-size:14px;color:#666666;line-height:1.5;">${escapeHtml(snippet)}</p>`
    : '';

  const eventBlock = eventLine
    ? `<p style="margin:10px 0 0 0;padding:10px 12px;background-color:#ffffff;border-left:3px solid ${PRIMARY_COLOR};font-size:14px;color:#444444;line-height:1.5;">${escapeHtml(eventLine)}</p>`
    : '';

  return `<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin:0 0 24px 0;">
      <tr>
        <td style="padding:16px 18px;background-color:#fafafa;border:1px solid ${BORDER_COLOR};border-radius:8px;">
          <p style="margin:0 0 8px 0;font-size:16px;font-weight:700;color:#333333;line-height:1.4;">${escapeHtml(title)}</p>
          ${chipsBlock}
          ${snippetBlock}
          ${eventBlock}
        </td>
      </tr>
    </table>`;
}

export interface DocumentShareTemplateParams {
  recipientName: string;
  senderName: string;
  documentTitle: string;
  documentUrl: string;
  permissionLevel: string;
  documentPreview?: string | null;
}

export function renderDocumentShareTemplate(params: DocumentShareTemplateParams): {
  html: string;
  text: string;
} {
  const {
    recipientName,
    senderName,
    documentTitle,
    documentUrl,
    permissionLevel,
    documentPreview,
  } = params;

  const levelLabel =
    permissionLevel === 'editor'
      ? 'Bearbeiten'
      : permissionLevel === 'owner'
        ? 'Eigent\u00fcmer*in'
        : 'Lesen';

  const previewCard = renderResourcePreviewCard({
    title: documentTitle,
    chips: [`Berechtigung: ${levelLabel}`],
    snippet: documentPreview ?? null,
  });

  const content = `
    <h1 style="margin:0 0 16px 0;font-size:20px;color:#333333;">Dokument geteilt</h1>
    <p style="margin:0 0 16px 0;font-size:15px;color:#555555;line-height:1.6;">
      Hallo ${escapeHtml(recipientName)},
    </p>
    <p style="margin:0 0 20px 0;font-size:15px;color:#555555;line-height:1.6;">
      <strong>${escapeHtml(senderName)}</strong> hat ein Dokument mit dir geteilt:
    </p>
    ${previewCard}
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 24px auto;">
      <tr>
        <td style="background-color:${PRIMARY_COLOR};border-radius:6px;">
          <a href="${escapeHtml(documentUrl)}" style="display:inline-block;padding:12px 28px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">
            Dokument &ouml;ffnen
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;color:#666666;line-height:1.5;">
      Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:<br>
      <a href="${escapeHtml(documentUrl)}" style="color:${PRIMARY_COLOR};word-break:break-all;">${escapeHtml(documentUrl)}</a>
    </p>`;

  const text = `Dokument geteilt

Hallo ${recipientName},

${senderName} hat das Dokument "${documentTitle}" mit dir geteilt (Berechtigung: ${levelLabel}).${
    documentPreview ? `\n\n${documentPreview}` : ''
  }

Dokument öffnen: ${documentUrl}

--
${BRAND.name} — ${TAGLINE}
${PRIMARY_URL}`;

  return { html: baseLayout(content), text };
}

export interface GenericNotificationTemplateParams {
  recipientName?: string;
  title: string;
  body: string | null;
  actionUrl?: string | null;
  actionLabel?: string;
}

export function renderGenericNotificationTemplate(params: GenericNotificationTemplateParams): {
  html: string;
  text: string;
} {
  const { recipientName, title, body, actionUrl, actionLabel = `In ${BRAND.name} öffnen` } = params;

  const greeting = recipientName
    ? `<p style="margin:0 0 16px 0;font-size:15px;color:#555555;line-height:1.6;">Hallo ${escapeHtml(recipientName)},</p>`
    : '';

  const bodyBlock = body
    ? `<p style="margin:0 0 24px 0;font-size:15px;color:#555555;line-height:1.6;">${escapeHtml(body)}</p>`
    : '';

  const ctaBlock = actionUrl
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto 24px auto;">
      <tr>
        <td style="background-color:${PRIMARY_COLOR};border-radius:6px;">
          <a href="${escapeHtml(actionUrl)}" style="display:inline-block;padding:12px 28px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;">
            ${escapeHtml(actionLabel)}
          </a>
        </td>
      </tr>
    </table>
    <p style="margin:0;font-size:13px;color:#666666;line-height:1.5;">
      Falls der Button nicht funktioniert, kopiere diesen Link in deinen Browser:<br>
      <a href="${escapeHtml(actionUrl)}" style="color:${PRIMARY_COLOR};word-break:break-all;">${escapeHtml(actionUrl)}</a>
    </p>`
    : '';

  const content = `
    <h1 style="margin:0 0 16px 0;font-size:20px;color:#333333;">${escapeHtml(title)}</h1>
    ${greeting}
    ${bodyBlock}
    ${ctaBlock}`;

  const greetingText = recipientName ? `Hallo ${recipientName},\n\n` : '';
  const bodyText = body ? `${body}\n\n` : '';
  const ctaText = actionUrl ? `${actionLabel}: ${actionUrl}\n\n` : '';

  const text = `${title}

${greetingText}${bodyText}${ctaText}--
${BRAND.name} — ${TAGLINE}
${PRIMARY_URL}`;

  return { html: baseLayout(content), text };
}

// ----- Group invite template -----

export interface GroupInviteTemplateParams {
  /** The group ("Gruppe") the recipient is being invited to. */
  groupName: string;
  /** Display name of the person sending the invite. */
  inviterName: string;
  /** Absolute join link (/join-group/<token>). */
  joinUrl: string;
}

export function renderGroupInviteTemplate(params: GroupInviteTemplateParams): {
  html: string;
  text: string;
} {
  const { groupName, inviterName, joinUrl } = params;

  const content = `
    <h1 style="margin:0 0 16px 0;font-size:20px;color:#333333;">Einladung zum Projekt „${escapeHtml(groupName)}"</h1>
    <p style="margin:0 0 16px 0;font-size:15px;color:#555555;line-height:1.6;">
      <strong>${escapeHtml(inviterName)}</strong> hat dich eingeladen, dem Projekt
      <strong>${escapeHtml(groupName)}</strong> in ${escapeHtml(BRAND.name)} beizutreten.
    </p>
    <p style="margin:0 0 24px 0;font-size:15px;color:#555555;line-height:1.6;">
      In einem Projekt teilt ihr Chats, Anweisungen und Wissen an einem gemeinsamen Ort —
      ideal für die Zusammenarbeit im Team.
    </p>
    ${renderCtaBlock(joinUrl, 'Projekt beitreten')}`;

  const text = `Einladung zum Projekt „${groupName}"

${inviterName} hat dich eingeladen, dem Projekt "${groupName}" in ${BRAND.name} beizutreten.
In einem Projekt teilt ihr Chats, Anweisungen und Wissen an einem gemeinsamen Ort.

Projekt beitreten: ${joinUrl}

--
${BRAND.name} — ${TAGLINE}
${PRIMARY_URL}`;

  return { html: baseLayout(content), text };
}

// ----- Mail-Eingang sender confirmation -----

export interface MailInboxConfirmTemplateParams {
  /** Absolute confirmation link; valid once, for 24 hours. */
  confirmUrl: string;
}

export function renderMailInboxConfirmTemplate(params: MailInboxConfirmTemplateParams): {
  html: string;
  text: string;
} {
  const { confirmUrl } = params;
  const request = `Du hast in ${BRAND.name} diese Adresse als Absender für den Mail-Eingang eingetragen. Bestätige sie, damit du von hier aus Mails dorthin weiterleiten kannst. Der Link ist 24 Stunden gültig.`;
  const ignore = 'Wenn du das nicht warst, ignoriere diese Mail.';

  const content = `
    <h1 style="margin:0 0 16px 0;font-size:20px;color:#333333;">Absender bestätigen</h1>
    <p style="margin:0 0 24px 0;font-size:15px;color:#555555;line-height:1.6;">${escapeHtml(request)}</p>
    ${renderCtaBlock(confirmUrl, 'Absender bestätigen')}
    <p style="margin:16px 0 0 0;font-size:13px;color:#666666;line-height:1.5;">${ignore}</p>`;

  const text = `Absender bestätigen

${request}

Absender bestätigen: ${confirmUrl}

${ignore}

--
${BRAND.name} — ${TAGLINE}
${PRIMARY_URL}`;

  return { html: baseLayout(content), text };
}

// ----- Rich board notification template -----

export interface BoardNotificationTemplateParams {
  recipientName?: string;
  /** The notification headline, e.g. "Moritz hat dir eine Aufgabe zugewiesen". */
  title: string;
  actionUrl?: string | null;
  actionLabel?: string;
  cardTitle?: string | null;
  boardTitle?: string | null;
  descriptionSnippet?: string | null;
  statusLabel?: string | null;
  statusColor?: string | null;
  dueDate?: string | null;
  assigneeNames?: string[];
  labelNames?: string[];
  /** Full comment text / attachment filename — the "what happened" line. */
  eventText?: string | null;
}

export function renderBoardNotificationTemplate(params: BoardNotificationTemplateParams): {
  html: string;
  text: string;
} {
  const {
    recipientName,
    title,
    actionUrl,
    actionLabel = 'Aufgabe öffnen',
    cardTitle,
    boardTitle,
    descriptionSnippet,
    statusLabel,
    statusColor,
    dueDate,
    assigneeNames = [],
    labelNames = [],
    eventText,
  } = params;

  const chips: string[] = [];
  const chipColors: (string | undefined)[] = [];
  if (boardTitle) {
    chips.push(boardTitle);
    chipColors.push(undefined);
  }
  if (dueDate) {
    chips.push(`Fällig ${formatDueDate(dueDate)}`);
    chipColors.push(undefined);
  }
  if (statusLabel) {
    chips.push(statusLabel);
    chipColors.push(statusColor ?? undefined);
  }
  if (assigneeNames.length) {
    chips.push(
      assigneeNames.length <= 2 ? assigneeNames.join(', ') : `${assigneeNames.length} Personen`
    );
    chipColors.push(undefined);
  }
  for (const label of labelNames) {
    chips.push(label);
    chipColors.push(undefined);
  }

  const previewCard = renderResourcePreviewCard({
    title: cardTitle || boardTitle || 'Aufgabe',
    chips,
    chipColors,
    snippet: descriptionSnippet ?? null,
    eventLine: eventText ?? null,
  });

  const greeting = recipientName
    ? `<p style="margin:0 0 16px 0;font-size:15px;color:#555555;line-height:1.6;">Hallo ${escapeHtml(recipientName)},</p>`
    : '';

  const content = `
    <h1 style="margin:0 0 16px 0;font-size:20px;color:#333333;">${escapeHtml(title)}</h1>
    ${greeting}
    ${previewCard}
    ${actionUrl ? renderCtaBlock(actionUrl, actionLabel) : ''}`;

  const textChips = chips.length ? `${chips.join(' · ')}\n` : '';
  const text = `${title}

${recipientName ? `Hallo ${recipientName},\n\n` : ''}${cardTitle || boardTitle || 'Aufgabe'}
${textChips}${descriptionSnippet ? `${descriptionSnippet}\n` : ''}${eventText ? `\n${eventText}\n` : ''}${
    actionUrl ? `\n${actionLabel}: ${actionUrl}\n` : ''
  }
--
${BRAND.name} — ${TAGLINE}
${PRIMARY_URL}`;

  return { html: baseLayout(content), text };
}

// ----- Rich document notification template (permission changed / revoked / group share) -----

export interface DocumentNotificationTemplateParams {
  recipientName?: string;
  title: string;
  /** The explanatory sentence (e.g. "Dein Zugriff auf X wurde entfernt"). */
  body?: string | null;
  actionUrl?: string | null;
  actionLabel?: string;
  docTitle?: string | null;
  actorName?: string | null;
  permissionLabel?: string | null;
  previewSnippet?: string | null;
}

export function renderDocumentNotificationTemplate(params: DocumentNotificationTemplateParams): {
  html: string;
  text: string;
} {
  const {
    recipientName,
    title,
    body,
    actionUrl,
    actionLabel = 'Dokument öffnen',
    docTitle,
    actorName,
    permissionLabel,
    previewSnippet,
  } = params;

  const chips: string[] = [];
  if (actorName) chips.push(`von ${actorName}`);
  if (permissionLabel) chips.push(permissionLabel);

  const previewCard = renderResourcePreviewCard({
    title: docTitle || 'Dokument',
    chips,
    snippet: previewSnippet ?? null,
  });

  const greeting = recipientName
    ? `<p style="margin:0 0 16px 0;font-size:15px;color:#555555;line-height:1.6;">Hallo ${escapeHtml(recipientName)},</p>`
    : '';

  const bodyBlock = body
    ? `<p style="margin:0 0 20px 0;font-size:15px;color:#555555;line-height:1.6;">${escapeHtml(body)}</p>`
    : '';

  const content = `
    <h1 style="margin:0 0 16px 0;font-size:20px;color:#333333;">${escapeHtml(title)}</h1>
    ${greeting}
    ${bodyBlock}
    ${previewCard}
    ${actionUrl ? renderCtaBlock(actionUrl, actionLabel) : ''}`;

  const textChips = chips.length ? `${chips.join(' · ')}\n` : '';
  const text = `${title}

${recipientName ? `Hallo ${recipientName},\n\n` : ''}${body ? `${body}\n\n` : ''}${docTitle || 'Dokument'}
${textChips}${previewSnippet ? `${previewSnippet}\n` : ''}${
    actionUrl ? `\n${actionLabel}: ${actionUrl}\n` : ''
  }
--
${BRAND.name} — ${TAGLINE}
${PRIMARY_URL}`;

  return { html: baseLayout(content), text };
}

export interface ContentSyncSourceResult {
  name: string;
  status: 'success' | 'failed';
  stored: number;
  updated: number;
  skipped: number;
  errors: number;
  /**
   * Stichprobe der Meldungen hinter `errors`, serverseitig gedeckelt. `errors`
   * bleibt die verbindliche Zahl — sind es mehr als hier stehen, sagt die
   * Zeile das ausdrücklich, damit die Liste nicht als vollständig gelesen wird.
   */
  errorSamples?: string[];
  /**
   * Links, die die Quelle selbst noch auflistet, aber nicht mehr ausliefert
   * (403/404/410). Sie stehen bewusst neben den Fehlern und lösen **keine**
   * Mail aus: nichts auf unserer Seite bringt sie je auf 0, eine nächtliche
   * Mail über dieselben vier toten Links wäre genau das Rauschen, gegen das
   * die Trennung antritt. Wer die Seite betreibt, kann sie aber als Einziger
   * reparieren — also stehen sie drin, wenn ohnehin eine Mail rausgeht.
   */
  deadLinks?: number;
  deadLinkSamples?: string[];
  /**
   * KommunalWiki: Punkte gelöschter Wiki-Seiten, die der Lauf entfernt hat,
   * und — wenn nicht aufgeräumt wurde — warum nicht. Ohne den Grund ist ein
   * abgewürgtes Aufräumen von einem Lauf ohne Aufräumbedarf nicht zu
   * unterscheiden: beide melden schlicht nichts.
   */
  pruned?: number;
  pruneSkippedReason?: string;
  duration: number;
  error?: string;
}

export interface ContentSyncTemplateParams {
  timestamp: string;
  totalDuration: number;
  sources: ContentSyncSourceResult[];
  totals: {
    sources: number;
    succeeded: number;
    failed: number;
    stored: number;
    updated: number;
    skipped: number;
    errors: number;
  };
  /**
   * Was das Auslesen gekostet hat. Optional: der in-process-Sync-Router baut
   * dieselben Params ohne Zähler.
   */
  extraction?:
    | {
        documents: number;
        pages: number;
        ocrDocuments: number;
        ocrPages: number;
        redundant: number;
        skipped: { not_modified: number; same_bytes: number; freshly_indexed: number };
      }
    | undefined;
  runUrl?: string | undefined;
  dryRun: boolean;
}

export function renderContentSyncTemplate(params: ContentSyncTemplateParams): {
  html: string;
  text: string;
} {
  const { sources, totals, totalDuration, runUrl, dryRun, extraction } = params;

  const hasFailures = totals.failed > 0 || totals.errors > 0;
  const statusIcon = hasFailures ? '⚠️' : '✅';
  const title = dryRun ? 'Content Sync — Dry Run' : 'Content Sync Report';

  const dateStr = new Date(params.timestamp).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  });

  const sourceRows = sources
    .map((s) => {
      const icon = s.status === 'success' ? '✅' : '❌';
      const bgColor = s.status === 'failed' ? '#fff5f5' : 'transparent';
      return `<tr style="background-color:${bgColor};">
        <td style="padding:8px 12px;border:1px solid #e5e5e5;">${icon} ${escapeHtml(s.name)}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;font-weight:${s.stored > 0 ? '700' : '400'};">${s.stored}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">${s.updated}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">${s.skipped}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;${s.errors > 0 ? 'color:#c00;font-weight:700;' : ''}">${s.errors}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">${s.duration}s</td>
      </tr>${s.error ? `<tr style="background-color:#fff5f5;"><td colspan="6" style="padding:4px 12px;border:1px solid #e5e5e5;color:#c00;font-size:13px;">Fehler: ${escapeHtml(s.error)}</td></tr>` : ''}${
        s.errorSamples?.length
          ? `<tr style="background-color:#fff5f5;"><td colspan="6" style="padding:4px 12px;border:1px solid #e5e5e5;color:#c00;font-size:12px;">${
              s.errorSamples.length < s.errors
                ? `${s.errorSamples.length} von ${s.errors} Fehlern:`
                : 'Fehler:'
            }<ul style="margin:4px 0 0 0;padding-left:18px;">${s.errorSamples
              .map((m) => `<li style="margin:2px 0;">${escapeHtml(m)}</li>`)
              .join('')}</ul></td></tr>`
          : ''
      }${
        s.deadLinkSamples?.length
          ? `<tr><td colspan="6" style="padding:4px 12px;border:1px solid #e5e5e5;color:#666666;font-size:12px;">${
              s.deadLinkSamples.length < (s.deadLinks ?? 0)
                ? `${s.deadLinkSamples.length} von ${s.deadLinks} toten Links (von der Quelle verlinkt, aber nicht mehr abrufbar):`
                : 'Tote Links (von der Quelle verlinkt, aber nicht mehr abrufbar):'
            }<ul style="margin:4px 0 0 0;padding-left:18px;">${s.deadLinkSamples
              .map((m) => `<li style="margin:2px 0;">${escapeHtml(m)}</li>`)
              .join('')}</ul></td></tr>`
          : ''
      }${
        s.pruneSkippedReason
          ? `<tr style="background-color:#fffbe6;"><td colspan="6" style="padding:4px 12px;border:1px solid #e5e5e5;color:#7a5f00;font-size:12px;">Nicht aufger&auml;umt: ${escapeHtml(s.pruneSkippedReason)}</td></tr>`
          : s.pruned
            ? `<tr><td colspan="6" style="padding:4px 12px;border:1px solid #e5e5e5;color:#666666;font-size:12px;">Aufger&auml;umt: ${s.pruned} Punkte gel&ouml;schter Seiten</td></tr>`
            : ''
      }`;
    })
    .join('\n');

  // Dokumente auslesen (PDF.js, bei Scans Mistral-OCR pro Seite) ist der teure
  // Teil des Syncs, und in stored/updated/skipped ist er unsichtbar: ein vor der
  // Extraktion übersprungenes Dokument und ein danach übersprungenes zählen dort
  // gleich, kosten aber sehr verschieden. Deshalb der eigene Block — „Umsonst"
  // ist die Zahl, an der man sieht, ob die Fingerprint-Gatter greifen.
  const extractionBlock = extraction
    ? `
    <h2 style="margin:0 0 12px 0;font-size:16px;color:#333333;">Ausgelesen</h2>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px;font-size:14px;">
      <tr>
        <td style="padding:6px 0;color:#555555;">Dokumente ausgelesen</td>
        <td style="padding:6px 0;color:#333333;font-weight:600;text-align:right;">${extraction.documents} (${extraction.pages} Seiten)</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#555555;">davon per OCR (kostenpflichtig)</td>
        <td style="padding:6px 0;color:#333333;text-align:right;">${extraction.ocrDocuments} (${extraction.ocrPages} Seiten)</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#555555;">Umsonst ausgelesen (Text unver&auml;ndert)</td>
        <td style="padding:6px 0;color:${extraction.redundant > 0 ? '#c60' : '#333333'};font-weight:${extraction.redundant > 0 ? '700' : '400'};text-align:right;">${extraction.redundant}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#555555;">Nicht ausgelesen (Gatter)</td>
        <td style="padding:6px 0;color:${PRIMARY_COLOR};font-weight:700;text-align:right;">${
          extraction.skipped.not_modified +
          extraction.skipped.same_bytes +
          extraction.skipped.freshly_indexed
        }</td>
      </tr>
      <tr>
        <td style="padding:2px 0 6px 0;color:#666666;font-size:12px;" colspan="2">
          304 unver&auml;ndert: ${extraction.skipped.not_modified} &middot;
          gleiche Bytes: ${extraction.skipped.same_bytes} &middot;
          frisch indexiert: ${extraction.skipped.freshly_indexed}
        </td>
      </tr>
    </table>`
    : '';

  const content = `
    <h1 style="margin:0 0 8px 0;font-size:20px;color:#333333;">${statusIcon} ${title}</h1>
    <p style="margin:0 0 24px 0;font-size:14px;color:#666666;">${dateStr} &middot; Dauer: ${totalDuration}s</p>

    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;margin-bottom:24px;font-size:14px;">
      <tr>
        <td style="padding:6px 0;color:#555555;">Quellen</td>
        <td style="padding:6px 0;color:#333333;font-weight:600;text-align:right;">${totals.sources} (${totals.succeeded} ok, ${totals.failed} fehlgeschlagen)</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#555555;">Neue Dokumente</td>
        <td style="padding:6px 0;color:${PRIMARY_COLOR};font-weight:700;text-align:right;font-size:16px;">+${totals.stored}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#555555;">Aktualisiert</td>
        <td style="padding:6px 0;color:#333333;text-align:right;">${totals.updated}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#555555;">&Uuml;bersprungen</td>
        <td style="padding:6px 0;color:#333333;text-align:right;">${totals.skipped}</td>
      </tr>
      <tr>
        <td style="padding:6px 0;color:#555555;">Fehler</td>
        <td style="padding:6px 0;color:${totals.errors > 0 ? '#c00' : '#333333'};font-weight:${totals.errors > 0 ? '700' : '400'};text-align:right;">${totals.errors}</td>
      </tr>
    </table>

    ${extractionBlock}

    <h2 style="margin:0 0 12px 0;font-size:16px;color:#333333;">Details pro Quelle</h2>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:24px;">
      <tr style="background-color:#f8f8f8;">
        <th style="padding:8px 12px;border:1px solid #e5e5e5;text-align:left;">Quelle</th>
        <th style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">Neu</th>
        <th style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">Update</th>
        <th style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">&Uuml;berspr.</th>
        <th style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">Fehler</th>
        <th style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">Dauer</th>
      </tr>
      ${sourceRows}
      <tr style="background-color:#f0f0f0;font-weight:600;">
        <td style="padding:8px 12px;border:1px solid #e5e5e5;">Gesamt</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">${totals.stored}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">${totals.updated}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">${totals.skipped}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">${totals.errors}</td>
        <td style="padding:8px 12px;border:1px solid #e5e5e5;text-align:right;">${totalDuration}s</td>
      </tr>
    </table>

    ${
      runUrl
        ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 auto;">
      <tr>
        <td style="background-color:${PRIMARY_COLOR};border-radius:6px;">
          <a href="${escapeHtml(runUrl)}" style="display:inline-block;padding:10px 24px;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">
            Workflow-Log ansehen
          </a>
        </td>
      </tr>
    </table>`
        : ''
    }`;

  // Plain text version
  const sourceLines = sources
    .map((s) => {
      const icon = s.status === 'success' ? '✓' : '✗';
      const line = `  ${icon} ${s.name}: +${s.stored} neu, ${s.updated} aktualisiert, ${s.skipped} übersprungen, ${s.errors} Fehler (${s.duration}s)`;
      const parts = [line];
      if (s.error) parts.push(`    Fehler: ${s.error}`);
      if (s.errorSamples?.length) {
        parts.push(
          s.errorSamples.length < s.errors
            ? `    ${s.errorSamples.length} von ${s.errors} Fehlern:`
            : '    Fehler:',
          ...s.errorSamples.map((m) => `      - ${m}`)
        );
      }
      if (s.deadLinkSamples?.length) {
        parts.push(
          s.deadLinkSamples.length < (s.deadLinks ?? 0)
            ? `    ${s.deadLinkSamples.length} von ${s.deadLinks} toten Links (von der Quelle verlinkt, aber nicht mehr abrufbar):`
            : '    Tote Links (von der Quelle verlinkt, aber nicht mehr abrufbar):',
          ...s.deadLinkSamples.map((m) => `      - ${m}`)
        );
      }
      // Auch hier, nicht nur im HTML: die Text-Fassung ist die, die viele
      // Clients zeigen — und ein abgewürgtes Aufräumen ist sonst unsichtbar.
      if (s.pruneSkippedReason) {
        parts.push(`    WARNUNG nicht aufgeräumt: ${s.pruneSkippedReason}`);
      } else if (s.pruned) {
        parts.push(`    Aufgeräumt: ${s.pruned} Punkte gelöschter Seiten`);
      }
      return parts.join('\n');
    })
    .join('\n');

  const extractionText = extraction
    ? `
Ausgelesen: ${extraction.documents} Dokumente / ${extraction.pages} Seiten (davon OCR: ${extraction.ocrDocuments} / ${extraction.ocrPages})
Umsonst ausgelesen (Text unverändert): ${extraction.redundant}
Nicht ausgelesen: ${extraction.skipped.not_modified} (304), ${extraction.skipped.same_bytes} (gleiche Bytes), ${extraction.skipped.freshly_indexed} (frisch)
`
    : '';

  const text = `${statusIcon} ${title}
${dateStr} · Dauer: ${totalDuration}s

Quellen: ${totals.sources} (${totals.succeeded} ok, ${totals.failed} fehlgeschlagen)
Neue Dokumente: +${totals.stored}
Aktualisiert: ${totals.updated}
Übersprungen: ${totals.skipped}
Fehler: ${totals.errors}
${extractionText}
Details:
${sourceLines}
${runUrl ? `\nWorkflow-Log: ${runUrl}` : ''}
--
${BRAND.name} — ${TAGLINE}
${PRIMARY_URL}`;

  return { html: baseLayout(content), text };
}

import { type NewArticle } from '../scrapers/implementations/LandesverbandScraper/types.js';
import { resolveWolkeDisplayUrl } from '../scrapers/utils/wolkeShareSecrets.js';

export interface LvSyncNotificationTemplateParams {
  lvName: string;
  newArticles: NewArticle[];
  syncDate: string;
}

export function renderLvSyncNotificationTemplate(params: LvSyncNotificationTemplateParams): {
  html: string;
  text: string;
} {
  const { lvName, syncDate } = params;
  // Wolke-Dateien sind als `wolke://…` gespeichert; die Mail braucht den Freigabe-Link.
  const newArticles = params.newArticles.map((a) => ({ ...a, url: resolveWolkeDisplayUrl(a.url) }));

  const dateStr = new Date(syncDate).toLocaleDateString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Berlin',
  });

  const typeLabels: Record<string, string> = {
    presse: 'Presse',
    beschluss: 'Beschluss',
    antrag: 'Antrag',
    blog: 'Blog',
    wahlprogramm: 'Wahlprogramm',
  };

  const articleRows = newArticles
    .map(
      (a) =>
        `<tr>
          <td style="padding:6px 12px;border:1px solid #e5e5e5;">
            <a href="${escapeHtml(a.url)}" style="color:${PRIMARY_COLOR};text-decoration:none;">${escapeHtml(a.title)}</a>
          </td>
          <td style="padding:6px 12px;border:1px solid #e5e5e5;text-align:center;font-size:12px;color:#666666;">${escapeHtml(typeLabels[a.type] || a.type)}</td>
        </tr>`
    )
    .join('\n');

  const content = `
    <h1 style="margin:0 0 8px 0;font-size:20px;color:#333333;">Neue Inhalte indexiert</h1>
    <p style="margin:0 0 24px 0;font-size:14px;color:#666666;">${escapeHtml(lvName)} &middot; ${dateStr}</p>
    <p style="margin:0 0 16px 0;font-size:15px;color:#555555;line-height:1.6;">
      Beim letzten Content-Sync wurden <strong>${newArticles.length} neue Artikel</strong> f&uuml;r ${escapeHtml(lvName)} indexiert:
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;font-size:14px;margin-bottom:24px;">
      <tr style="background-color:#f8f8f8;">
        <th style="padding:6px 12px;border:1px solid #e5e5e5;text-align:left;">Artikel</th>
        <th style="padding:6px 12px;border:1px solid #e5e5e5;text-align:center;">Typ</th>
      </tr>
      ${articleRows}
    </table>
    <p style="margin:0;font-size:13px;color:#666666;">
      Diese Artikel sind jetzt im ${escapeHtml(BRAND.name)} durchsuchbar.
    </p>`;

  const articleLines = newArticles
    .map((a) => `  - ${a.title} (${typeLabels[a.type] || a.type})\n    ${a.url}`)
    .join('\n');

  const text = `Neue Inhalte indexiert — ${lvName}
${dateStr}

Beim letzten Content-Sync wurden ${newArticles.length} neue Artikel für ${lvName} indexiert:

${articleLines}

Diese Artikel sind jetzt im ${BRAND.name} durchsuchbar.

--
${BRAND.name} — ${TAGLINE}
${PRIMARY_URL}`;

  return { html: baseLayout(content), text };
}

export interface ContentSyncFindingsTemplateParams {
  findings: ContentSyncFinding[];
}

/** New findings only; the admin panel has the rest and the history. */
export function renderContentSyncFindingsTemplate(params: ContentSyncFindingsTemplateParams): {
  html: string;
  text: string;
} {
  const panelUrl = `${PRIMARY_URL}/admin/content-sync`;
  const label = (f: ContentSyncFinding) =>
    f.landesverband && f.kind !== 'systemic' ? `${f.title} (${f.landesverband})` : f.title;

  const items = params.findings
    .map(
      (f) => `<li style="margin:0 0 12px 0;">
        <strong>${escapeHtml(label(f))}</strong><br />
        ${escapeHtml(describeContentSyncFinding(f))}
        ${f.affected.length > 0 ? `<br /><span style="color:#666666;">${escapeHtml(f.affected.join(', '))}</span>` : ''}
        ${f.samples.map((sample) => `<br /><code style="font-size:12px;color:#666666;word-break:break-all;">${escapeHtml(sample)}</code>`).join('')}
      </li>`
    )
    .join('\n');

  const content = `
    <h1 style="margin:0 0 16px 0;font-size:20px;color:#333333;">Neue Auff&auml;lligkeiten im Content-Sync</h1>
    <ul style="margin:0 0 24px 0;padding-left:20px;font-size:14px;color:#333333;line-height:1.5;">
      ${items}
    </ul>
    ${renderCtaBlock(panelUrl, 'Im Admin-Panel ansehen')}`;

  const lines = params.findings
    .map((f) =>
      [
        `- ${label(f)}: ${describeContentSyncFinding(f)}`,
        ...(f.affected.length > 0 ? [`  ${f.affected.join(', ')}`] : []),
        ...f.samples.map((sample) => `  ${sample}`),
      ].join('\n')
    )
    .join('\n');

  const text = `Neue Auffälligkeiten im Content-Sync

${lines}

${panelUrl}`;

  return { html: baseLayout(content), text };
}
