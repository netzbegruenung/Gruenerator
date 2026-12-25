---
sidebar_custom_props:
  group: KI verstehen
sidebar_label: Risiken
laender: [de, at]
sidebar_position: 5
description: 'Wie du falsche KI-Antworten, Verzerrungen und Datenschutzrisiken erkennst und was der EU AI Act regelt.'
---

# Risiken und Gefahren

Sprachmodelle helfen beim Entwerfen, Zusammenfassen und Recherchieren. Auch ein flüssig geschriebener Text kann falsche Zahlen, verzerrte Darstellungen oder erfundene Quellen enthalten. Für die politische Arbeit lohnt sich deshalb eine Prüfung vor der Weitergabe.

## 1. Technische Einschränkungen der LLMs

### Mangel an gesundem Menschenverstand

Ein Modell arbeitet mit dem Kontext, den es erhält. Fehlen etwa die Zuständigkeit eines Gremiums oder der Termin eines Beschlusses, kann es Lücken durch plausible Annahmen füllen. Gib solche Fakten mit und lass Annahmen kenntlich machen.

### Halluzinationen

Ein Sprachmodell kann falsche Angaben als sichere Fakten ausgeben. Das betrifft auch scheinbar genaue Zitate, URLs und Paragrafen. Öffne Belege, die eine Antwort nennt, und prüfe, ob sie die Aussage tatsächlich stützen. Bei Angaben zu einem Antrag lohnt sich der Vergleich mit dem Originalbeschluss oder der amtlichen Quelle. [Technischer Bericht zu GPT-4](https://arxiv.org/abs/2303.08774)

### Begrenztes Kontextfenster

Ein Modell verarbeitet pro Anfrage nur eine begrenzte Menge an **Tokens**, also Textbausteinen. Dazu zählen neben deiner Frage auch der mitgegebene Verlauf und Quellen. In langen Gesprächen können ältere Details fehlen oder zusammengefasst werden. Wiederhole die entscheidenden Vorgaben, wenn sie für einen neuen Schritt gebraucht werden. [Erklärung zu Tokens und Kontextgrenzen](https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens)

### Datenschutzbedenken

Prüfe vor dem Hochladen, welche Informationen ihr für die Aufgabe braucht und weitergeben dürft. Für einen Textentwurf genügt oft eine Fassung ohne Namen, Kontaktdaten oder vertrauliche Fallangaben. Informationen zur Verarbeitung findest du in den [Datenschutzhinweisen des Grünerators](https://gruenerator.eu/datenschutz).

## 2. Ethische und gesellschaftliche Risiken

### Verzerrungen (Bias)

Modelle können Ungleichheiten aus Trainingsdaten reproduzieren. Beispielsweise können sie verschiedene sprachliche oder gesellschaftliche Perspektiven unterschiedlich gut abbilden. Achte beim Prüfen darauf, welche Betroffenen vorkommen, welche fehlen und ob der Text einer Gruppe pauschal Eigenschaften zuschreibt.

### Schädliche Inhalte und Missbrauchspotenzial

Generative KI kann die Verbreitung von Hass, Belästigung, Betrug oder Falschinformationen erleichtern. Bei scheinbar persönlichen Nachrichten mit einer Geldforderung oder Bitte um Zugangsdaten prüfe die Identität über einen bekannten Kontaktweg.

### Fehlinformation und Manipulation

Mit generativer KI lassen sich Texte, Bilder, Stimmen und Videos verändern oder nachbilden. Besonders täuschende Aufnahmen realer Personen oder Ereignisse werden als **Deepfakes** bezeichnet. Prüfe Herkunft und ursprünglichen Kontext, bevor du fragliche Inhalte weiterverbreitest. Für eigene Veröffentlichungen hilft der [Kennzeichnungs-Guide](./Kennzeichnungs-Guide.md).

## 3. Regulatorische Risiken und verbotene Praktiken laut EU AI Act

Der EU AI Act regelt KI nach Verwendungszweck und Risiko. [Überblick der Europäischen Kommission](https://digital-strategy.ec.europa.eu/en/policies/regulatory-framework-ai)

### Verbotene KI-Praktiken (Artikel 5 des AI Act)

Die folgenden Punkte fassen wichtige Anwendungsfälle zusammen. Voraussetzungen und Ausnahmen stehen im [Artikel 5](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-5).

#### Manipulative KI-Systeme

Das Verbot erfasst bestimmte unterschwellige, absichtlich manipulative oder täuschende Verfahren sowie das Ausnutzen von Schutzbedürftigkeit, etwa wegen Alters, Behinderung oder sozialer Lage. Entscheidend sind die Voraussetzungen im Gesetz, darunter die wesentliche Beeinflussung des Verhaltens und ein erheblicher Schaden oder dessen hinreichende Wahrscheinlichkeit.

#### Soziale Bewertung (Social Scoring)

Das Verbot greift bei KI-gestützten sozialen Bewertungen, die zu einer Benachteiligung in einem sachfremden Zusammenhang oder zu einer ungerechtfertigten beziehungsweise unverhältnismäßigen Benachteiligung führen.

#### Echtzeit-Biometrische Fernidentifizierung

Der AI Act beschränkt die biometrische Echtzeit-Fernidentifizierung für die Strafverfolgung im öffentlich zugänglichen Raum. Sie ist dort grundsätzlich untersagt. Für eng begrenzte Ausnahmen gelten strenge Voraussetzungen und besondere Genehmigungsregeln.

#### Risikobewertung von Straftaten basierend auf Profiling

Verboten sind Systeme, die das individuelle Risiko einer Straftat allein aus Profiling oder persönlichen Merkmalen ableiten. Für die Unterstützung einer menschlichen Bewertung auf Grundlage überprüfbarer Tatsachen mit direktem Bezug zu einer Straftat enthält der Artikel eine Ausnahme.

#### Weitere verbotene Praktiken

- Der Artikel erfasst auch das wahllose Sammeln von Gesichtsbildern zur Erstellung oder Erweiterung von Gesichtserkennungsdatenbanken.
- Emotionserkennung am Arbeitsplatz oder in Bildungseinrichtungen ist grundsätzlich untersagt. Der Artikel sieht Ausnahmen für medizinische und sicherheitsbezogene Zwecke vor.
- Das Verbot erfasst die Ableitung bestimmter sensibler Merkmale mittels biometrischer Kategorisierung, etwa politischer Einstellungen oder religiöser Überzeugungen. Auch hier enthält der Artikel Ausnahmen.
- Seit dem 2. Dezember 2026 gelten zusätzliche Verbote für bestimmte KI-Anwendungen, die intime Inhalte ohne Einwilligung oder Darstellungen sexuellen Kindesmissbrauchs erzeugen oder verändern. [Änderungsverordnung zum AI Act](https://eur-lex.europa.eu/eli/reg/2026/1744/oj)

### Systemische Risiken von KI-Modellen mit allgemeinem Verwendungszweck

Bei manchen universell einsetzbaren Modellen können Risiken weit über einzelne Antworten hinausreichen. Ein hoher Trainingsaufwand ist ein Kriterium für die Einstufung. Auch Fähigkeiten und Wirkung des Modells spielen eine Rolle. Anbieter entsprechend eingestufter Modelle müssen unter anderem Risiken bewerten und mindern. [AI Act, Artikel 51 und 55](https://eur-lex.europa.eu/eli/reg/2024/1689/2026-07-27/eng)

## 4. Sonstige praktische Herausforderungen

### Kosten und Effizienz

Training und Betrieb brauchen Rechenleistung, Energie und Infrastruktur. Aufwand und Antwortzeit hängen unter anderem vom Modell und von der Aufgabe ab. Wie der Grünerator mit diesen Kosten und dem Energieverbrauch umgeht, steht unter [Nachhaltigkeit](../basics/nachhaltigkeit.md).

### Schwierige Leistungsvorhersage bei Skalierung

Größere Modelle können in manchen Aufgaben besser abschneiden. Für die eigene Arbeit zählen Ergebnisse im konkreten Einsatz, etwa bei der Prüfung von Quellen, bei langen Dokumenten oder bei sprachlichen Besonderheiten.

### Mangelnde Interpretierbarkeit

Die Vorgänge in einem Modell sind nur teilweise nachvollziehbar. Eine ausgegebene Begründung hilft dir, einzelne Behauptungen zu prüfen. Ob sie fachlich trägt, entscheidest du anhand überprüfbarer Informationen.

## Fazit

Prüfe Namen, Zahlen, Zitate und Rechtsgrundlagen vor der Veröffentlichung, beschränke die übermittelten Daten auf das Nötige und mach kenntlich, wenn der Inhalt durch KI erzeugt oder verändert wurde. [Wie Sprachmodelle funktionieren](./wie-llms-funktionieren.md)
