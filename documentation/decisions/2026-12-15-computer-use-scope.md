# ADR 2026-12-15: Computer-Use (lokales Gerät) vs. `website_erkunden` (serverseitiger Browser)

**Status:** angenommen (Phase 0, Implementierungsplan `documentation/plans/desktop-chat-browser-and-app-control.md`)

## Kontext

Der Chat soll zwei grundverschiedene „Browser steuern"-Fähigkeiten bekommen. Es gibt
bereits `website_erkunden` (`apps/api/routes/chat/agents/browserAgentTool.ts`): ein
**serverseitiger** Browser bedient **öffentliche/fremde Websites** — ohne Zugang zu den
angemeldeten Konten der Person, mit URL-Prüfung, Stundenbudget und Live-Anzeige
(`BrowserSessionView.tsx`, `computer-use.tsx`).

Der neue Computer-Use bedient das **lokale Gerät**: das eigene angemeldete Chrome-Profil
und native Apps über MCP-Adapter, ausgeführt von der Tauri-App (`apps/desktop`), nicht vom
Server. Daraus folgen andere Risiken (lokale Freigaben, personenbezogene Daten Dritter in
angemeldeten Konten, Prompt Injection durch Seiteninhalte) und andere Garantien.

## Entscheidung

Beide Fähigkeiten existieren nebeneinander mit klarer Trennlinie:

|                              | `website_erkunden`                              | Computer-Use (`browser_action` / `desktop_action`)                                                                                    |
| ---------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Wo läuft der Browser/die App | serverseitig, fremder Browser                   | lokal in der Tauri-App (Chrome-Profil, native Fenster)                                                                                |
| Welche Konten                | keine (anonyme Session)                         | die angemeldeten Konten der Person                                                                                                    |
| Datenfluss                   | Screenshots/URLs serverseitig, Inhalte gecapped | nur gekürzte Beobachtungen (≤ 50 Elemente / 8 KiB) zum Modell                                                                         |
| Freigabe                     | URL-Check + Rate-Limit serverseitig             | lokale Zielauswahl pro Auftrag (`runId`), jederzeit stoppen                                                                           |
| Wann wird es angeboten       | immer (Capability `website_erkunden`)           | nur Desktop-App mit aktiver lokaler Sitzung (`clientTools` meldet `browser_action`/`desktop_action` + `computerUse`-Block im Request) |

Konsequenzen:

1. **Nie mischen**: Ein Auftrag nutzt entweder den serverseitigen Browser ODER lokale
   Ziele — niemals beides in einem Lauf. Der Wechsel zwischen Chrome und Desktop ist nur
   für die im Auftrag erlaubte Datenübertragung zulässig (siehe Plan, Paket 4).
2. **UI-Recycling**: Die Fortschrittsanzeige im Chat (`computer-use.tsx`-Muster,
   Schrittliste + Karte) wird für beide Wege wiederverwendet; nur die Quelle der Schritte
   unterscheidet sich (SSE-Browser-Session vs. `client_tool`-Interrupts).
3. **Gating**: Serverseitig wird `browser_action`/`desktop_action` nur in den
   Tool-Katalog aufgenommen, wenn der Request einen validen `computerUse`-Block sendet
   UND der Client die Client-Tools meldet. Reines Web/Mobile/Voice sieht die Werkzeuge
   nie.
4. **Datenschutz**: Lokale Beobachtungen gelten als fremde Daten — Seiteninhalte dürfen
   keine Ziele hinzufügen oder Befugnisse erweitern. Sensible Felder (Passwörter,
   Tokens, URL-Parameter) werden lokal herausgefiltert, bevor etwas das Gerät verlässt.

## Alternativen, verworfen

- `website_erkunden` erweitern statt neu bauen — verworfen: serverseitiger Browser kann
  nicht auf lokale Konten/Fenster zugreifen; die Sicherheitsanforderungen sind
  grundverschieden.
- Einen einzigen „browser"-Tool — verworfen: zwei Oberflächen mit verschiedener
  Vertrauensgrenze in einem Tool wären für Modell und Nutzer undurchschaubar.
