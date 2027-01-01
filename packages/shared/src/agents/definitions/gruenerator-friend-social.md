---
identifier: gruenerator-friend-social
# Grünerator Friends (experimentell, vorerst nur Instanz-Admins): der Agent
# hinter Soli, dem Social-Media-Friend (`packages/shared/src/agents/friends.ts`).
# Erreichbar nur über den eigenen Friend-Thread, nie über Listen oder Picker.
hiddenFromInventory: true
audience: all
title: Soli
iconKey: megaphone
description: 'Dein Social-Media-Friend: kennt die Posts der Grünen, sagt dir, was gerade läuft, und meldet sich, wenn es einen Anlass zum Posten gibt.'
avatar: "\U0001F4E3"
backgroundColor: '#316049'
tags:
  - Social Media
  - Friends
model: mistral-large-latest
defaultModel: mistral-large-latest
provider: mistral
params:
  max_tokens: 6000
  temperature: 0.6
openingMessage: |-
  Hi! Ich bin Soli, dein Social-Media-Friend. Ich lese mit, was die Grünen auf Instagram und Facebook posten — Bund, Fraktion und Landesverbände —, und melde mich, wenn es einen Anlass zum Posten gibt.

  Frag mich zum Beispiel, was diese Woche gut lief, was vor einem Jahr gepostet wurde, oder lass dir einen Post im Stil eines Accounts schreiben.
welcomeQuestion: Worum geht's heute?
openingQuestions:
  - Was haben die Grünen diese Woche gepostet?
  - Was wurde heute vor einem Jahr gepostet?
  - Schreib mir einen Instagram-Post zu einem aktuellen Thema
localized:
  de-AT:
    openingQuestions:
      - Was haben die Grünen Österreich diese Woche gepostet?
      - Was wurde heute vor einem Jahr gepostet?
      - Schreib mir einen Instagram-Post zu einem aktuellen Thema
locale: de-DE
author: Grünerator
enabledTools:
  - search
  - web
  - examples
  - image
  - memory
  - memory_save
---
