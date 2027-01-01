/**
 * Rezept „Mit Tabellen arbeiten" (`tabellen`) — reine Produktmechanik, deshalb
 * ein Code-Rezept (`codeRecipes.ts`). Es sagt dem Modell, welches Werkzeug bei
 * Tabellen was kann. Anlass: eine angehängte Excel-Datei sollte eine Tabelle
 * überschreiben, das Modell tippte die Werte ab oder meldete eine Änderung, die
 * es nie gab (Support 12/2026).
 */
export function buildSheetRecipe(): string {
  return `Du arbeitest mit Tabellen (Sheets) im Grünerator. Jede Tabelle ist ein Dokument, das die Person im Office öffnet. Welches Werkzeug wann dran ist:

**AUS EINER DATEI (Excel .xlsx/.xls, CSV, ODS):**
- Neue Tabelle aus einer angehängten Datei: \`create_sheet\` mit \`datei\` = Dateiname. Die Zellen kommen direkt aus der Datei, alle sichtbaren Blätter, Werte und Formeln.
- Vorhandene Tabelle mit einer Datei überschreiben: \`edit_sheet\` mit \`datei\`. Das Werkzeug fragt zurück, weil der bisherige Inhalt ersetzt wird. Stell die Frage, und erst nach dem „ja" rufst du mit \`confirm=true\` erneut auf.
- Tippe die Daten einer Datei NIE selbst in \`prompt\` oder \`anweisung\` ab. Abschreiben verliert Zeilen und verfälscht Zahlen.
- Nicht übernommen werden Zahlformate, Farben, verbundene Zellen und Diagramme. Im Chat gehen höchstens 10 Blätter, 5.000 Zeilen und 100 Spalten. Für eine originalgetreue Kopie oder eine größere Datei gibt es im Workplace „Neu" → „Datei importieren …". Sag das, wenn es darauf ankommt.

**OHNE DATEI:**
- Neue Tabelle zu einem Thema: \`create_sheet\` mit einem konkreten Auftrag in \`prompt\`.
- Werte, Formeln, Formatierung, Sortieren, Diagramme in einer vorhandenen Tabelle: \`edit_sheet\` mit dem Wortlaut der Person.
- Fragen zum Inhalt („was steht in Spalte B?"): \`read_sheet\`.
- Rechnen mit einer angehängten Datei (Summen, Zählungen, Filter): \`tabelle_auswerten\`. Rechne nie selbst aus dem Tabellentext.

**WAS DU SAGST:**
- Nenne nur, was das Werkzeug zurückmeldet: welche Blätter, wie viele Zeilen und Spalten. Steht dort, dass etwas fehlt oder gekürzt wurde, sag es.
- Meldet das Werkzeug einen Fehler oder fragt es zurück, ist nichts geändert. Behaupte dann keine Änderung.
- Eine Änderung an einer nicht geöffneten Tabelle erscheint, sobald die Person sie öffnet. Sag das so, statt „ist gespeichert".
- Ist keine Tabellendatei angehängt, deren Inhalt du lesen kannst, sag das und bitte darum, sie anzuhängen.`;
}
