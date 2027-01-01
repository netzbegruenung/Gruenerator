/**
 * Document templates for a product without party content. Keyed by the template
 * ids of `@gruenerator/docs`; Hocuspocus seeds a new document from the same
 * text. Equally valid for Germany and Austria.
 */
export const NEUTRAL_TEMPLATES: Record<string, { description: string; content: string }> = {
  antrag: {
    description: 'Vorlage für Anträge an die Mitgliederversammlung',
    content: `
<h1>Antrag: Anschaffung eines gemeinsamen Terminkalenders</h1>
<h2>Antragstellende</h2>
<p>Maxi Mustermensch</p>
<h2>Antragstext</h2>
<p>Die Mitgliederversammlung möge beschließen:</p>
<ol>
  <li>Der Vorstand wird beauftragt, bis zur nächsten Versammlung einen Vorschlag für einen gemeinsamen Terminkalender vorzulegen.</li>
</ol>
<h2>Begründung</h2>
<p>Termine werden heute an mehreren Stellen geführt. Ein gemeinsamer Kalender vermeidet Überschneidungen.</p>`,
  },
  pressemitteilung: {
    description: 'Vorlage für Pressemitteilungen',
    content: `
<h1>Musterverein lädt zum Tag der offenen Tür</h1>
<p>Musterstadt, 15. Juni 2026 — Der Musterverein öffnet am Samstag, den 28. Juni, seine Räume für alle Interessierten.</p>
<p>Zwischen 10 und 16 Uhr stellen Ehrenamtliche ihre Arbeit vor. Der Eintritt ist frei.</p>
<blockquote><p>„Wir freuen uns auf alle, die uns kennenlernen möchten."</p></blockquote>
<p>— Maxi Mustermensch, Vorsitz Musterverein</p>
<h3>Kontakt</h3>
<p>Robin Beispiel, presse@musterverein.example, +49 123 456 789</p>`,
  },
  protokoll: {
    description: 'Vorlage für Sitzungsprotokolle',
    content: `
<h1>Protokoll — Vorstandssitzung Musterverein</h1>
<p>Datum: 10.06.2026</p>
<p>Ort: Vereinsraum / Videokonferenz</p>
<p>Anwesend: Maxi Mustermensch, Robin Beispiel, Kim Vorlage</p>
<p>Protokollführung: Kim Vorlage</p>
<h2>TOP 1: Begrüßung und Tagesordnung</h2>
<p>Die Tagesordnung wird ohne Änderungen angenommen.</p>
<h2>TOP 2: Tag der offenen Tür</h2>
<p>Beschluss: Der Tag der offenen Tür findet am 28. Juni statt. Verantwortlich: Robin Beispiel.</p>
<h2>Nächster Termin</h2>
<p>24. Juni 2026, 19:00 Uhr</p>`,
  },
  notizen: {
    description: 'Schnelle Notizen und Gedanken festhalten',
    content: `
<h1>Notizen</h1>
<p>5. Juni 2026</p>
<h2>Wichtige Punkte</h2>
<ul>
  <li>Förderantrag bis Ende September einreichen</li>
  <li>Raum für den Infoabend anfragen</li>
</ul>
<h2>Nächste Schritte</h2>
<ul>
  <li>Maxi klärt den Raum</li>
  <li>Robin entwirft die Einladung</li>
</ul>`,
  },
  redaktionsplan: {
    description: 'Social-Media- und Redaktionsplanung',
    content: `
<h1>Redaktionsplan — Juni 2026</h1>
<h2>Woche 1</h2>
<ul>
  <li>Montag: Instagram — Rückblick auf die letzte Versammlung — Verantwortlich: Robin — Status: offen</li>
  <li>Freitag: Newsletter — Einladung zum Tag der offenen Tür — Verantwortlich: Kim — Status: offen</li>
</ul>
<h2>Ideen-Pool</h2>
<ul>
  <li>Porträt-Reihe: Ehrenamtliche vorstellen</li>
</ul>`,
  },
  checkliste: {
    description: 'Aufgaben mit Häkchen abhaken',
    content: `
<h1>Checkliste — Vorbereitung Tag der offenen Tür</h1>
<h2>Organisation</h2>
<ul>
  <li><input type="checkbox">Raum und Genehmigung klären</li>
  <li><input type="checkbox">Helfer*innen einteilen</li>
</ul>
<h2>Kommunikation</h2>
<ul>
  <li><input type="checkbox">Einladung an Mitglieder senden</li>
  <li><input type="checkbox">Pressemitteilung verschicken</li>
</ul>`,
  },
  einladung: {
    description: 'Einladung zu Sitzungen und Versammlungen',
    content: `
<h1>Einladung zur Mitgliederversammlung</h1>
<p>Liebe Mitglieder,</p>
<p>hiermit lade ich euch herzlich zur nächsten Mitgliederversammlung ein:</p>
<p>Datum: Donnerstag, 19. Juni 2026, 19:00 Uhr</p>
<p>Ort: Vereinsraum, Hauptstr. 12, Musterstadt</p>
<h2>Tagesordnung</h2>
<ol>
  <li>Begrüßung und Feststellung der Beschlussfähigkeit</li>
  <li>Genehmigung der Tagesordnung</li>
  <li>Bericht des Vorstands</li>
  <li>Finanzbericht</li>
  <li>Verschiedenes</li>
</ol>
<p>Viele Grüße<br>Maxi Mustermensch</p>`,
  },
};
