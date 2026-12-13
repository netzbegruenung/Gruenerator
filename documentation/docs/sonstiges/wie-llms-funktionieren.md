---
sidebar_custom_props:
  group: KI verstehen
sidebar_label: Sprachmodelle
laender: [de, at]
sidebar_position: 4
description: 'Wie Sprachmodelle trainiert werden, Text in Tokens zerlegen und Antworten erzeugen. Mit Beispielen für Chat, Quellen und Werkzeuge.'
---

# Wie LLMs funktionieren

Ein großes Sprachmodell (LLM, englisch _large language model_) verarbeitet Sprache und kann zum Beispiel Texte entwerfen, zusammenfassen oder übersetzen. ChatGPT und der Grünerator sind Anwendungen, die Sprachmodelle für solche Aufgaben einsetzen.

## Die Bausteine: Neuronale Netzwerke

Ein Sprachmodell enthält viele verknüpfte Rechenschritte. **Gewichte** sind Zahlen, die bestimmen, wie stark sich Eingaben auf das Ergebnis auswirken. Beim Training werden diese Zahlen angepasst. Viele Sprachmodelle arbeiten mit **Transformern**. Deren Aufmerksamkeitsmechanismus nutzt Beziehungen zwischen den Bausteinen einer Eingabe, um deren Kontext zu erfassen. [Attention Is All You Need](https://arxiv.org/abs/1706.03762)

## Der Lernprozess (Training)

- **Vortraining.** Das Modell lernt aus vielen Beispielen. Bei GPT-Modellen gehört dazu die Aufgabe, in einer Folge das nächste Token vorherzusagen. Zusammensetzung und Umfang der Trainingsdaten hängen vom Modell ab. OpenAI hat für GPT-4 keine genaue Zusammensetzung der Trainingsdaten veröffentlicht. [Technischer Bericht zu GPT-4](https://arxiv.org/abs/2303.08774)
- **Nachtraining.** Anbieter passen das Modell für bestimmte Aufgaben an, etwa für Dialoge. Dazu können Beispielantworten, menschliche Rückmeldungen oder automatisch bewertete Lösungen dienen.
- **Nutzung im Chat.** Eine Nachricht liefert Kontext für die aktuelle Aufgabe. Der Chat kann frühere Nachrichten oder gespeicherte Anweisungen mitgeben. Das Modell muss dafür nicht neu trainiert werden.

## Wie ein LLM eine Antwort generiert

Stell dir vor, du fragst im Grünerator: „Wie können wir die Luftqualität in unserer Gemeinde verbessern?“

### 1. Eingabeverarbeitung (Input Embedding & Tokenisierung)

Ein **Tokenizer** zerlegt die Frage in Tokens. Das können ganze Wörter, Wortteile, Zeichen oder Satzzeichen sein. Jedes Token bekommt eine Kennzahl. Daraus bildet das Modell Zahlenvektoren, mit denen es weiterrechnet. [Wie Text in Tokens zerlegt wird](https://help.openai.com/en/articles/4936856-understanding-and-counting-tokens)

<span id="2-kontext-erfassen-encoder"></span>
<span id="4-fokus-setzen-aufmerksamkeitsmechanismus"></span>

### 2. Den Kontext mit Aufmerksamkeit verarbeiten

Der Aufmerksamkeitsmechanismus setzt die Tokens deiner Frage mit dem verfügbaren Gesprächskontext in Beziehung. Wenn du „für eine Stadt mit viel Durchzugsverkehr“ ergänzt, kann das die Antwort in Richtung Verkehrsberuhigung lenken. Transformer können unterschiedlich aufgebaut sein. Für viele textgenerierende Systeme reicht ein Decoder, der die Eingabe und den bisher erzeugten Text verarbeitet. [Transformer-Architektur](https://arxiv.org/abs/1706.03762) · [Beispiel eines autoregressiven Sprachmodells](https://arxiv.org/abs/2005.14165)

<span id="3-antwort-ideen-entwickeln-decoder"></span>
<span id="5-wahrscheinlichkeiten-abwägen-output-projection"></span>

### 3. Das nächste Token wählen

Das Modell schätzt, welche Tokens als Nächstes passen. Das gewählte Token kommt zum bisherigen Text hinzu. Dieser Vorgang wiederholt sich bis zum Ende der Antwort. Je nach Modell und Einstellungen kann bei gleicher Frage ein anderer Text entstehen. Ob die Vorschläge für eure Gemeinde passen, prüfst du anhand der verfügbaren Quellen. [Technischer Bericht zu GPT-4](https://arxiv.org/abs/2303.08774)

<span id="neuere-modelle-wie-gpt-4-können-noch-mehr"></span>

## Was Chat-Anwendungen zusätzlich können

- **Quellen heranziehen.** Der Grünerator kann Inhalte aus Websuche, hochgeladenen Dateien oder Notebooks in den aktuellen Auftrag aufnehmen. Für einen Antrag zur Luftqualität kannst du beispielsweise den Messbericht anhängen und die Antwort mit dem Bericht vergleichen. [Dateien im Chat anhängen](../guides/chat/texte-im-chat-schreiben.mdx#dateien-anhaengen)
- **Werkzeuge einsetzen.** Ein Chat kann ein passendes Werkzeug ansprechen, zum Beispiel um ein Bild zu erstellen. [KI-Bilder im Grünerator erstellen](../guides/bilder-videos/ki-bilder-erstellen.mdx)
- **Bilder verarbeiten.** Ein multimodales Modell kann neben Text auch andere Eingabeformen verarbeiten. Welche Eingaben und Ausgaben verfügbar sind, hängt vom Modell und von der Anwendung ab. [Beispiel für multimodale Eingaben in GPT-4](https://arxiv.org/abs/2303.08774)

## Quelle

Zum Weiterlesen findest du hier die [Einführung von Briganti (2024)](https://link.springer.com/article/10.1007/s00405-023-08337-7) und die [Risiken von Sprachmodellen in der Praxis](./risiken-und-gefahren-von-llms.md).
