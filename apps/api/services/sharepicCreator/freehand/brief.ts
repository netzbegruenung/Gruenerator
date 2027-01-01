/**
 * The precise order for a free sharepic, as the calling model passes it
 * (`create_sharepic` with `gestaltung: 'frei'`). The texts are the whole of
 * what may stand on the image (see `textCheck.ts`); the rest are wishes.
 */
import { type SharepicSize } from '@gruenerator/contracts';
import { z } from 'zod';

export const FREEHAND_MAX_SLIDES = 8;

export const freehandTexteSchema = z
  .array(z.array(z.string().trim().min(1).max(300)).min(1).max(30))
  .min(1)
  .max(FREEHAND_MAX_SLIDES)
  .describe(
    'Jeder Text, der auf dem Bild stehen soll, wörtlich und in Lesereihenfolge: je Folie eine Liste (ein einzelnes Bild = eine Liste, z. B. [["Frohe Weihnachten", "Danke für eure Zeit"]]). Jede Überschrift, Zeile und jeder Listenpunkt ein eigener Eintrag. Nichts anderes erscheint auf dem Bild. Datum, Uhrzeit und Ort vollständig, Namen mit Funktion. Zitate nur mit Name, wenn die Person sie so gesagt hat. Fehlt eine Angabe, frag nach, erfinde nie etwas.'
  );

const wish = (max: number, description: string) =>
  z.string().trim().min(1).max(max).optional().describe(description);

export const freehandVorgabenSchema = z.object({
  texte: freehandTexteSchema,
  motiv: wish(
    400,
    'Was zu sehen sein soll (Ding, Ort, Natur, Form), z. B. „verschneites Dorf bei Nacht“ oder „alte Kinokarte mit Abriss“. Fotos kommen aus der Stockfoto-Suche, es wird nichts gemalt.'
  ),
  stimmung: wish(200, 'Ton und Anlass, z. B. „ruhig und warm“ oder „frech, Sommer“'),
  aufbau: wish(
    600,
    'Gewünschte Anordnung, z. B. „Rezept: Zutaten links, Schritte rechts“ oder „Gutschein mit Abschnitt zum Ausschneiden“'
  ),
});
export type FreehandVorgaben = z.infer<typeof freehandVorgabenSchema>;

export const FREEHAND_HEIGHTS: Record<SharepicSize, number> = {
  '4:5': 1350,
  '3:4': 1440,
  '1:1': 1080,
  '9:16': 1920,
};
export const FREEHAND_WIDTH = 1080;
