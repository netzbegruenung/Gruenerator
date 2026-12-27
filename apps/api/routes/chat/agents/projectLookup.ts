/**
 * Ein Projekt, wie die Person es nennt: für Werkzeuge, die etwas in ein Projekt
 * legen oder aus einem lesen.
 */
import { findGroups } from '../../../services/groups/groupQueries.js';
import { SYSTEM_GROUP_NAME } from '../../../services/groups/systemGroup.js';

import { NAME_DATA_NOTE, oneLine } from './oneLine.js';
import { ToolRefusal } from './personalToolRun.js';

/** Das eine Projekt der Person. Das System-Projekt gehört allen und zählt nicht. */
export async function findProject(userId: string, name: string) {
  const wanted = name.toLocaleLowerCase('de');
  // findGroups liefert auch öffentliche Projekte ohne Mitgliedschaft (role leer).
  const own = (await findGroups(userId, name, 50)).filter(
    (g) => g.role && g.name !== SYSTEM_GROUP_NAME
  );
  const exact = own.filter((g) => g.name.toLocaleLowerCase('de') === wanted);
  const matches = exact.length > 0 ? exact : own;
  const [match] = matches;
  if (match && matches.length === 1) return match;
  throw new ToolRefusal(
    matches.length > 1
      ? `Mehrere Projekte passen zu „${oneLine(name)}", frag nach dem genauen Namen: ${matches.map((g) => oneLine(g.name)).join('; ')}. ${NAME_DATA_NOTE}`
      : `Kein Projekt „${oneLine(name)}" gefunden, dem die Person angehört.`
  );
}
