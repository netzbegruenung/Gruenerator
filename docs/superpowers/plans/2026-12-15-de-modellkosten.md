# Modellkosten in Deutschland deutlich senken

Stand 15.12.2026 · Umsetzungsplan

**Ziel** ist, automatische Aufrufe von Mistral Large 4 für deutsche Accounts außerhalb der BGSt vollständig zu vermeiden. Gemma 4 ist der Standard. Nur wer für eine Anfrage ausdrücklich „Ultra“ auswählt, kann damit Large 4 nutzen. Die Umstellung startet ohne vorgelagerte Verbrauchsauswertung.

## Geltungsbereich und Reihenfolge

| Kontext | Verhalten |
| --- | --- |
| BGSt-Instanz, einschließlich deutscher Accounts und Hintergrundaufgaben | Alle bisherigen Modelle, Automatiken, Ausweichwege und Bildkonditionen bleiben erhalten |
| Österreich außerhalb der BGSt | Unverändert |
| Deutschland außerhalb der BGSt | Gemma 4 als Standard, Large 4 ausschließlich über die ausdrückliche Auswahl „Ultra“ |
| Land unbekannt | Als eigene Kategorie führen. Vorschlag für den Start ist, die bisherige Auswahl beizubehalten und die Fälle getrennt zu zählen. |

- [ ] Die **BGSt vor jeder Länderprüfung ausnehmen**. In `packages/shared/src/instances/index.ts` ein eigenes Merkmal für die Ausnahme hinterlegen, ausschließlich bei `bgst` aktivieren und serverseitig über `CURRENT_INSTANCE` aus `apps/api/config/instance.ts` auswerten. Die BGSt hat fest `de-DE`. Das unbegrenzte Bäume-Budget eignet sich nicht als Kennzeichen, da es auch lokal gilt.
- [ ] Für die Länderzuordnung die verknüpften Anmeldeanbieter gemäß `apps/api/config/localeSync.ts` verwenden. Grünes Netz steht für DE, Grüne Österreich für AT. Bei beiden Verknüpfungen hat AT Vorrang. Fehlt ein Anbietersignal, das gespeicherte Profilland als Ersatz nutzen. Ein Wechsel der Oberflächeneinstellung darf ein bekanntes DE-Konto nicht freischalten.
- [ ] Instanz und Konto auch für geplante Aufgaben und Warteschlangen serverseitig bestimmen. Bei gemeinsam genutzten Workern die Ursprungsinstanz mitgeben. Keine Ausnahme aus einem vom Client gelieferten Land, Host oder Rollenfeld ableiten.

## 1. Sofortmaßnahme für Chat und Notebook

- [ ] Vor Änderungen am Chat `docs/chat-architecture-evaluation.md` lesen. Die Entscheidung in einer gemeinsamen, testbaren Funktion treffen. Eingaben sind Instanz, Kontozuordnung, ursprüngliche Modellwahl und Zweck des Aufrufs. Die Freigabe für Large 4 gilt nur für die gewählte Antwort einschließlich ihrer notwendigen Werkzeugschritte.
- [ ] Im deutschen Standardfall `auto`, fehlende Auswahl, Agentenvorgaben, Rezepte, Berechnungen, lange Eingaben und komplexe Aufgaben auf Gemma 4 31B führen. In `apps/api/routes/chat/agents/autoPolicy.ts` und `services/responseStreamingService.ts` die Auswahl vor Kontextkürzung und Modellaufruf anwenden. Vorhandene explizite Optionen wie Klein und berechtigtes Panda bleiben verfügbar.
- [ ] Nur die ausdrücklich gewählte ID `gruenerator-ultra` darf Large 4 freigeben. Die ursprüngliche Auswahl vor automatischen Ersetzungen erfassen. Weder Notebook-Suchtiefe „Ultra“ noch ein abgelehnter Panda-Zugriff, eine Modell-ID aus einem alten Verlauf oder ein interner Modellwechsel erteilen diese Freigabe. Alte Aliase wie `mistral-medium-3.5` zeigen in `agents/providers.ts` bereits auf Large 4 und müssen für DE auf Gemma aufgelöst werden.
- [ ] In Web, Desktop und Mobile über `packages/chat` die aktive Auswahl sichtbar machen. Vorschlag zur Kostensenkung ist, Ultra nur für eine Nachricht zu aktivieren und danach auf Automatisch zurückzustellen. Gespeicherte Ultra-Voreinstellungen bei der Umstellung für DE zurücksetzen. Bestehende Clients mit automatisch mitgesendetem Ultra über ein additives Auswahlmerkmal im Vertrag abfangen. AT und BGSt behalten ihre bisherige Bedienung.
- [ ] Alle automatischen Ausweichwege für DE filtern, insbesondere `UNIFIED_GEMMA_CHAIN`, `LOOP_SYNTH_FALLBACK`, Streaming, Wiederholungen und die Anbieterwahl bei Störungen. Bei Ausfall zunächst die verfügbaren Gemma-Varianten versuchen. Sind alle ausgefallen, einen verständlichen Fehler mit Wiederholungsoption anzeigen. Keine kostenpflichtige Hochstufung.

## 2. Interne Aufrufe im selben Rollout absichern

- [ ] In `apps/api/services/ai/lanes.ts`, `intermediateLanes.ts` und der Ausführung die DE-Regel auf Standardaufrufe, fest vorgegebene Modelle und Ausweichmodelle anwenden. Globale Modelltabellen unverändert lassen, damit parallele AT-Anfragen ihre bisherige Konfiguration behalten.
- [ ] Sharepic-Texte, Dokumente, Boards, Tabellen, Präsentationen, PDF-Formulare, Deep Research, Erweiterungen und geplante Aufgaben prüfen. Direkte Modellaufrufe insbesondere in `services/research/deepAgent/models.ts`, `services/sharepicCreator/draftAgent.ts` und `routes/docs/aiController.ts` einbeziehen. Auch in einem Ultra-Chat erhalten unabhängige Nebenaufgaben keine Ultra-Freigabe.
- [ ] Unmittelbar vor dem Versand das tatsächliche Zielmodell prüfen. Für DE ohne Ultra-Freigabe darf kein Aufruf an Large 4 gehen. Gemma mit passendem Kontextfenster, Werkzeugformat und strukturierten Ausgaben konfigurieren. Bei ungeeigneter Konfiguration kontrolliert abbrechen und den Fehler erfassen.

## 3. Bildkosten separat reduzieren

Dieser Teil ist ein Vorschlag. Die Textumstellung kann unabhängig davon starten. BGSt und Österreich bleiben auch hier ausgenommen.

- [ ] Für DE FLUX.2 Klein über Melious als Standard für kompatible Bildaufgaben vorsehen. Das Modell hat die bestehende ID `regolo-image`. Die ähnlich benannte ID `flux-klein` ruft weiterhin Black Forest Labs auf.
- [ ] Teure BFL-Bilder nur nach bewusster Wahl anbieten. Bestehende Profilvorgaben, Chat-Bilder, Bildbearbeitung, Sharepics und direkte API-Aufrufe berücksichtigen. Bei BFL-exklusiven Funktionen wie Outpainting vorab auf den Verbrauch hinweisen und bestätigen lassen.
- [ ] Neue Bäume-Preise und Mengenlimits getrennt festlegen. Dieser Plan führt keine neue Gebühr für Ultra ein.

## Abnahme und Einführung

- [ ] Mit simulierten Anbietern die tatsächlich aufgerufenen Modell-IDs prüfen. Für DE müssen Automatik, präzise Agenten, Berechnungen, alte Aliase, gesperrtes Panda, Notebook-Tiefe Ultra, Hintergrundjobs und erzwungene Gemma-Ausfälle jeweils **null Large-4-Aufrufe** ergeben.
- [ ] Positivtest für DE mit bewusster Ultra-Wahl und anschließender Standardnachricht. Die erste darf Large 4 verwenden, die zweite muss Gemma verwenden. Werkzeugaufrufe, lange Dokumente und strukturierte Antworten mit konkreten Beispielen testen.
- [ ] Regressionstests für BGSt mit festem `de-DE` einschließlich Hintergrundjob, AT, doppelt verknüpfte Konten und unbekanntes Land. Für BGSt und AT die bisherige Modellwahl und Ausweichkette vergleichen. Gemischte parallele Anfragen dürfen sich nicht beeinflussen.
- [ ] Nach gezielten Tests und Paketprüfungen direkt ausrollen. Ab dem ersten Aufruf nach Instanz, Land, Funktion, Auswahlgrund und tatsächlichem Modell zählen. Keine Prompttexte speichern. Bei jedem automatischen Large-4-Aufruf für DE außerhalb der BGSt alarmieren.
- [ ] Nach dem Start Large-4-Tokenkosten und gesamte Textkosten pro 1.000 DE-Anfragen mit dem vorherigen Zeitraum vergleichen. Explizites Ultra, Fehlerquote und Antwortzeiten getrennt ausweisen. Die Einsparung in Euro hängt vom Nutzungsverhalten ab. Bei Problemen einzelne Funktionen korrigieren, ohne den automatischen Large-4-Ausweichweg wieder einzuschalten.
