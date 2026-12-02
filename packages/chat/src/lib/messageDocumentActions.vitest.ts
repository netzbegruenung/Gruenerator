import { describe, expect, it } from 'vitest';

import {
  buildDocumentActions,
  canCreateExplainable,
  canSaveAsRecipe,
  filenameFromDisposition,
  messageTitle,
} from './messageDocumentActions';

describe('buildDocumentActions', () => {
  it('offers each connected drive right after the Word download', () => {
    const actions = buildDocumentActions({
      hasLinkedDoc: false,
      canExportPdfLetterhead: false,
      canCreateExplainable: false,
      canCreatePodcast: false,
      cloudTargets: ['microsoft', 'google'],
    });

    expect(actions.slice(1, 4)).toEqual([
      { id: 'docx', label: 'Als Word (.docx)', group: 'save' },
      { id: 'cloud-microsoft', label: 'In OneDrive speichern', group: 'save' },
      { id: 'cloud-google', label: 'In Google Drive speichern', group: 'save' },
    ]);
  });

  it('offers each connected send target after the cloud entries', () => {
    const actions = buildDocumentActions({
      hasLinkedDoc: false,
      canExportPdfLetterhead: false,
      canCreateExplainable: false,
      canCreatePodcast: false,
      cloudTargets: ['google'],
      sendTargets: ['microsoft-teams', 'slack'],
    });

    expect(actions.slice(2, 5)).toEqual([
      { id: 'cloud-google', label: 'In Google Drive speichern', group: 'save' },
      { id: 'send-microsoft-teams', label: 'In Teams ablegen …', group: 'save' },
      { id: 'send-slack', label: 'In Slack posten …', group: 'save' },
    ]);
    expect(actions[5]?.id).toBe('pdf');
    const ids = actions.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('offers the editor, the documents and the two text files by default', () => {
    const ids = buildDocumentActions({
      hasLinkedDoc: false,
      canExportPdfLetterhead: false,
      canCreateExplainable: false,
      canCreatePodcast: false,
    }).map((action) => action.id);

    expect(ids).toEqual(['docs', 'docx', 'pdf', 'md', 'txt']);
  });

  it('offers one CSV per Markdown table, right after the text files', () => {
    const base = {
      hasLinkedDoc: false,
      canExportPdfLetterhead: false,
      canCreateExplainable: false,
      canCreatePodcast: false,
    };
    expect(buildDocumentActions({ ...base, tableCount: 1 }).slice(-1)).toEqual([
      { id: 'csv-0', label: 'Tabelle als CSV', group: 'more' },
    ]);
    expect(buildDocumentActions({ ...base, tableCount: 2 }).slice(-2)).toEqual([
      { id: 'csv-0', label: 'Tabelle 1 als CSV', group: 'more' },
      { id: 'csv-1', label: 'Tabelle 2 als CSV', group: 'more' },
    ]);
  });

  it('keeps the first level short: rare formats go to „Weitere Formate“', () => {
    const actions = buildDocumentActions({
      hasLinkedDoc: false,
      canExportPdfLetterhead: true,
      canCreateExplainable: false,
      canCreatePodcast: true,
      canSaveAsRecipe: true,
      tableCount: 1,
    });
    const inGroup = (group: string) => actions.filter((a) => a.group === group).map((a) => a.label);

    expect(inGroup('edit')).toEqual(['Im Editor bearbeiten']);
    expect(inGroup('save')).toEqual(['Als Word (.docx)', 'Als PDF']);
    expect(inGroup('more')).toEqual([
      'PDF mit Briefkopf …',
      'Markdown (.md)',
      'Text (.txt)',
      'Tabelle als CSV',
    ]);
    expect(inGroup('reuse')).toEqual(['Als Podcast anhören', 'Als Rezept speichern']);
  });

  // Without an injected handler there is no dialog to choose an Absender in, so
  // the entry is absent above rather than present and broken.
  it('adds the letterhead PDF once the host can open the dialog', () => {
    const ids = buildDocumentActions({
      hasLinkedDoc: false,
      canExportPdfLetterhead: true,
      canCreateExplainable: false,
      canCreatePodcast: false,
    }).map((action) => action.id);

    expect(ids).toEqual(['docs', 'docx', 'pdf', 'pdf-letterhead', 'md', 'txt']);
  });

  it('says "öffnen" once a document was created from this message', () => {
    const label = (hasLinkedDoc: boolean) =>
      buildDocumentActions({
        hasLinkedDoc,
        canExportPdfLetterhead: false,
        canCreateExplainable: false,
        canCreatePodcast: false,
      })[0].label;

    expect(label(false)).toBe('Im Editor bearbeiten');
    expect(label(true)).toBe('Im Editor öffnen');
  });

  it('ends with "Als Explainable öffnen" on a notebook answer', () => {
    const actions = buildDocumentActions({
      hasLinkedDoc: false,
      canExportPdfLetterhead: false,
      canCreateExplainable: true,
      canCreatePodcast: false,
    });

    expect(actions.at(-1)).toEqual({
      id: 'explainable',
      label: 'Als Explainable öffnen',
      group: 'reuse',
    });
  });

  it('offers the podcast last, only where the host has a player page', () => {
    const actions = buildDocumentActions({
      hasLinkedDoc: false,
      canExportPdfLetterhead: false,
      canCreateExplainable: true,
      canCreatePodcast: true,
    });

    expect(actions.map((action) => action.id)).toEqual([
      'docs',
      'docx',
      'pdf',
      'md',
      'txt',
      'explainable',
      'podcast',
    ]);
    expect(actions.at(-1)?.label).toBe('Als Podcast anhören');
  });
});

describe('"Als Rezept speichern"', () => {
  const base = {
    role: 'assistant',
    text: 'Liebe Mitglieder …',
    hasNavigation: true,
    readOnly: false,
  };

  it('is offered last, and only when asked for', () => {
    const options = {
      hasLinkedDoc: false,
      canExportPdfLetterhead: false,
      canCreateExplainable: false,
      canCreatePodcast: true,
    };
    expect(buildDocumentActions(options).map((a) => a.id)).not.toContain('recipe');
    expect(buildDocumentActions({ ...options, canSaveAsRecipe: true }).at(-1)).toEqual({
      id: 'recipe',
      label: 'Als Rezept speichern',
      group: 'reuse',
    });
  });

  it('is visible on an assistant message with text', () => {
    expect(canSaveAsRecipe(base)).toBe(true);
  });

  it.each([
    ['a user message', { role: 'user' }],
    ['an empty answer', { text: '   ' }],
    ['a host without navigation', { hasNavigation: false }],
    ['a read-only chat', { readOnly: true }],
  ])('is hidden for %s', (_label, over) => {
    expect(canSaveAsRecipe({ ...base, ...over })).toBe(false);
  });
});

describe('canCreateExplainable', () => {
  const base = { offered: true, persistedMessageId: 'row-1', readOnly: false };

  it('needs the notebook surface, a stored row and write access', () => {
    expect(canCreateExplainable(base)).toBe(true);
    expect(canCreateExplainable({ ...base, offered: false })).toBe(false);
    expect(canCreateExplainable({ ...base, persistedMessageId: null })).toBe(false);
    expect(canCreateExplainable({ ...base, readOnly: true })).toBe(false);
  });
});

describe('messageTitle', () => {
  it('uses the first heading', () => {
    expect(messageTitle('## Leben und Karriere\n\nEin Absatz.')).toBe('Leben und Karriere');
  });

  it('falls back to the opening sentence and drops markdown syntax', () => {
    expect(messageTitle('**Marilyn Monroe** wurde 1926 geboren. Sie war Schauspielerin.')).toBe(
      'Marilyn Monroe wurde 1926 geboren.'
    );
  });

  // The cut needs whitespace AFTER the sentence end, so a decimal point or an
  // abbreviation inside the sentence does not end the title early.
  it('cuts only at a sentence end that is followed by whitespace', () => {
    expect(messageTitle('Version 1.2 ist da. Mehr dazu.')).toBe('Version 1.2 ist da.');
    expect(messageTitle('Ein Satz ohne Ende')).toBe('Ein Satz ohne Ende');
  });

  it('caps the length and never returns an empty title', () => {
    expect(messageTitle('#'.repeat(3) + ' ' + 'a'.repeat(200)).length).toBe(60);
    expect(messageTitle('   ')).toBe('Chat-Nachricht');
  });
});

describe('filenameFromDisposition', () => {
  // The ASCII fallback replaces every Umlaut with `_`.
  it('prefers the RFC 5987 form over the ASCII one', () => {
    const header =
      'attachment; filename="Bedeutung f_r Gr_ne.pdf"; filename*=UTF-8\'\'Bedeutung%20f%C3%BCr%20Gr%C3%BCne.pdf';

    expect(filenameFromDisposition(header, 'pdf')).toBe('Bedeutung für Grüne.pdf');
  });

  it('falls back to the ASCII form and then to a default', () => {
    expect(filenameFromDisposition('attachment; filename="Bericht.docx"', 'docx')).toBe(
      'Bericht.docx'
    );
    expect(filenameFromDisposition(null, 'pdf')).toBe('chat-nachricht.pdf');
  });

  it('survives an undecodable percent sequence', () => {
    const header = 'attachment; filename="ok.pdf"; filename*=UTF-8\'\'%E0%A4%A';
    expect(filenameFromDisposition(header, 'pdf')).toBe('ok.pdf');
  });
});
