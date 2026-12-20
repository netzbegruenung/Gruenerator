// DRAFT: this text awaits legal sign-off (spec "Offen" point 2).
// `status` flips to 'approved' only with that sign-off.

import { type LegalSection, type LegalTemplate } from './types.js';

const FONTS_IMAGES_COOKIES = 'Schriften, Bilder und Cookies';

export const impressumDe: LegalTemplate = {
  status: 'draft',
  title: 'Impressum',
  sections: [
    {
      heading: 'Angaben gemäß § 5 DDG',
      blocks: [{ kind: 'address', lines: 'full' }, { kind: 'contact' }],
    },
    {
      heading: 'Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV',
      blocks: [{ kind: 'address', lines: 'full' }],
    },
    {
      heading: 'Hinweis',
      blocks: [
        {
          kind: 'pending',
          note: 'Ob weitere Angaben nötig sind, etwa Funktion, Mandat oder das Verhältnis zur Partei.',
        },
      ],
    },
  ],
};

export const datenschutzDe: LegalTemplate = {
  status: 'draft',
  title: 'Datenschutzerklärung',
  sections: [
    {
      heading: 'Verantwortliche Stelle',
      blocks: [{ kind: 'address', lines: 'full' }, { kind: 'contact' }],
    },
    {
      heading: 'Hosting und Server-Protokolle',
      blocks: [
        {
          kind: 'text',
          text: 'Diese Website wird mit dem Grünerator erstellt und auf dessen Servern bereitgestellt. Den Betreiber und seine Datenschutzerklärung findest du unter gruenerator.eu/datenschutz. Das Hosting erfolgt durch die Hetzner Online GmbH in Deutschland.',
        },
        {
          kind: 'text',
          text: 'Beim Aufruf verarbeitet der Server technisch notwendige Daten: IP-Adresse, Zeitpunkt, aufgerufene Seite und Browsertyp. Das dient der Auslieferung der Website und ihrem sicheren Betrieb. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO. Die Server-Protokolle werden nach 7 Tagen gelöscht.',
        },
        {
          kind: 'pending',
          note: 'Ob der Betreiber des Grünerators dabei als Auftragsverarbeiter (Art. 28 DSGVO) oder als eigener Verantwortlicher handelt.',
        },
      ],
    },
    {
      heading: FONTS_IMAGES_COOKIES,
      blocks: [
        {
          kind: 'text',
          text: 'Schriften, Bilder und Gestaltung lädt diese Website ausschließlich von ihrer eigenen Adresse. Beim Aufruf wird keine Verbindung zu anderen Anbietern aufgebaut. Die Website setzt keine Cookies und misst keine Reichweite.',
        },
      ],
    },
    instagramSection(
      'Rechtsgrundlage ist deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO, § 25 Abs. 1 TDDDG).'
    ),
    {
      heading: 'Meldungen',
      blocks: [
        {
          kind: 'text',
          text: 'Wenn du diese Website über „Seite melden" per E-Mail meldest, erhält der Betreiber des Grünerators deine E-Mail-Adresse und deine Nachricht. Er nutzt sie nur, um die Meldung zu prüfen (Art. 6 Abs. 1 lit. f DSGVO).',
        },
      ],
    },
    {
      heading: 'Deine Rechte',
      blocks: [
        {
          kind: 'text',
          text: 'Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15 bis 21 DSGVO). Eine Einwilligung kannst du jederzeit für die Zukunft widerrufen. Außerdem kannst du dich bei einer Datenschutz-Aufsichtsbehörde beschweren (Art. 77 DSGVO), etwa der deines Bundeslandes.',
        },
      ],
    },
  ],
};

/**
 * A site with photos from Unsplash: they load from Unsplash's servers, so the sentence „no
 * connection to other providers“ gives way to a section on Unsplash (same text in DE and AT).
 */
export function withUnsplash(template: LegalTemplate): LegalTemplate {
  return {
    ...template,
    sections: template.sections.flatMap((section): LegalSection[] =>
      section.heading === FONTS_IMAGES_COOKIES
        ? [
            {
              heading: 'Schriften und Cookies',
              blocks: [
                {
                  kind: 'text',
                  text: 'Schriften und Gestaltung lädt diese Website ausschließlich von ihrer eigenen Adresse. Die Website setzt keine Cookies und misst keine Reichweite.',
                },
              ],
            },
            {
              heading: 'Fotos von Unsplash',
              blocks: [
                {
                  kind: 'text',
                  text: 'Einige Fotos dieser Website stammen von Unsplash und werden direkt von dort geladen. Beim Aufruf einer Seite mit einem solchen Foto verbindet sich dein Browser mit den Servern von Unsplash. Unsplash erhält dabei unter anderem deine IP-Adresse, den Zeitpunkt und die Adresse der aufgerufenen Seite. Wer ein Foto gemacht hat, steht direkt am Foto.',
                },
                {
                  kind: 'text',
                  text: 'Rechtsgrundlage ist das berechtigte Interesse, die Website mit Fotos zu gestalten (Art. 6 Abs. 1 lit. f DSGVO).',
                },
                {
                  kind: 'pending',
                  note: 'Anbieter und Sitz von Unsplash und die Grundlage einer Übermittlung in Drittländer (Art. 44 ff. DSGVO).',
                },
              ],
            },
          ]
        : [section]
    ),
  };
}

/**
 * A Website whose Chatbot answers: a section on what a question sends where (same text in DE and
 * AT, the legal basis is the DSGVO's in both). Questions go to the site's own address only, so
 * „no connection to other providers“ stays true for the browser.
 */
export function withChatbot(template: LegalTemplate): LegalTemplate {
  const chatbot: LegalSection = {
    heading: 'Chatbot',
    blocks: [
      {
        kind: 'text',
        text: 'Der Chatbot dieser Website beantwortet Fragen aus Dokumenten, die dafür freigegeben wurden. Deine Frage schickt dein Browser an die Adresse dieser Website, also an den Server des Grünerators. Für die Antwort gehen deine Frage und passende Textstellen aus den Dokumenten an ein KI-Modell eines Anbieters in der Europäischen Union.',
      },
      {
        kind: 'text',
        text: 'Frage und Antwort werden nicht gespeichert. Gezählt wird nur, wie viele Fragen am Tag gestellt werden. Damit niemand den Chatbot überlastet, wird eine Prüfsumme deiner IP-Adresse höchstens 26 Stunden lang als Zähler vorgehalten. Rechtsgrundlage ist das berechtigte Interesse, Fragen zur Website zu beantworten und den Dienst vor Missbrauch zu schützen (Art. 6 Abs. 1 lit. f DSGVO).',
      },
      {
        kind: 'text',
        text: 'Antworten schreibt eine KI. Sie können Fehler enthalten; die genannten Quellen zeigen, worauf eine Antwort beruht.',
      },
      {
        kind: 'pending',
        note: 'Welche KI-Anbieter im Einzelnen und ob sie als Auftragsverarbeiter (Art. 28 DSGVO) tätig werden.',
      },
    ],
  };
  const at = template.sections.findIndex((section) => section.heading === 'Meldungen');
  const sections = [...template.sections];
  sections.splice(at === -1 ? sections.length : at, 0, chatbot);
  return { ...template, sections };
}

/** Instagram section; only the legal-basis sentence differs between DE and AT. */
export function instagramSection(legalBasis: string): LegalSection {
  return {
    heading: 'Eingebettete Inhalte von Instagram',
    blocks: [
      {
        kind: 'text',
        text: 'Inhalte von Instagram werden erst nach einem Klick auf „Instagram-Inhalte laden" geladen. Vorher besteht keine Verbindung zu Instagram. Nach dem Klick verbindet sich dein Browser mit Instagram, einem Dienst der Meta Platforms Ireland Ltd. in Dublin. Meta erhält dabei unter anderem deine IP-Adresse und kann Cookies setzen. Eine Übermittlung an die Meta Platforms, Inc. in den USA ist möglich.',
      },
      { kind: 'text', text: legalBasis },
      {
        kind: 'pending',
        note: 'Grundlage der Übermittlung in die USA (Art. 44 ff. DSGVO).',
      },
      {
        kind: 'text',
        text: 'Wer „Meine Auswahl für diesen Browser merken" wählt, dessen Browser speichert die Entscheidung mit Zeitpunkt im lokalen Speicher (Eintrag „gruenerator-sites-embed-consent"). Du widerrufst sie, indem du die Website-Daten dieser Seite in deinem Browser löschst.',
      },
    ],
  };
}
