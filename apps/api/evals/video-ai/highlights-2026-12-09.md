# KI-Schnitt Highlights: Messung an einem zusammengesetzten Langvideo, 09.12.2026

Runner: `apps/api/evals/video-ai/runHighlights.ts` (Aufruf im Kopfkommentar). Das Material liegt lokal und ist nicht im Repo; dieser Bericht enthält Zahlen, Zeitstempel und eigene Beschreibungen, keine längeren Zitate aus dem Sendematerial.

**Gemessen** heißt: im Lauf selbst erfasst (Uhr, Token aus den Antworten der Modell-API, Ergebnisse der Prüfregeln). **Geschätzt** heißt: hochgerechnet oder mit einer Annahme gerechnet. Beides ist im Text getrennt gekennzeichnet.

## Aufbau

- Quelle: eine Datei, 750,1 s (12,5 min), per ffmpeg `concat` aus fünf Ausschnitten zu je 150 s, ohne neuen Download. Reihenfolge und Nahtstellen: `lanz-a` 0–150 s, `lanz-b` 150–300 s, `ldk-rede` 300–450 s, `ldk-stream-a` 450–600 s, `ldk-stream-b` 600–750 s.
- Die Teile wurden vorher auf 640×360, 25 fps, H.264/AAC mono umkodiert (zwei Teile sind AV1, die ffmpeg-Standarddecoder hier nicht lesen; `libaom-av1` ging), dann ohne weitere Kodierung verbunden. Die Datei und alle Zwischendateien lagen unter `/private/tmp/claude-501/.../scratchpad/hl-work/` (28 MB) und sind gelöscht.
- Pipeline wie im Worker, aber ohne Datenbank: `transcodeProxy` → `speechAudio` → GreenPT `green-s-pro` (`listenWithGreenpt`) → `findUnitBreaks`/`clipUnits` → `findHighlights` (echtes Modell über die Fassade, Lane `video_ai`, Gemma 4 31B auf Melious `:speed`) → `checkHighlights`. Zum Vergleich `fallbackHighlights`. Umgebung aus `apps/api/.env` per Pfad geladen.
- Nicht gelaufen (der Worker macht sie in der Analyse, bevor er in den Highlights-Zweig geht): Szenenschnitte und Qualitätsdetektoren, Gesichtsanalyse, Kontaktbögen mit Bildbeschreibung. Sie sind in den Zeiten und Kosten unten **nicht** enthalten.
- Modellaufrufe und Token wurden am `fetch` gezählt (die Fassade bucht Nutzung in einen privaten Puffer). Alle Antworten kamen mit `usage`, alle HTTP 200.
- Profil für 12,5 min Quelle (`profileFor`): Clips 45–240 s, Ziel 60–180 s, 3 bis 10 Clips.

## Ergebnis

|                                           | KI                                   | Rückfall (ohne KI) |
| ----------------------------------------- | ------------------------------------ | ------------------ |
| Vorschläge nach Prüfung                   | **2** (Profil verlangt mindestens 3) | 5                  |
| Rohvorschläge des Modells vor der Prüfung | 7 (2 Fenster)                        | –                  |

Die Zahl der KI-Vorschläge schwankt zwischen Läufen: sechs Suchläufe mit demselben Transkript ergaben 2, 2, 2, 3, 2 und 2 Vorschläge nach Prüfung (6–7 Rohvorschläge je Lauf). Die Tabelle zeigt den letzten Lauf. Die Transkription wurde nur einmal gemessen, die weiteren Läufe lasen das gespeicherte Ergebnis.

### Vorschläge (KI)

| #   | Bereich   | Länge  | Score | Quellclip             | Titel (Modell)                                                          | Naht                            | Satzanfang | Satzende | endet auf Frage | Präsidiumsansage |
| --- | --------- | ------ | ----- | --------------------- | ----------------------------------------------------------------------- | ------------------------------- | ---------- | -------- | --------------- | ---------------- |
| 1   | 472–571 s | 98,9 s | 1,0   | `ldk-stream-a` (ganz) | Einführung des Kitasozialindex und der Chancenkitas in NRW              | nein, 22 s von der Naht bei 450 | ja         | ja       | nein            | keine angrenzend |
| 2   | 68–124 s  | 55,9 s | 0,9   | `lanz-a` (ganz)       | Kritik an der Distanz zwischen Berliner Politik und ländlicher Realität | nein                            | ja         | ja       | nein            | keine angrenzend |

`source` ist bei beiden `ki`. Grund (Modell): Nr. 1 „Vollständige Erläuterung eines politischen Projekts: Problemstellung, Lösung und Ziel“; Nr. 2 ein zusammenhängendes Argument über die Entfremdung der Parteiführung von normalen Bürgern.

### Vorschläge (Rückfall `ohne-ki`)

| #   | Bereich   | Länge  | Score (Sprechdichte, normiert) | Quellclip           | Naht                            | Satzende | Bemerkung                                                                      |
| --- | --------- | ------ | ------------------------------ | ------------------- | ------------------------------- | -------- | ------------------------------------------------------------------------------ |
| 1   | 247–298 s | 50,9 s | 1,00                           | `lanz-b`            | endet 2 s vor der Naht bei 300  | ja       | Titel ist die ersten acht Wörter                                               |
| 2   | 124–172 s | 48,3 s | 0,99                           | `lanz-a` + `lanz-b` | **liegt über der Naht bei 150** | ja       | zwei Sendungen in einem Clip                                                   |
| 3   | 0–61 s    | 60,8 s | 0,96                           | `lanz-a`            | –                               | ja       | Titel beginnt mit einem Einwortsatz, der als eigenes Stichwort gesprochen wird |
| 4   | 61–124 s  | 63,1 s | 0,93                           | `lanz-a`            | –                               | ja       | gleicher Inhalt wie KI-Vorschlag 2, weiter vorn beginnend                      |
| 5   | 184–247 s | 63,2 s | 0,90                           | `lanz-b`            | –                               | ja       | –                                                                              |

Alle Rückfall-Bereiche liegen in den ersten 300 s. Warum aus `ldk-rede`, `ldk-stream-a` und `ldk-stream-b` nichts kam, habe ich nicht geprüft.

## Zeiten und Modellaufrufe

Gemessen auf dem Entwicklungsrechner (M-Serie, andere Last durch parallele Agenten):

| Stufe                                              | Zeit                             |
| -------------------------------------------------- | -------------------------------- |
| Proxy (`transcodeProxy`, 750 s Material)           | 14,8 s                           |
| Sprachspur extrahieren                             | 1,1 s                            |
| Transkription GreenPT (1973 Wörter, 173 Einheiten) | 2,0 s                            |
| `findHighlights` (2 Fenster nacheinander)          | 6,0 / 7,3 / 7,9 s in drei Läufen |
| `checkHighlights`, `fallbackHighlights`            | unter 1 s                        |
| **Summe der gelaufenen Stufen**                    | **ca. 25 s**                     |

- **Modellaufrufe: 2** für die Suche, ein Aufruf je Fenster (Fenster 1 mit 12 000 Zeichen, Fenster 2 mit 4 467 Zeichen ab Einheit 117). Dauer je Aufruf 2,1–4,2 s. Kein Reparatur-Turn, keine Wiederholung, keine Ausfälle, kein Fehler. Der Rückfall wurde im Lauf nicht gebraucht (die Fassade lief fehlerfrei); er lief nur zum Vergleich.
- **Token der Suche (gemessen, alle Antworten melden `usage`):** 7 427 Eingabe, 482–579 Ausgabe je nach Lauf (0 gecacht). Modell laut Antwort `gemma-4-31b`.
- **Zum Vergleich Stufe A eines normalen KI-Schnitts auf denselben Einheiten (gemessen, ein Lauf, ohne Gesichts- und Bildanalyse, ohne Zeitplan aus dem Worker):** ein Aufruf, 8 382 Eingabe, 7 284 Ausgabe (Reasoning), 23,9 s.

## Modellkosten (Schätzung)

Der Melious-Preis für `gemma-4-31b` steht nirgends im Repo; die Euro-Zahlen beruhen auf einer **Annahme** und sind deshalb als Obergrenze gedacht: 1 € je Million Eingabe-Token, 4 € je Million Ausgabe-Token.

| Posten                                       | Token (gemessen)        | Euro bei der Annahme (geschätzt)                                            |
| -------------------------------------------- | ----------------------- | --------------------------------------------------------------------------- |
| Highlights-Suche, 12,5 min                   | 7 427 ein / ca. 560 aus | ca. 0,010 €                                                                 |
| Stufe A eines normalen KI-Schnitts, 12,5 min | 8 382 ein / 7 284 aus   | ca. 0,038 €                                                                 |
| Transkription GreenPT, 12,5 min              | –                       | ca. 0,058 € (0,28 €/h laut Kommentar in `greenptListen.ts`, nicht gemessen) |

Hochrechnung auf 3 Stunden (**geschätzt**, linear in der Zeichenzahl): rund 14 Mal so viele Fenster, also etwa 23 Aufrufe, rund 100 000 Eingabe- und 8 000 Ausgabe-Token, im Worker nacheinander also grob 1,5 bis 2 min Wartezeit. Bei der Obergrenze-Annahme etwa 0,13 € für die Suche gegen etwa 0,84 € Transkription.

## Qualität je Vorschlag

**KI 1 (Kitasozialindex, 472–571 s).** Beginnt am Satzanfang mit der Nachricht („NRW hat …“), führt über die Erzieherinnen-Gespräche zur Idee der Chancenkitas und endet auf dem Nutzen (Kinder fördern, Eltern stärken, Fachkräfte entlasten). Als Argument vollständig und verständlich ohne Vorkontext, endet nicht auf einer Frage, keine Begrüßung, kein Ablauf. Einschränkung: die Rednerin schließt den Gedanken erst rund 20 s später (Auswahl nach Kitasozialindex, „Schritt zu mehr Chancengerechtigkeit“) ab. Das Modell hatte in einem anderen Lauf eine längere Variante bis 585 s vorgeschlagen; die Dublettenprüfung hat sie verworfen. Brauchbar, aber mit knappem Ende.

**KI 2 (Entfremdung Berlin und Fläche, 68–124 s).** Beginnt mit dem Verweis auf eine Zeitungsaussage und der Rückfrage an die Parteiführung, es folgt die Antwort der Sprecherin. Frage samt Antwort, kein Gruß, endet am Satzende, nicht auf einer Frage. Einschränkung: die Antwort geht ab 124 s weiter (Mitglieder mit Sorgen um den Arbeitsplatz, „soziale und linke Politik“), der Clip bricht nach der ersten Pointe ab. Als Kurzclip tragfähig, die stärkere Fassung wäre länger gewesen.

**Nicht vorgeschlagen (richtig):** `ldk-rede` 300–450 s ist ein Dank-Auftritt am Ende eines Parteitags (Dank an Kandidierende, Programmkommission, Präsidium), `ldk-stream-b` 600–750 s eine Abstimmungs- und Technikeinweisung samt Testabstimmung. Das Modell hat daraus nichts gemacht, wie es die Regel „kein Dank, kein Abstimmungsablauf“ verlangt.

**Rückfall.** Alle fünf enden an Satzenden und keiner auf einer Frage, aber die Auswahl nach Sprechdichte kennt keinen Inhalt: Nr. 2 verbindet zwei Sendungen (Naht), Nr. 3 und 4 zerschneiden denselben Gedankengang in zwei Hälften, die Titel sind abgeschnittene Satzanfänge. Das ist, wie vorgesehen, ein Notbehelf; die Markierung „ohne KI gewählt“ trägt das.

**Grenzfälle im Lauf.** Keine Präsidiumsansage („Das Wort hat …“) kam in diesen 750 s vor, die entsprechende Regel wurde also nicht berührt. Die Naht-Prüfung betrifft nur den Rückfall (Nr. 2); beide KI-Vorschläge liegen innerhalb eines Quellclips und mindestens 22 s von jeder Naht.

## Befunde

1. **Das Modell schlägt kürzer vor, als das Profil zulässt.** Von 7 Rohvorschlägen waren 4 zwischen 12 und 42 s lang und fielen an `fitDuration` (Mindestlänge 45 s). Der Prompt nennt keine Dauer. Folge: nur 2 Vorschläge, das Profil verlangt mindestens 3, und das Auffüllen mit „schwachen“ Vorschlägen hilft nicht, weil sie schon an der Dauer scheitern. Im Worker bliebe es bei 2 KI-Vorschlägen; der Rückfall greift nur bei 0. Zwei Wege, ungetestet: dem Prompt das Dauerprofil mitgeben, oder zu kurze Kandidaten in `fitDuration` auf das Mindestmaß aus den Nachbareinheiten erweitern statt zu verwerfen.
2. **Die Ergebnisse streuen leicht zwischen Läufen** (2 bis 3 Vorschläge, 6 bis 7 Rohvorschläge bei Temperatur 0,2); die beiden hier bewerteten Bereiche kamen in allen Läufen wieder.
3. **Die Analyse vor dem Highlights-Zweig läuft voll.** `processClaimed` ruft `completeAnalysis` (Transkription, Gesichtsanalyse, Kontaktbögen) für beide Modi. Bei einem langen Clip sind das höchstens fünf Bildbeschreibungs-Aufrufe (`MAX_SAMPLES_PER_CLIP = 45`, neun Zellen je Bogen); die Gesichtsanalyse lief am Testsatz mit Echtzeitfaktor 0,04. Diese Posten sind bei beiden Modi gleich.

## Prüfung des vorläufigen Satzes `VIDEO_AI_HIGHLIGHT_SECONDS_PER_TREE = 900`

Der Satz bucht 1 Baum je 15 min Material, der normale KI-Schnitt (`VIDEO_AI_SECONDS_PER_TREE = 120`) 1 Baum je 2 min: Faktor 7,5. Was die Messung dazu hergibt:

- **Die Suche selbst ist billiger als Stufe A, aber nicht um 7,5.** Gemessen: 7,4 k Eingabe + 0,56 k Ausgabe gegen 8,4 k Eingabe + 7,3 k Ausgabe, bei vierfach teurerer Ausgabe etwa 3,8-mal weniger (0,010 € gegen 0,038 €, Annahme-Preise). Bei längerem Material wächst die Suche linear mit der Eingabe, Stufe A über die 15-min-Grenze hinaus nicht mehr in einem Aufruf (Spike 10.11.2026), der Vergleich gilt also für Quellen um 15 min.
- **Der Hauptposten ist bei beiden gleich und größer als alle Modellaufrufe zusammen:** die Transkription (ca. 0,058 € je 12,5 min, geschätzt) und die Gesichts- und Bildanalyse. Der Rabatt von 7,5 gilt für die Suche, aber die Analyse kostet bei 3 Stunden Material etwa so viel wie bei einem normalen KI-Schnitt desselben Rohmaterials.
- **Absolut sind die Beträge klein:** 3 Stunden Material kosten nach dieser Schätzung unter 1 € an Anbietern (Transkription ca. 0,84 €, Suche höchstens ca. 0,13 €) und buchen 12 Bäume. Ein normaler KI-Schnitt über dieselben 3 Stunden würde 90 Bäume buchen und wäre ohnehin nicht möglich.
- **Was nicht gemessen ist:** Render und Speicher der gewählten Clips (sie buchen separat wie ein normaler KI-Schnitt), die Gesichts- und Bildanalyse im Worker, Melious-Preise, ein Lauf mit echten 3 Stunden.

Einschätzung: Der Satz 900 lässt sich **nicht** aus den Modellkosten herleiten, er ist eine Produktentscheidung. Aus der Messung folgt nur, dass er nicht zu niedrig ist (die Suche ist ein kleiner Posten) und dass der Abstand von 7,5 zum normalen Satz größer ist als der gemessene Kostenabstand der Modellstufe. Vorschlag: bei 900 lassen und im Bericht weiter als vorläufig führen, bis ein Lauf mit mehreren Stunden Material und die Anbieterrechnung vorliegen.

## Nach der Korrektur (Dauerprofil im Prompt, Auffüllen unter `minCount`), 09.12.2026

Gleiche Eingabe wie oben (750 s, fünf Ausschnitte zu je 150 s; neu zusammengesetzt aus denselben Quellen, gleiche Nahtstellen bei 150/300/450/600 s, danach gelöscht). Der Prompt nennt jetzt je Fenster „Clip-Länge: mindestens 45 Sekunden, Ziel 60 bis 180 Sekunden, höchstens 240 Sekunden“. Der Runner ruft `findHighlights` und `checkHighlights` wie zuvor; das Auffüllen aus `decideHighlights` läuft im Runner nicht mit und ist unten am Rückfall-Ergebnis desselben Laufs nachgerechnet (dieselbe Regel: nicht mehr als 50 % der kürzeren Spanne mit einem KI-Clip gemeinsam).

|                                 | vorher                           | nachher                                                                              |
| ------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------ |
| Rohvorschläge des Modells       | 7 (6–7 in sechs Läufen)          | 3 (3 in allen drei Läufen)                                                           |
| Länge der Rohvorschläge         | 12–42 s bei 4 von 7, Rest länger | 89, 126 und 130 s, alle im Profil (45–240 s)                                         |
| an `fitDuration` verworfen      | 4 von 7                          | 0 von 3                                                                              |
| KI-Vorschläge nach Prüfung      | 2 (Profil verlangt 3)            | 2 (alle drei Läufe)                                                                  |
| nach Auffüllen aus dem Rückfall | 2 (kein Auffüllen)               | 3 (2 KI + 1 `ohne-ki`)                                                               |
| Modellaufrufe / Token           | 2 / 7 427 ein, ca. 560 aus       | 3 / 13 157 ein, 642 aus (ein Aufruf mehr als Fenster, vermutlich die Reparaturrunde) |
| Zeit `findHighlights`           | 6–8 s                            | 9,2 s (Wiederholungen 8,0 und 8,9 s)                                                 |

Die beiden KI-Vorschläge: 472–598 s (125,9 s, Score 1,0; Kitasozialindex, jetzt bis zum Schluss des Gedankens) und 20–150 s (130,4 s, Score 0,9; Entfremdung der Parteiführung, jetzt mit der ganzen Antwort statt dem Abbruch nach der ersten Pointe). Beide liegen in einem Quellclip, enden am Satzende, keiner auf einer Frage; der zweite endet an der Naht bei 150 s (`nearSeam`), er reicht nicht darüber. Das Modell schlug den Kitasozialindex-Bereich zweimal vor (490–579 s und 472–598 s); die Dublettenprüfung behält den mit dem höheren Score.

Auffüllung: der erste Rückfallkandidat ohne nennenswerte Überschneidung mit den KI-Clips ist 247–312 s (64,5 s, Score 1,0). Er liegt über der Naht bei 300 s (zwei Sendungen), das ist ein Artefakt des zusammengesetzten Testvideos und kein Fehler der Regel; die „ohne KI gewählt“-Markierung bleibt an der Karte. Ohne die Naht wäre er ein gewöhnlicher Rückfall-Abschnitt.

Einordnung: Der Prompt-Hebel wirkt wie vermutet auf die Länge (Rohvorschläge jetzt 89–130 s statt 12–42 s, keiner fällt an der Dauer), aber das Modell schlägt jetzt insgesamt weniger vor (3 statt 7); die Zahl bleibt unter `minCount`, und das Auffüllen schließt die Lücke. Was nicht gemessen ist: eine 3-Stunden-Quelle (Mindestlänge dort 90 s), mehrere Fenster mit Auffüllen, die Zahl der Vorschläge bei anderem Material.
