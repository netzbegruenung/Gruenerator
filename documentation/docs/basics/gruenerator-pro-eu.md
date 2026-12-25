---
sidebar_custom_props:
  group: Erste Schritte
sidebar_label: Pro-EU
laender: [de, at]
sidebar_position: 3
description: 'Warum politische Kommunikation nicht über US-Server laufen sollte und welche europäische Infrastruktur den Grünerator trägt.'
---

# Grünerator Pro-EU

## Politische Kommunikation gehört in europäische Hände

Wenn Parteien, Abgeordnete und Ehrenamtliche KI-Werkzeuge nutzen, fließen politische Inhalte durch fremde Infrastruktur – Kampagnentexte, Pressemitteilungen, interne Strategien. Bei den meisten KI-Tools landen diese Daten auf US-Servern, verarbeitet von Unternehmen, die weder europäischem Recht noch demokratischer Kontrolle unterliegen.

Der Grünerator setzt für Text, Bild, Sprache und Suche auf europäische Anbieter. Die Liste unten nennt die jeweiligen Verarbeitungswege, einschließlich des globalen Ausweichwegs bei der Bilderzeugung.

## Unsere europäischen Partner

{/* Modell-Stand aus dem Code: apps/api/routes/chat/agents/providers.ts,
apps/api/services/ai/providers.ts, apps/api/services/ai/gemmaHosts.ts, apps/api/services/flux/,
apps/api/services/transcription/providerPolicy.ts,
apps/api/services/voice/ttsService.ts,
apps/api/services/ai/lanes.ts,
apps/api/services/ai/intermediateLanes.ts, apps/api/services/search/ */}

- **Mistral AI** (Frankreich) — Mistral 5 Flash (`mistral-5-flash`) für die Stufe Ultra, für Rechenschritte und seit dem 22.12.2026 für Sharepic-Entwürfe (unter Einstellungen → KI-Modelle auf Gemma 4 umstellbar), Mistral 5 Nano (`mistral-5-nano`) für die Stufe Speed, für das Einordnen von Anfragen, kurze Zwischenschritte und KI-Änderungen an Tabellen, Präsentationen und Boards sowie als Ausweichweg, wenn Gemma 4 ausfällt (beide seit Dezember 2026, Mistral Large 4 wird seitdem nicht mehr genutzt; antwortet Mistral nicht, schreibt Gemma 4 über Melious), Suche und Notebooks mit `mistral-embed`, Transkription mit Voxtral (Standard, außer im Öko-Modus und bei Untertiteln; dort als Ausweichweg)
- **KugelAudio** (Berlin, Deutschland) — Sprachausgabe mit `kugel-3.5` (seit November 2026, davor `kugel-3`): das Vorlesen von Antworten und die Stimme im Sprachdialog, ausschließlich über den EU-Endpunkt `api.eu.kugelaudio.com`. Seit September 2026 anstelle von Mistral Speech. Keine dauerhafte Speicherung der Inhalte, kein Training; jede erzeugte Audiodatei trägt ein Wasserzeichen nach Art. 50 KI-VO. Auf Wunsch entfernt KugelAudio mit `clarity-1` außerdem Hintergrundgeräusche aus der Tonspur eines Videos („Ton verbessern“ in Simple Reel und im Video Editor), ebenfalls über den EU-Endpunkt.
- **Black Forest Labs** (Freiburg, Deutschland) — Bilderzeugung und -bearbeitung mit FLUX 3 (`flux-3-image`, seit Oktober 2026 anstelle von FLUX 2 Pro/Max) und FLUX 2 Klein, über den EU-Endpunkt `api.eu.bfl.ai` — nur wenn dieser gar nicht erreichbar ist, über den globalen Endpunkt `api.bfl.ai`, der auch in den USA rechnet; die Websuche des Modells (`grounding`) ist abgeschaltet
- **Cortecs** (Vermittler, EU) — vermittelt Gemma 4 (`gemma-4-31b-it`) an **Infercom SCS** (Luxemburg, Verarbeitung in Deutschland). Von August bis Oktober 2026 der Hauptweg für Gemma 4, seit dem 28.10.2026 der Ausweichweg, wenn Melious nicht antwortet; außerdem wertet Gemma 4 hier hochgeladene Flyer für Websites aus. Seit Dezember 2026 vermittelt Cortecs auch Inkling 2 Small (`inkling-2-small`) an **Nebius** (Niederlande; den Serverstandort nennt Nebius nicht), wenn du es in den Einstellungen für die Stufe Ultra auswählst. Cortecs bekommt bei jeder Anfrage die Weisung, nur in der EU ansässige Anbieter mit Zero Data Retention einzusetzen; welcher Anbieter tatsächlich gerechnet hat, steht in jeder Antwort und wird protokolliert
- **GreenPT** (Utrecht, Niederlande; Verarbeitung in Paris, Frankreich) — das Sortieren von Suchergebnissen (Reranking) sowie die Transkription im Öko-Modus (im Werkzeug „Transkription“ voreingestellt, solange keine Sprecher*innen erkannt werden sollen) und für Untertitel, weil nur GreenPT die Zeit jedes Worts liefert, 100 % erneuerbare Energie
- **Melious** (Saarbrücken, Deutschland; Gemma 4 läuft teils auf Melious-Knoten in Frankreich (bis November 2026 in Finnland), teils bei Infercom in Deutschland, für die Modellstufe Supergrün bei Berget in Schweden) — seit dem 28.10.2026 der Hauptweg für Gemma 4 (`gemma-4-31b:balanced`), das Modell, das die meisten Chat-Antworten und fertigen Texte schreibt, lange Dokumente zusammenfasst, Notebook-Antworten gibt, Dateien (PDFs, Präsentationen, Tabellen, Dokumente) erzeugt und Bilder liest, seit dem 07.11.2026 auch in der Modellstufe Supergrün; außerdem Bilderzeugung mit FLUX 2 Klein, unter anderem für „KI-Bild erstellen“ im Sharepic-Editor, sowie Gemma 4 für die experimentellen Boxen im Bild-Editor (Bildelemente erkennen, Layout planen); seit dem 19.11.2026 außerdem die Werkzeug-Planung im Chat mit Gemma 4 (Ausweichweg: Mistral 5 Nano bei Mistral)
- **DeepL** (Köln) — maschinelle Übersetzung von Texten und Dokumenten im Übersetzer und im Chat-Werkzeug `text_uebersetzen`; Dokumente werden nach dem Abruf bei DeepL gelöscht
- **verdigado eG** (Deutschland / Finnland) — Infrastruktur und Datenbank. Die selbst gehostete Modell-Instanz bediente bis zum 29.08.2026 auch Sprachmodell-Anfragen; sie tut es nicht mehr (siehe [Nachhaltigkeit](./nachhaltigkeit.md))
- **Staan** (European Perspective SAS, Paris; Hosting bei OVH in Frankreich) — Websuche im Chat und in der Recherche auf Basis des europäischen Suchindex, den Qwant und Ecosia gemeinsam entwickelt haben. Suchanfragen werden dort 25 Monate gespeichert; fällt Staan aus, sucht GreenPT
- **Hetzner** (Deutschland) — Hosting, an deutschen Standorten mit 100 % Strom aus erneuerbaren Energien (EMAS-registriert)

:::info[Digitale Souveränität ist kein Luxus]
Wer europäische Werte vertritt, sollte europäische Werkzeuge nutzen. Der Grünerator zeigt, dass das ohne Qualitätsverlust möglich ist.
:::

Wie nachhaltig diese Partner arbeiten, zeigt [Wie nachhaltig ist der Grünerator?](./nachhaltigkeit.md). Details zu allen Anbietern findest du in unserer [Datenschutzerklärung](https://gruenerator.de/datenschutz).
