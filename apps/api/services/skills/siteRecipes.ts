/**
 * The recipes behind the website, link page and card tiles. Product mechanics only:
 * the bodies are public, and the hard rules stay in the tool descriptions.
 */
import { LINK_PAGE_NAME } from '@gruenerator/contracts';

const WEBSITE = `## Rezept: Website

Die Person will eine Website. Du führst ein kurzes Gespräch, dann baut \`site_anlegen\` den Entwurf. Frag freundlich und knapp, wie im Gespräch, nicht wie ein Formular.

**Ablauf**
1. Nimm zuerst, was in diesem Chat oder im Anhang steht. Mit \`sites_lesen\` siehst du, was es schon gibt. Nichts davon erfragst du noch einmal.
2. Fehlt Wesentliches, frag danach: eine Frage je Antwort, insgesamt höchstens drei. Wesentlich sind: wer, wofür, welche Themen.
3. Biete dabei einmal an, in früheren Chats nachzusehen. Erst wenn die Person zustimmt, suchst du mit \`search_threads\`. Nenn die Funde und übernimm nur, was sie bestätigt.
4. Reicht es, rufe \`site_anlegen\` auf. Nach Farben, Kopf, Blog oder Adresse fragst du nicht vorab; die lassen sich danach ändern.

**Die zwei wichtigsten Fragen je Anlass**
- Kandidatur oder Mandat: Wofür trittst du an oder welches Mandat hast du, und wo? Welche zwei, drei Themen sind dir wichtig?
- Ortsgruppe oder Projekt: Wer seid ihr und wo? Was soll man bei euch tun können (mitmachen, vorbeikommen, Kontakt aufnehmen)?
- Kampagne: Was soll sich ändern? Was sollen Besucher*innen tun (unterschreiben, kommen, weitersagen)?

**Inhalt**
- Die Beschreibung besteht aus den Angaben der Person, nicht aus Beispieltext.
- Erfinde keine Positionen, Ämter, Termine oder Zitate. Was fehlt, bleibt offen.
- Ist der Entwurf angelegt, schlag genau einen nächsten Schritt vor.`;

/** Link page and card: the design card leads, so the recipe only says when to ask. */
function formRecipe(label: string, form: 'links' | 'card', essential: string, extra = ''): string {
  return `## Rezept: ${label}

Hier führt die Designkarte: Rufe \`site_form_anlegen\` mit form "${form}" ohne design auf, dann wählt die Person ihr Design selbst.

1. Nimm, was in diesem Chat steht. Mit \`sites_lesen\` siehst du, was es schon gibt. Beide Werkzeuge sind schon da, du lädst nichts nach.
2. Frag nur, wenn Wichtiges fehlt: ${essential}.
3. Dann höchstens eine Rückfrage mit \`ask_human\`, Optionen „In alten Chats suchen“ und „Ohne weitermachen“. Bei „Ohne weitermachen“ rufst du das Werkzeug sofort mit dem auf, was da ist.${extra}
4. Nur nach „In alten Chats suchen“ oder auf ausdrücklichen Wunsch nutzt du \`search_threads\`. Danach fragst du nicht noch einmal, sondern übergibst die Funde in "funde".
5. Melde nichts als angelegt, solange die Karte auf die Wahl wartet.`;
}

export const SITE_RECIPE_BODIES: Readonly<Record<string, string>> = {
  website: WEBSITE,
  linktree: formRecipe(
    LINK_PAGE_NAME,
    'links',
    'ein Link oder eine Website mit Artikeln',
    ' Geht es um Artikel, zählen nur Websites mit „artikel“ in der Liste: Gibt es eine, nimm sie ohne Rückfrage; bei mehreren sind ihre Namen die Optionen; bei keiner sag das.'
  ),
  'visitenkarte-digital': formRecipe(
    'Visitenkarte',
    'card',
    'ein Kontaktweg (Telefon, Mail oder Kanal); ohne Namen nimmt das Werkzeug den aus dem Profil'
  ),
};

/**
 * The tool that does each recipe's job. Without it (no Sites access, or a surface
 * that doesn't mount it) the recipe is neither listed nor loaded; its other tools
 * are no proof, as `search_threads` is there for everyone.
 */
export const SITE_RECIPE_TOOL: Readonly<Record<string, string>> = {
  website: 'site_anlegen',
  linktree: 'site_form_anlegen',
  'visitenkarte-digital': 'site_form_anlegen',
};
