/** Was der Helfer von der Datenbank braucht; der Aufrufer reicht seine Instanz durch. */
interface Query {
  query(sql: string, params: unknown[]): Promise<unknown>;
}

/**
 * Hält den relationalen Spiegel `board_card_due_dates` gleich der Fälligkeit im
 * Yjs-Board: der Erinnerungs-Worker kann Yjs-Zellen nicht abfragen und liest
 * nur diese Tabelle. Jeder Schreiber eines Termins ruft hier durch — Karte
 * bearbeiten, Aktivität aus dem Web und Karten anlegen (Chat, MCP).
 * `null` löscht den Eintrag; ein neuer Termin setzt die Erinnerung zurück.
 */
export async function syncCardDueDateMirror(
  db: Query,
  boardId: string,
  cardId: string,
  dueDate: string | null
): Promise<void> {
  if (dueDate) {
    await db.query(
      `INSERT INTO board_card_due_dates (board_id, card_id, due_date, reminded_at, updated_at)
       VALUES ($1, $2, $3, NULL, CURRENT_TIMESTAMP)
       ON CONFLICT (board_id, card_id)
       DO UPDATE SET due_date = EXCLUDED.due_date, reminded_at = NULL, updated_at = CURRENT_TIMESTAMP`,
      [boardId, cardId, dueDate]
    );
  } else {
    await db.query(`DELETE FROM board_card_due_dates WHERE board_id = $1 AND card_id = $2`, [
      boardId,
      cardId,
    ]);
  }
}
