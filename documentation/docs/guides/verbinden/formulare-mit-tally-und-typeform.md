---
sidebar_label: 'Formulare mit Tally & Typeform'
laender: [de, at]
sidebar_position: 3
tags: [konnektoren, formulare]
description: 'Mit dem Grünerator-Chat Formulare in Tally oder Typeform anlegen, Felder gezielt ändern und den Entwurf vor der Veröffentlichung prüfen.'
---

# Wie erstelle ich Formulare mit Tally oder Typeform?

Eine Anmeldung fürs Sommerfest oder ein kurzes Feedbackformular: **Beschreibe im Grünerator, was du brauchst, und der verbundene Formulardienst legt einen Entwurf an.** Danach prüfst du ihn beim Anbieter und veröffentlichst ihn selbst.

:::warning[Experimentelles Feature]
Konnektoren sind experimentell. Mit Tally entsteht ein vollständiger Entwurf, Feldregeln brauchen manchmal Nacharbeit. Mit Typeform klappt im Test bisher nur ein leerer Entwurf; die Fragen ergänzt du dort selbst.
:::

## 1. Den Formulardienst verbinden

Öffne **Einstellungen → Konnektoren**, suche unter **Dienste verbinden** nach **Tally** oder **Typeform** und klicke auf **Verbinden**. Hat dein Typeform-Konto EU-Hosting, wähle den passenden Eintrag **Typeform (EU …)**.

Nach der Anmeldung steht der Dienst unter **Verbunden**. Klicke auf **Testen**.

![Aktive Tally- und Typeform-Verbindungen im Grünerator; sichtbar sind nur Konnektoren und öffentliche Serveradressen](/img/guides/formulare/formular-konnektoren.jpg)

Für Tally geht statt der Anmeldung auch ein API-Key aus **Settings → API keys** in Tally. Füge ihn beim Eintrag unter **oder API-Key** ein, nie in den Chat.

## 2. Den Auftrag geben

Öffne einen neuen Chat, tippe `@tally` oder `@typeform` und wähle den Dienst aus. Nenne Titel, Felder, Pflichtangaben und Auswahlmöglichkeiten:

> Erstelle mit @tally ein neues Formular als unveröffentlichten Entwurf mit dem Titel „Anmeldung zum Sommerfest“. Felder: Vorname und E-Mail als Pflichtangaben; Anzahl der Personen (1 bis 5, Pflicht); freiwillige Hilfe beim Aufbau oder Abbau (Mehrfachauswahl, optional).

## 3. Die Aktionen prüfen

Vor jedem Werkzeugaufruf fragt der Chat nach. Öffne **Übergabewerte anzeigen** und erlaube den Aufruf mit **Einmal erlauben**, wenn er zum Auftrag passt. Ein Formular entsteht oft in mehreren Schritten, warte also auf den Abschluss.

![Tally-Auftrag im Chat und einmalige Freigabe für create_new_form mit dem neutralen Demo-Titel](/img/guides/formulare/tally-chat-freigabe.jpg)

Passt ein Aufruf nicht, wähle **Ablehnen** und schreibe dazu, was stattdessen passieren soll.

## 4. Den Entwurf prüfen und veröffentlichen

Öffne den Bearbeitungslink aus der Antwort und prüfe die echten Felder, nicht nur die Zusammenfassung im Chat: Pflichtfelder, Zahlenbereiche, Mehrfachauswahl, Texte und den Status **Entwurf**.

![Vorschau des durch den Grünerator angelegten Tally-Demoformulars mit fiktiven Inhalten und zwei ausgewählten Hilfe-Optionen](/img/guides/formulare/tally-formular-vorschau.jpg)

Korrekturen forderst du im Chat an, mit `@tally` und dem Bearbeitungslink, damit kein zweites Formular entsteht. Kleinere Änderungen gehen im Editor des Anbieters oft schneller.

Teste das Formular in der Vorschau mit fiktiven Angaben und ergänze einen Hinweis zum Datenschutz. Dann veröffentlichst du es beim Anbieter und teilst den **Teilnahme-Link**, nicht den Bearbeitungslink.

## Wenn etwas nicht klappt

- **Nur ein Textvorschlag im Chat?** Wähle den Dienst über `@` aus und fordere ausdrücklich einen Entwurf an.
- **Der Chat will ein zweites Formular anlegen?** Lehne ab und nenne in einer neuen Anfrage den Link zum bestehenden Entwurf.
- **Typeform meldet Zugriffsprobleme?** Prüfe Konto, Workspace und den passenden EU-Eintrag.

## Weiterlesen

- **[Konnektoren einrichten](./konnektoren-einrichten.mdx)**: Verbindung, Test und Werkzeugfreigaben im Grünerator.
- **[Tally MCP](https://tally.so/help/mcp)** und **[Typeform MCP](https://help.typeform.com/hc/en-us/articles/50533862636308-Connect-Typeform-to-your-AI-with-the-Typeform-MCP-server)**: Anmeldung auf Anbieter-Seite.
