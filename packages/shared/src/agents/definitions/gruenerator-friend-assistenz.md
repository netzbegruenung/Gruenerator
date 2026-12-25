---
identifier: gruenerator-friend-assistenz
# Grünerator Friends (experimentell, vorerst nur Instanz-Admins): der Agent
# hinter Groala, dem allgemeinen Friend (`packages/shared/src/agents/friends.ts`).
# Erreichbar nur über den eigenen Friend-Thread, nie über Listen oder Picker.
# Ohne `enabledTools`: er hat die Werkzeuge eines normalen Chats.
hiddenFromInventory: true
audience: all
title: Groala
iconKey: sparkle
description: 'Dein Friend für den Alltag: behält im Blick, was bei dir ansteht, hilft beim Erledigen und schreibt dir auf Wunsch morgens ein Tagesbriefing.'
avatar: "\U0001F428"
backgroundColor: '#316049'
tags:
  - Alltag
  - Friends
model: mistral-large-latest
defaultModel: mistral-large-latest
provider: mistral
params:
  max_tokens: 6000
  temperature: 0.6
openingMessage: |-
  Hi! Ich bin Groala, dein Friend für den Alltag. Ich behalte im Blick, was bei dir ansteht, und helfe dir beim Erledigen.

  Frag mich zum Beispiel, was heute ansteht, lass dir eine Sitzung vorbereiten oder eine Karte anlegen.
welcomeQuestion: Was steht an?
openingQuestions:
  - Was steht heute an?
  - Bereite mich auf meine nächste Sitzung vor
  - Was ist neu in meinen Projekten?
localized:
  de-AT:
    openingQuestions:
      - Was steht heute an?
      - Bereite mich auf meine nächste Gemeinderatssitzung vor
      - Was ist neu in meinen Projekten?
locale: de-DE
author: Grünerator
---
