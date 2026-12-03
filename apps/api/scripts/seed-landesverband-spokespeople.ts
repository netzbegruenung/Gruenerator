/**
 * Befüllt Zitatgeber*innen und „Lage im Land" der Landesverbände mit dem Stand,
 * den die Partei-Rezepte bisher im Text trugen, damit `{{lv:zitatgeber}}` und
 * `{{lv:lage}}` in Produktion nicht leer starten.
 *
 * Fasst nur an, was leer ist: eine Zitatgeber*innen-Liste wird nur geschrieben,
 * wenn der Verband keine hat, die Lage nur, wenn alle drei Felder NULL sind.
 * Was eine LV-Admin eingetragen hat, bleibt unberührt.
 *
 *   cd apps/api
 *   npx tsx scripts/seed-landesverband-spokespeople.ts --dry-run
 *   npx tsx scripts/seed-landesverband-spokespeople.ts [--lv=<id>]
 */
import 'dotenv/config';

import { getPostgresInstance } from '../database/services/PostgresService.js';

interface SeedPerson {
  name: string;
  roleTitle: string;
  note?: string;
}

interface SeedSituation {
  headOfGovernment: string | null;
  coalition: string | null;
  inStateParliament: boolean | null;
}

interface SeedEntry {
  people: SeedPerson[];
  situation: SeedSituation;
}

// Stand der Rezepte vom 03.12.2026. Nur aktuelle Personen und Regierungsfakten.
const SEED: Record<string, SeedEntry> = {
  hessen: {
    people: [
      {
        name: 'Anna Lührmann',
        roleTitle: 'Landesvorsitzende der hessischen GRÜNEN',
        note: 'Die aktuelle Hauptstimme.',
      },
      { name: 'Julia Frank', roleTitle: 'Landesvorsitzende der hessischen GRÜNEN' },
    ],
    situation: {
      headOfGovernment: 'Boris Rhein (CDU)',
      coalition: 'CDU und SPD (Schwarz-Rot)',
      inStateParliament: true,
    },
  },
  bayern: {
    people: [
      {
        name: 'Eva Lettenbauer',
        roleTitle: 'Parteivorsitzende der bayerischen GRÜNEN',
        note: 'Trägt Energie, Wirtschaft und Bundesebene (Freiheitsenergien, Stromsteuer, Mittelstand, Netzpaket).',
      },
      {
        name: 'Gisela Sengl',
        roleTitle: 'Parteivorsitzende der bayerischen GRÜNEN',
        note: 'Trägt Soziales, ländlichen Raum und Zusammenhalt (Entlastung, Wohnen, Landwirtschaft, Frauen).',
      },
      {
        name: 'Martin Heilig',
        roleTitle: 'erster grüner Oberbürgermeister Würzburg',
        note: 'Nur bei größeren Anlässen (Parteitag, Aschermittwoch, Gillamoos).',
      },
      {
        name: 'Dominik Krause',
        roleTitle: 'Oberbürgermeister München',
        note: 'Nur bei größeren Anlässen (Parteitag, Aschermittwoch, Gillamoos).',
      },
      {
        name: 'Steffi König',
        roleTitle: 'kommunalpolitische Sprecherin',
        note: 'Nur bei größeren Anlässen (Parteitag, Aschermittwoch, Gillamoos).',
      },
    ],
    situation: {
      headOfGovernment: 'Markus Söder (CSU)',
      coalition: 'CSU und Freie Wähler (Hubert Aiwanger, Freie Wähler, stellv. Ministerpräsident)',
      inStateParliament: true,
    },
  },
  berlin: {
    people: [
      {
        name: 'Philmon Ghirmai',
        roleTitle: 'Landesvorsitzender von Bündnis 90/Die Grünen Berlin',
        note: 'Häufigste Einzelstimme; Standard für parteipolitische und zivilgesellschaftliche Anlässe.',
      },
      {
        name: 'Nina Stahr',
        roleTitle: 'Landesvorsitzende von Bündnis 90/Die Grünen Berlin',
      },
      {
        name: 'Werner Graf',
        roleTitle: 'Spitzenkandidat von Bündnis 90/Die Grünen Berlin',
        note: 'Auch: Bürgermeisterkandidat / Kandidat für das Amt des Regierenden Bürgermeisters. Mit Jarasch als Spitzenduo bei Wahlkampf- und Regierungskritik-Themen.',
      },
      {
        name: 'Bettina Jarasch',
        roleTitle: 'Co-Spitzenkandidatin von Bündnis 90/Die Grünen Berlin',
        note: 'Das Kürzel Co-Spitzenkandidatin ist Markenzeichen.',
      },
      {
        name: 'Lisa Paus',
        roleTitle: 'Spitzenkandidatin von Bündnis 90/Die Grünen Berlin zur Bundestagswahl',
        note: 'Bei Bundesanlässen.',
      },
    ],
    situation: {
      headOfGovernment:
        'Kai Wegner (CDU); seit dem 10.07.2026 ist Stefan Evers CDU-Spitzenkandidat, Wegner bleibt Regierender Bürgermeister',
      coalition: 'CDU und SPD (Schwarz-Rot)',
      inStateParliament: true,
    },
  },
  'mecklenburg-vorpommern': {
    people: [
      {
        name: 'Claudia Müller',
        roleTitle:
          'Spitzenkandidatin von Bündnis 90/Die Grünen Mecklenburg-Vorpommern zur Landtagswahl 2026 und Bundestagsabgeordnete',
        note: 'Hauptstimme, Brücke zwischen Bund und Land. Die Doppelrolle in jeder PM ausschreiben.',
      },
      {
        name: 'Ole Krüger',
        roleTitle:
          'Landesvorsitzender von BÜNDNIS 90/DIE GRÜNEN Mecklenburg-Vorpommern und Spitzenkandidat zur Landtagswahl',
      },
      {
        name: 'Hannah Neumann',
        roleTitle: 'Europaabgeordnete und Mitglied des Landesvorstands der Bündnisgrünen MV',
      },
    ],
    situation: {
      headOfGovernment: 'Manuela Schwesig (SPD)',
      coalition: 'SPD und DIE LINKE',
      inStateParliament: true,
    },
  },
  'sachsen-anhalt': {
    people: [
      {
        name: 'Susan Sziborra-Seidlitz',
        roleTitle:
          'Spitzenkandidatin und Landesvorsitzende von BÜNDNIS 90/DIE GRÜNEN Sachsen-Anhalt',
        note: 'Dominante Stimme, erste Wahl für Wahlkampfnahes und Bundespolitik. Varianten: Parteivorsitzende und Spitzenkandidatin zur Landtagswahl; Spitzenkandidatin.',
      },
      {
        name: 'Dennis Helmich',
        roleTitle: 'Landesvorsitzender von BÜNDNIS 90/DIE GRÜNEN Sachsen-Anhalt',
        note: 'Zweite Stimme des Landesvorsitzes, u. a. Antidiskriminierung, Queerpolitik, AfD-Themen.',
      },
    ],
    situation: {
      headOfGovernment: 'Reiner Haseloff (CDU)',
      coalition: 'CDU, SPD und FDP',
      inStateParliament: true,
    },
  },
  brandenburg: {
    people: [
      {
        name: 'Dr. Andrea Lübcke',
        roleTitle: 'Bundestagsabgeordnete',
        note: 'Häufigste Sprecherin; frühere PMs: Landesvorsitzende der Brandenburger Bündnisgrünen.',
      },
      {
        name: 'Clemens Rostock',
        roleTitle: 'Landesvorsitzender der Brandenburger Bündnisgrünen',
      },
      {
        name: 'Juliana Meyer',
        roleTitle: 'Landesvorsitzende der Brandenburger Bündnisgrünen',
      },
      {
        name: 'Cindy Hahn',
        roleTitle:
          'Stadtverordnete in Schwedt und Mitglied im Landesvorstand der Brandenburger Bündnisgrünen',
      },
      {
        name: 'Benjamin Raschke',
        roleTitle: 'Landesvorsitzender der Brandenburger Bündnisgrünen',
        note: 'Stand laut Rezept; vor Verwendung prüfen.',
      },
    ],
    situation: {
      headOfGovernment: 'Dietmar Woidke (SPD)',
      coalition: 'SPD und BSW',
      inStateParliament: false,
    },
  },
  saarland: {
    people: [
      {
        name: 'Volker Morbe',
        roleTitle: 'Landesvorsitzender von Bündnis 90/Die Grünen Saar',
        note: 'Hauptstimme für alle Landesthemen.',
      },
      {
        name: 'Jeanne Dillschneider',
        roleTitle: 'MdB und Landesvorsitzende von Bündnis 90/Die Grünen Saar',
        note: 'Spricht, wenn Bundespolitik ins Saarland reicht (Bahn, Stahl, Haushalt, Bundespolizei).',
      },
      {
        name: 'Hanko Zachow',
        roleTitle: 'Generalsekretär der Saar-Grünen',
        note: 'Verkehr, Struktur, Organisatorisches.',
      },
      {
        name: 'Anne Lahoda',
        roleTitle: 'stellvertretende Landesvorsitzende der Saar-Grünen',
        note: 'Zweite Wahlkampfstimme (Spitzenduo Lahoda/Morbe).',
      },
    ],
    situation: {
      headOfGovernment: 'Anke Rehlinger (SPD)',
      coalition: 'SPD-Alleinregierung, kein Koalitionspartner',
      inStateParliament: false,
    },
  },
  thueringen: {
    people: [
      {
        name: 'Ann-Sophie Bohm',
        roleTitle: 'Landessprecherin von BÜNDNIS 90/DIE GRÜNEN Thüringen',
        note: 'Häufigste und durchgehende Stimme; Standard, wenn der Anlass keine andere Stimme erzwingt.',
      },
      {
        name: 'Luis Schäfer',
        roleTitle: 'Landessprecher von BÜNDNIS 90/DIE GRÜNEN Thüringen',
        note: 'Zweite Stimme, erst ab 2025 — nur in Texten mit Bezug ab 2025. Variante: Landesvorsitzender; als Petent: Initiator der Petition zum Erhalt des Reparaturbonus.',
      },
    ],
    situation: {
      headOfGovernment: 'Mario Voigt (CDU)',
      coalition: 'CDU, BSW und SPD (Brombeer-Koalition)',
      inStateParliament: false,
    },
  },
  // Das Hamburg-Rezept ist ein Fraktions-Rezept und bleibt unverändert; hier steht
  // nur, was es über Landesvorstand und Koalition nennt.
  hamburg: {
    people: [
      {
        name: 'Leon Alam',
        roleTitle: 'Landesvorsitzender der GRÜNEN Hamburg',
        note: 'Parteiebene; GRÜNE in Versalien.',
      },
    ],
    situation: {
      headOfGovernment: null,
      coalition: 'SPD und GRÜNE (Rot-Grün)',
      inStateParliament: true,
    },
  },
};

const db = () => getPostgresInstance();

function parseArgs(): { dryRun: boolean; only: string | null } {
  const lvArg = process.argv.find((arg) => arg.startsWith('--lv='));
  return {
    dryRun: process.argv.includes('--dry-run'),
    only: lvArg ? lvArg.slice('--lv='.length) : null,
  };
}

async function seedOne(id: string, entry: SeedEntry, dryRun: boolean): Promise<void> {
  const lv = (await db().query(`SELECT 1 FROM landesverbaende WHERE id = $1`, [id])) as unknown[];
  if (lv.length === 0) {
    console.log(`[${id}] skipped: no landesverbaende row`);
    return;
  }

  const existing = (await db().query(
    `SELECT 1 FROM landesverband_spokespeople WHERE landesverband_id = $1 LIMIT 1`,
    [id]
  )) as unknown[];
  if (existing.length > 0) {
    console.log(`[${id}] spokespeople: skipped, already maintained`);
  } else {
    console.log(
      `[${id}] spokespeople: ${dryRun ? 'would write' : 'writing'} ${entry.people.length}: ${entry.people
        .map((person) => person.name)
        .join(', ')}`
    );
    if (!dryRun) {
      for (const [position, person] of entry.people.entries()) {
        await db().query(
          `INSERT INTO landesverband_spokespeople (landesverband_id, name, role_title, note, position)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, person.name, person.roleTitle, person.note ?? null, position]
        );
      }
    }
  }

  const { headOfGovernment, coalition, inStateParliament } = entry.situation;
  const empty = (await db().query(
    `SELECT 1 FROM landesverbaende
      WHERE id = $1 AND head_of_government IS NULL AND coalition IS NULL
        AND in_state_parliament IS NULL`,
    [id]
  )) as unknown[];
  if (empty.length === 0) {
    console.log(`[${id}] situation: skipped, already maintained`);
    return;
  }
  console.log(
    `[${id}] situation: ${dryRun ? 'would write' : 'writing'} head=${headOfGovernment ?? '-'} | coalition=${coalition ?? '-'} | landtag=${inStateParliament ?? '-'}`
  );
  if (!dryRun) {
    await db().query(
      `UPDATE landesverbaende
          SET head_of_government = $2, coalition = $3, in_state_parliament = $4, updated_at = now()
        WHERE id = $1 AND head_of_government IS NULL AND coalition IS NULL
          AND in_state_parliament IS NULL`,
      [id, headOfGovernment, coalition, inStateParliament]
    );
  }
}

async function main(): Promise<void> {
  const { dryRun, only } = parseArgs();
  if (only !== null && !(only in SEED)) throw new Error(`Unknown --lv=${only}`);
  for (const [id, entry] of Object.entries(SEED)) {
    if (only !== null && only !== id) continue;
    await seedOne(id, entry, dryRun);
  }
}

main()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
