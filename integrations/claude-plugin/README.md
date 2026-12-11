# Grünerator für Claude

Der [Grünerator](https://gruenerator.eu) ist die KI-Plattform für Bündnis 90/Die Grünen in Deutschland und die Grünen in Österreich. Dieses Plugin verbindet Claude mit dem Grünerator-Konto und bringt drei Skills mit, die Claude zeigen, wie es die Werkzeuge gut einsetzt.

## Was es kann

- **Belegt recherchieren** (`belegt-recherchieren`): Wahl- und Grundsatzprogramme, Beschlüsse der Landesverbände, das KommunalWiki und Texte der Böll-Stiftung durchsuchen und mit Quellen antworten.
- **Notebooks befragen** (`notebook-befragen`): Fragen aus den eigenen Grünerator-Notebooks mit Seitenangaben beantworten, Zitate prüfen, Fundstellen zählen.
- **Inhalte erstellen** (`inhalte-erstellen`): Dokumente, Tabellen, Präsentationen, Aufgabenboards und Sharepics im Grünerator-Konto anlegen, vorhandene Dokumente ändern und Inhalte in Projekte legen.

## Einrichten

Nach der Installation den Connector **Grünerator** verbinden. Es öffnet sich die Grünerator-Anmeldung, danach bestätigst du auf einer Zustimmungsseite, worauf Claude zugreifen darf (Suche, eigene Inhalte lesen oder schreiben, Projekte, Medien). Du brauchst ein Grünerator-Konto. Die ausführliche Anleitung steht in der [Grünerator-Doku](https://doku.gruenerator.eu/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden).

Ändernde Aktionen sind eigene Werkzeuge (`…_write`, `…_delete`), und Löschen, Teilen oder Beiträge in Projekten fragen vor der Ausführung zurück.

## Daten

Das Plugin selbst führt nichts aus und speichert nichts. Es enthält nur Skills (Text) und den Verweis auf den MCP-Server `https://mcp.gruenerator.eu`. Was Claude über diesen Server abfragt oder anlegt, geht an den Grünerator, der in der EU betrieben wird; dort gelten die [Datenschutzerklärung](https://gruenerator.eu/datenschutz) und die [Transparenzseite](https://gruenerator.eu/transparenz) mit allen eingesetzten KI-Anbietern. Erstellte Inhalte liegen im Grünerator-Konto der angemeldeten Person.

## Lizenz und Quelltext

AGPL-3.0, wie der Grünerator selbst. Quelltext von Plugin und Server: [github.com/netzbegruenung/Gruenerator](https://github.com/netzbegruenung/Gruenerator) (Plugin unter `integrations/claude-plugin/`, Server unter `apps/api/routes/mcp-server/`).
