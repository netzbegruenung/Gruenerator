---
name: belegt-recherchieren
description: Belegte Recherche in Wahl- und Grundsatzprogrammen und Beschlüssen von Bündnis 90/Die Grünen (Deutschland) und den Grünen (Österreich). Für Fragen wie „Was sagen die Grünen zu …?“, „Steht im Wahlprogramm etwas zu …?“, „Was hat der Landesverband zu … beschlossen?“, für Argumentationshilfen, Faktenchecks zur Programmlage und Texte, die sich auf grüne Positionen stützen sollen.
---

# Belegt recherchieren in grünen Programmen und Beschlüssen

Die Grünerator-Werkzeuge liefern Fundstellen, keine fertigen Antworten. Die Antwort schreibst du selbst, aus den Treffern und mit Quellenangaben.

## Ablauf

1. **Land klären.** Deutschland (DE) oder Österreich (AT)? Steht es nicht im Gespräch, frag nach, statt zu raten. Die Programme beider Parteien unterscheiden sich.
2. **Sammlung wählen.** `gruenerator_search` durchsucht ohne Angabe die Standardsammlung. Landesverbände, das KommunalWiki und die Böll-Stiftung sind eigene Sammlungen und müssen über `collection` ausdrücklich gewählt werden. Welche es gibt, steht in der Beschreibung des Werkzeugs.
3. **Mehrfach suchen.** Rufe `gruenerator_search` mit zwei bis vier Varianten des Themas auf: erst den wichtigsten Begriff allein, dann eine Zusammensetzung, dann ein Synonym („Wärmepumpe“, „Heizungsgesetz“, „klimafreundlich heizen“). Ganze Sätze als Suchanfrage liefern schlechtere Treffer als einzelne Begriffe.
4. **Filter nur mit echten Werten.** Vor einer gefilterten Suche (Jahr, Dokumentart, Landesverband) nennt `gruenerator_get_filters` die Werte, die in der Sammlung wirklich vorkommen.
5. **Schreiben und belegen.** Fasse zusammen, was die Treffer sagen, und nenne zu jeder Aussage die Quelle mit Titel und Link aus dem Treffer. Zwei Treffer mit demselben `ref` sind eine Quelle. Was die Treffer nicht hergeben, sagst du offen, statt es zu ergänzen.

## Passende Werkzeuge daneben

- `gruenerator_examples_search` findet Beispieltexte (Pressemitteilungen, Social-Media-Posts) als Vorlage für Ton und Aufbau.
- `umfragen` liefert aktuelle Umfragewerte, `briefing_lesen` die Nachrichtenlage des Tages.

## Was diese Recherche nicht kann

Sie kennt nur, was in den Sammlungen des Grünerators steht. Für aktuelle Nachrichten oder Positionen anderer Parteien ist eine Websuche das richtige Mittel.
