/**
 * Was ein Werkzeug nach `emitToolConfirmAction` dem Modell zurückgibt. Ein
 * blankes `{ ok: true }` las das Modell als erledigt und schrieb „Erledigt! 13
 * Karten hinzugefügt", obwohl noch keine geschrieben war (live 10.12.2026).
 */
export function awaitingConfirmation(
  note: string,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    ...extra,
    ok: true,
    needsConfirmation: true,
    note: `${note} ${CONFIRM_PENDING_HINT}`,
  };
}

export const CONFIRM_PENDING_HINT =
  'Noch NICHT ausgeführt: die Person sieht dafür eine Bestätigungskarte und klickt selbst. Schreib nicht, dass es erledigt ist, sondern dass die Karte zur Bestätigung bereitliegt.';

/**
 * Steht hinter diesem Ergebnis eine Karte? `needsConfirmation` allein sagt das
 * nicht: auch die Rückfragen im Text (`confirmGate`) tragen es.
 */
export function awaitsCardClick(result: Record<string, unknown> | undefined): boolean {
  return (
    result?.needsConfirmation === true &&
    typeof result.note === 'string' &&
    result.note.endsWith(CONFIRM_PENDING_HINT)
  );
}
