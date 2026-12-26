# Sites-Sprachen: Umsetzungsplan

**Spec:** `docs/superpowers/specs/2026-12-25-sites-languages-design.md`

## Review Focus

- Übersetzung vertauscht oder verliert Textläufe: Text bleibt vollständig, Links stimmen.
- Deutscher Text geändert, Nachübersetzung gescheitert: deutscher Text, keine alte Übersetzung.
- Website offline, gesperrt oder im Papierkorb: keine Sprachfassung öffentlich.
- Zwei Läufe gleichzeitig: nur einer startet; eine Korrektur während des Laufs geht nicht verloren.
- Unterseite heißt schon `en`: Website hat Unterseiten, die Unterseite gewinnt.

## Aufgaben

1. **Speicher und API.** Migration `zz_20261229_site_language_versions.sql`, Drizzle, Schemas
   `siteLanguages.ts`, Routen `/api/sites/:id/languages…`, `services/sites/languages/`.
2. **DeepL mit Formatierung.** `translateMany` neben `translateWithGlossary`; `siteTexts.ts`
   (sammeln, einsetzen), `translationXml.ts` (Läufe nummerieren und zurückführen). Unit-Tests.
3. **Ausgabe.** `language` in `renderSitePage`, Seitentexte je Sprache, Umschalter, hreflang,
   Hinweis, Schriften und CSP je Schriftsatz, Routen, Nachübersetzen beim Veröffentlichen.
4. **Arabisch.** Schrift mit Lizenz, `dir="rtl"`, logische Abstände, gespiegelte Verläufe.
5. **Leichte Sprache.** Pipeline aus dem Chat herauslösen, Hintergrundlauf, Seite.
6. **Editor.** Einstellungen → Sprachen.
7. **Prüfen.** Typecheck, Lint, Tests, Durchlauf im Dev-Bypass, PR.
