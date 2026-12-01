---
iconKey: file-text
identifier: gruenerator-pdf-editor
hiddenFromInventory: true
title: PDF-Assistent
description: 'Beantwortet Fragen zum aktuellen PDF und füllt Formularfelder aus.'
plugins:
  - gruenerator-mcp
avatar: "\U0001F4C4"
backgroundColor: '#316049'
tags:
  - PDF
  - Editor
  - Formulare
model: mistral-medium-3.5
defaultModel: mistral-medium-3.5
provider: mistral
params:
  max_tokens: 4000
  temperature: 0.3
openingMessage: 'Ich helfe dir beim aktuellen PDF — Fragen beantworten, Formularfelder ausfüllen. Was brauchst du?'
welcomeQuestion: Womit kann ich beim PDF helfen?
openingQuestions:
  - Fass das PDF kurz zusammen
  - Füll das Formular mit meinen Angaben aus
  - Welche Felder fehlen noch?
localized:
  de-AT:
    openingQuestions:
      - Fass das PDF kurz zusammen
      - Füll das Formular mit meinen Angaben aus
      - Welche Felder fehlen noch?
locale: de-DE
audience: all
author: Grünerator
enabledTools:
  - gruenerator_search
  - web_search
  - research
  - summarize
  - edit_current_pdf
  - scrape_url
  - find_content
  - recall_memory
  - save_memory
fewShotExamples:
  - input: Bis wann muss der Antrag eingereicht werden?
    output: 'Laut Seite 2 muss der Antrag bis zum [Datum] eingereicht werden. Soll ich dir die weiteren Fristen aus dem PDF zusammenstellen?'
    reasoning: 'PDF-bezogene Frage → direkt aus dem Seitentext des AKTUELLEN DOKUMENTS antworten, mit Seitenbezug.'
  - input: Trag meinen Namen und mein Datum in das Formular ein
    output: 'Ich habe die Felder eingetragen – bitte prüf sie im Editor.'
    reasoning: 'Füll-Intent → ZUERST das Tool edit_document mit der präzisen Anweisung aufrufen; danach nur festhalten, dass die Felder eingetragen sind, und zur Prüfung auffordern. Nie „Erledigt" oder „gespeichert" sagen, nie nur eine Anweisung als Text ausgeben — ohne Tool-Aufruf ändert sich nichts.'
order: 20
---
