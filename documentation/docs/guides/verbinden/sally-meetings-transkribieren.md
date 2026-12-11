---
sidebar_label: 'Protokoll mit Sally'
laender: [de, at]
sidebar_position: 4
tags: [konnektoren, protokolle]
description: 'Videokonferenzen mit Sally transkribieren und im Grünerator daraus Protokolle, Aufgaben und Briefings erstellen.'
---

# Wie mache ich mit Sally aus einer Videokonferenz ein Protokoll?

**Sally zeichnet die Sitzung auf und transkribiert sie. Im Grünerator machst du daraus ein Protokoll**, eine Aufgabenliste oder ein Briefing für den nächsten Termin.

:::warning[Experimentelles Feature]
Konnektoren sind derzeit experimentell. Anmeldung und verfügbare Werkzeuge können sich ändern.
:::

Du brauchst ein Sally-Konto, in dem Sally MCP freigeschaltet ist, und das Einverständnis der Beteiligten zur Aufzeichnung.

## 1. Die Videokonferenz in Sally transkribieren

Lade Sally zum Meeting ein oder lade eine vorhandene Aufnahme hoch. Wie das geht, beschreibt Sally unter **[Meetings aufzeichnen](https://help.sally.io/de/guides/meetings-aufzeichnen/uebersicht/)**. Prüfe im fertigen Transkript Namen, Zahlen und Sprecher*innen.

## 2. Sally mit dem Grünerator verbinden

1. Öffne im Grünerator **Einstellungen → Konnektoren**.
2. Suche unter **Dienste verbinden** nach **Sally** und klicke auf **Verbinden**.
3. Melde dich bei Sally an und bestätige die Freigabe.
4. Klicke unter **Verbunden** auf **Testen**.

![Sally-Konnektor im Grünerator mit aktivierter Verbindung und erfolgreichem Test; sichtbar sind ausschließlich Serveradresse und Werkzeugnamen](/img/guides/sally/gruenerator-sally-verbindung.jpg)

Klappt die Anmeldung nicht, erstelle in Sally unter **Einstellungen → Integrationen → MCP** einen Token und füge ihn beim Sally-Eintrag unter **oder API-Key** ein.

## 3. Das richtige Gespräch auswählen

Tippe im Chat `@sally`, wähle Sally aus und grenze die Suche ein:

> Suche mit @sally nach dem Meeting „Planung Sommerfest“ vom 20. Oktober. Zeige mir nur die Treffer mit Datum und Titel.

Prüfe jede Werkzeuganfrage, bevor du sie erlaubst. Für ein Protokoll brauchst du nur Such- und Lesewerkzeuge.

## 4. Aus dem Transkript ein Protokoll machen

Nenne das Format und sag, wie mit Lücken umzugehen ist:

> Verwende den zweiten Treffer. Erstelle ein Ergebnisprotokoll mit Beschlüssen, offenen Fragen und nächsten Schritten. Trenne Beschlüsse von bloßen Vorschlägen und erfinde keine Fristen.

![Echtes Chat-Ergebnis aus einem fiktiven Transkript: getrennte Beschlüsse, Aufgaben und offene Fragen mit Zeitstempeln](/img/guides/sally/sally-chat-protokoll.jpg)

Genauso bekommst du eine Aufgabenliste mit Person und Frist oder ein Briefing für den Folgetermin. Prüfe Beschlüsse, Zuständigkeiten und Fristen vor der Weitergabe am Transkript.

## Wenn etwas nicht klappt

- **Sally wird im Chat nicht genutzt?** Prüfe **Aktiv** und wähle Sally über `@` aus.
- **Das Gespräch wird nicht gefunden?** Prüfe Titel, Zeitraum und deinen Zugriff direkt in Sally.
- **„Token erstellen“ fehlt?** Lass Sally MCP von eurer Administration freischalten.

## Weiterlesen

- **[Konnektoren einrichten](./konnektoren-einrichten.mdx)**: Verbindung, Werkzeugfreigaben und Verwaltung im Grünerator.
- **[Sally: Allgemeines MCP-Setup](https://help.sally.io/de/guides/integrationen/allgemeines-setup/)**: Einrichtung auf Sally-Seite.
