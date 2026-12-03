---
sidebar_custom_props:
  group: Wissen
laender: [de, at]
sidebar_position: 14
title: Parteitage
description: 'Reden eines Parteitags als 9:16-Reels, mit Untertiteln und Statistik.'
---

# Parteitage

Unter **Parteitage** (`/parteitage`) liegen die Reden eines Parteitags, geschnitten als Reels im 9:16-Format. Jeder Parteitag hat eine eigene Seite mit allen Reden, der Statistik und der Karte.

## Zugang

Vorerst sind Parteitage nur für Instanz-Admins sichtbar; für alle anderen Personen existiert die Seite noch nicht.

Zunächst sind Parteitage **passwortgeschützt**. Das Passwort bekommst du von den Verantwortlichen, es steht nicht im Grünerator. Auf der Seite des Parteitags gibst du es unter **Entsperren** ein. Parteitage ohne Passwort sind für alle eingeloggten Personen des passenden Landes (Deutschland oder Österreich) offen.

## Eine Rede weiterverwenden

Bei jeder Rede stehen zwei Wege offen:

- **In Editor laden** öffnet die Rede im Video Editor. Dort kannst du [die Rede schneiden und gestalten](../guides/bilder-videos/video-schneiden.mdx).
- **Nur untertiteln** untertitelt die **ganze Rede** auf dem Server. Du bekommst ein fertiges Video, das du mit **Herunterladen** speicherst. Wie du Text oder Darstellung änderst, zeigt der [Guide zu Auto-Untertitel](../guides/bilder-videos/video-untertiteln.mdx).

Ist die Originaldatei nicht mehr vorhanden, steht „Quelle nicht mehr verfügbar“ am Projekt im Simple Reel, das du aus der Rede erstellt hast.

## Statistik

Die Statistik des Parteitags zeigt drei Dinge:

- **Kreisfreie Städte und Kreise:** Woher kamen die Redebeiträge, dargestellt auf einer Karte.
- **Wahlergebnisse:** Ergebnisse der Wahlgänge des Parteitags.
- **Themen:** Worüber gesprochen wurde.

Bei Vergleichen prüft der Grünerator, ob ein Unterschied zufällig sein kann. Weil viele Vergleiche gleichzeitig laufen, wird die Falschentdeckungsrate nach **Benjamini-Hochberg** korrigiert. Das Ergebnis trägt eine von zwei Kennzeichnungen:

- **Hinweis:** Auffälligkeit, die ein Blick wert ist, aber nach der Korrektur nicht sicher genug ist.
- **belastbar:** Der Unterschied besteht auch nach der Korrektur.

Eine Auswertung nach Geschlecht gibt es nicht. Bei Wahlplätzen unterscheidet der Grünerator nur zwischen Frauenplatz und offenem Platz.

## Kartenquelle

Die Karte beruht auf den Verwaltungsgrenzen VG250: © GeoBasis-DE / BKG (2026), dl-de/by-2.0.
