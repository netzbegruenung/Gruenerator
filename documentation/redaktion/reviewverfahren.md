# Reviewverfahren für die Grünerator-Dokumentation

Ein Doku-Review prüft, ob die Zielgruppe mit dem Artikel zum beschriebenen Ergebnis kommt und ob die Aussagen zu Produktverhalten, Rechten und Daten stimmen. Grundlage ist der [Schreibguide](./schreibguide.md). Das Verfahren nutzt die bestehende Arbeit im Pull Request. Die Person, die den Artikel bearbeitet, liefert die Belege. Eine zweite Person prüft die für den Diff relevanten Stellen und hält das Ergebnis im PR fest.

## Prüfumfang festlegen

| Änderung                                                               | Was im Review geprüft wird                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tippfehler, Stil oder Umbruch                                          | Geänderte Stellen mit ihrem Kontext lesen. Bei geänderten Überschriften oder Links auch Ziele und Anker prüfen.                                                                                                                                                               |
| Neuer oder wesentlich überarbeiteter Ablauf                            | Die Anleitung aus der beschriebenen Rolle und auf der genannten Plattform vom Start bis zum erwarteten Ergebnis nachvollziehen. Einen beschriebenen häufigen Fehler prüfen, wenn er vom Diff betroffen ist.                                                                   |
| Verfügbarkeit, Rechte, Freigaben, Veröffentlichung oder Datenverhalten | Den Normalfall und die relevante Grenze prüfen. Bei einer Freigabe etwa aus Sicht der freigebenden Person und aus Sicht eines Kontos, für das die Freigabe gilt. Bei öffentlichen Links zusätzlich den Zugriff ohne Anmeldung prüfen, sofern diese Reichweite behauptet wird. |
| Verschobene Seite oder geänderter Abschnitt                            | Die neue Seite im Preview aufrufen und bisherige URLs sowie wichtige Abschnittslinks ausprobieren. Betroffene Querverweise und den Doku-Index kontrollieren.                                                                                                                  |

Eine Änderung kann in mehrere Zeilen fallen. Wähle die Prüfungen nach dem tatsächlichen Inhalt des Diffs. Wenn eine Variante ausdrücklich dokumentiert wird, etwa Österreich oder die Android-App, muss der Beleg diese Variante abdecken. Eine unveränderte Passage kann als Kontext nötig sein, um zu beurteilen, ob die neue Aussage stimmt.

## 1. Den Pull Request vorbereiten

Die Person, die die Doku ändert, beschreibt im PR kurz die Zielgruppe und Aufgabe, die betroffenen Seiten und den geprüften Stand. Für einen Bedienablauf gehört dazu, auf welcher Plattform, in welcher Rolle und bei Bedarf mit welcher Ländereinstellung er geprüft wurde. Verlinke für geänderte Produktbehauptungen eine reproduzierbare Beobachtung oder die maßgebliche Stelle im Produktcode. Ein Code-Link sollte auf den geprüften Stand und möglichst auf die betreffenden Zeilen zeigen.

Ändert sich der Text zusammen mit einer Produktfunktion, orientiere die Prüfung am Stand des PRs oder am dazugehörigen Preview. Nenne Versions- oder Umgebungsunterschiede, wenn sie das Ergebnis beeinflussen. Dokumentiere offen, welche Variante du geprüft hast und welche noch offen ist. Verwende für Tests und Screenshots fiktive Inhalte.

Diese Vorlage lässt sich bei umfangreicheren Änderungen in die PR-Beschreibung einsetzen. Die Sprache auf GitHub ist Englisch. Für kleine Diffs genügt ein kurzer Absatz.

```markdown
## Audience and task

- Audience, task, and expected result
- Affected pages

## Product verification

- Environment or revision, platform, role, and country if relevant
- Observed behavior or source links for changed claims
- Relevant edge cases and any remaining verification gaps

## Documentation checks

- Preview or build result, index check, and any old URLs or anchors verified
```

## 2. Den Ablauf unabhängig nachvollziehen

Lies den Artikel aus der Perspektive der dort angesprochenen Person. Öffne bei einem Bedienablauf die genannte Oberfläche und folge den Schritten mit den genannten Voraussetzungen. Achte darauf, welche Annahmen du aus eigener Produktkenntnis ergänzt. Das sind Stellen, an denen ein Schritt, ein Menüname oder eine Erklärung fehlen kann.

- Stimmt der Einstiegspunkt? Sind Konto, Rolle, Land und Plattform früh genug erkennbar?
- Entsprechen Menünamen, Reihenfolge und Auswahllogik der Oberfläche?
- Ist bei wichtigen Schritten klar, welchen Zustand man danach sehen oder erwarten kann?
- Stimmen Rechte, Reichweite, Datenverhalten und relevante Grenzen mit dem geprüften Stand überein?
- Werden Änderungen mit Folgen für andere Personen vor der Entscheidung erklärt?
- Führt die beschriebene Fehlerhilfe vom sichtbaren Symptom zu einem ausführbaren nächsten Schritt?

Nutze für sichtbare Produktabläufe bevorzugt das Preview oder einen passenden Teststand. Für Grenzwerte, serverseitige Regeln und Unterschiede zwischen Rollen eignen sich Quellcode, Konfiguration und Tests als Belege. Wenn ein Teststand fehlt, kann der passende Code eine konkrete Aussage bestätigen. Halte fest, wenn der veröffentlichte Zustand oder ein wesentlicher Ablauf dadurch offenbleibt. Bei einer Aussage, von der Rechte, Daten oder der Erfolg der Anleitung abhängen, kläre die Lücke vor der Freigabe mit einer Person, die den betreffenden Produktbereich prüfen kann.

## 3. Sprache, Aufbau und Darstellung prüfen

Lies zuerst nur Titel, Einstieg und Zwischenüberschriften. Daraus sollen Aufgabe, Einstieg und wichtigste Entscheidungen hervorgehen. Lies danach die Schritte am Stück. Prüfe, ob sie in ausführbarer Reihenfolge stehen und die Beispiele zur Aufgabe passen.

Öffne bei Änderungen am Seiteninhalt die gerenderte Seite. Prüfe Listen, Fettschrift, Überschriften, Hinweise, Links und bei Bedarf die Darstellung auf einem schmalen Bildschirm. Bei Bildern oder Videos prüfe die Platzierung, den Alternativtext oder die Untertitel und kontrolliere, ob die Textanleitung alle notwendigen Informationen enthält. Achte auch auf vertrauliche Informationen in Screenshots, Beispielen, Dateinamen und verlinkten Inhalten.

## 4. Die vorhandenen Checks verwenden

Führe die Doku-Prüfungen für veröffentlichte Artikel vom Repo-Stamm aus.

```bash
pnpm docs:index
pnpm --filter @gruenerator/documentation docs:index:check
pnpm --filter @gruenerator/documentation build
```

`pnpm docs:index` aktualisiert den im Repository gepflegten Index für die Chat-Quellen. Prüfe die Änderung am Index insbesondere bei neuen, verschobenen oder neu gegliederten Artikeln. Der Build rendert die Produktdoku und prüft unter anderem interne Links und eingebundene UI-IDs. Bei Änderungen an generierten Daten sind die zugehörigen Generatoren und Prüfkommandos in [documentation/package.json](../package.json) verzeichnet. Der Workflow [Docs Build](../../.github/workflows/docs-build.yml) führt die Doku-Prüfungen im PR aus. Texte in `documentation/redaktion/` liegen außerhalb des veröffentlichten Seitenbaums. Für reine Änderungen dort genügen lokal die gezielte Markdown-Formatprüfung und die Prüfung ihrer relativen Links.

Die bestehenden Aktualitätsprüfungen gleichen Produktcode und Doku ab. Der [PR-Workflow](../../.github/workflows/docs-freshness-pr.yml) meldet Befunde zu betroffenen Bereichen, wenn der PR das Label `docs-check` bekommt. Der [regelmäßige Lauf](../../.github/workflows/docs-freshness.yml) kann Befunde als GitHub-Issues erfassen. Prüfe einen solchen Befund anhand der verlinkten Stellen. Die menschliche Freigabe stützt sich auf die überprüften Aussagen, die gerenderte Seite und den dokumentierten Prüfumfang.

## 5. Befunde formulieren und abschließen

| Einstufung     | Wann sie passt                                                                                                                                                      | Was danach passiert                                                                                 |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| **Blocking**   | Die Anleitung scheitert, eine Voraussetzung fehlt, eine folgenreiche Aussage ist falsch oder offen, oder ein für die Änderung relevanter Pflichtcheck schlägt fehl. | Änderung oder Beleg im selben PR ergänzen und die betroffene Stelle erneut prüfen.                  |
| **Suggestion** | Die Aufgabe bleibt ausführbar. Eine bessere Überschrift, ein Beispiel oder eine kürzere Formulierung würde das Lesen erleichtern.                                   | Im selben PR übernehmen, falls sinnvoll.                                                            |
| **Follow-up**  | Der Befund betrifft einen eigenständigen Fehler außerhalb des Diffs.                                                                                                | GitHub-Issue mit Artikelstelle, Beleg und Reproduktion anlegen und bei Bedarf aus dem PR verlinken. |

Ein Reviewkommentar nennt die Textstelle, die beobachtete Abweichung, ihren Einfluss auf die Aufgabe und die gewünschte Änderung. Das folgende Beispiel beschreibt einen Befund zu einer Freigabe.

> **Blocking.** The guide explains who can open the shared folder after the public link has already been created. Move that sentence directly before the link creation step so readers can decide whether to expose the folder to anyone with the link.

Nach einer Korrektur prüft die reviewende Person den betroffenen Abschnitt erneut. Wenn dabei Überschriften, URLs oder Voraussetzungen geändert wurden, prüft sie auch die betroffenen Verweise oder Folgeabschnitte. Sie gibt den PR frei, sobald die aufgabenrelevanten Aussagen belegt, die blockierenden Befunde erledigt und die erforderlichen Checks erfolgreich sind. Die Freigabe nennt knapp, was geprüft wurde.
