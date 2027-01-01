/**
 * Board-Art aus `collaborative_documents.content`. Die Spalte ist `TEXT`, `pg`
 * liefert also einen String mit JSON (`{board_type, preview}`); ein Objekt wie
 * in Tests wird ebenso gelesen. Fehlt die Angabe oder ist sie unlesbar: Kanban.
 */
export function boardTypeOfContent(content: unknown): 'kanban' | 'whiteboard' {
  let value = content;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return 'kanban';
    }
  }
  return value !== null &&
    typeof value === 'object' &&
    (value as { board_type?: unknown }).board_type === 'whiteboard'
    ? 'whiteboard'
    : 'kanban';
}
