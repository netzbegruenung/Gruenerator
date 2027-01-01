# Schreibguide für die Grünerator-Dokumentation

Die öffentliche Doku hilft Menschen, mit dem Grünerator eine Aufgabe zu erledigen, eine Einstellung nachzuschlagen oder das Verhalten einer Funktion zu verstehen. Schreib für die Situation, in der jemand den Artikel öffnet. Ein Mitglied einer Ortsgruppe möchte vielleicht ein Sharepic fertigstellen. Eine Person mit Projekt-Adminrechten sucht die Einstellung für eine Einladung. Beide sollen schnell erkennen, ob sie auf der richtigen Seite sind und was sie als Nächstes tun können.

Dieser Guide gilt für die Produktdoku unter `documentation/docs/`. Das [Reviewverfahren](./reviewverfahren.md) beschreibt, wie wir Änderungen daran prüfen.

## Die passende Form wählen

Formuliere vor dem Schreiben in einem Satz, welche Frage die Seite beantwortet. Die Frage bestimmt, wie viel Hintergrund, wie viele Schritte und welche Beispiele der Text braucht.

| Frage                                        | Form                                                                                                                       | Beispiel                                                                       |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Wie erledige ich das jetzt?                  | Eine Anleitung mit einem klaren Ziel, Voraussetzungen und überprüfbarem Ergebnis.                                          | Ein eigenes Notebook erstellen                                                 |
| Wie lerne ich die Funktion kennen?           | Ein Einstieg mit einer durchgängigen Übung. Zeig das fertige Beispiel früh und führe in nachvollziehbaren Etappen dorthin. | Erstes Sharepic aus einer Vorlage erstellen, bearbeiten und exportieren        |
| Welche Optionen, Rechte oder Grenzen gelten? | Ein Abschnitt zum Nachschlagen mit klaren Bezeichnungen und vorhersehbarer Gliederung.                                     | Wer ein Notebook sehen oder bearbeiten kann                                    |
| Warum verhält sich die Funktion so?          | Eine Erklärung, die das Verhalten an einem Beispiel verständlich macht.                                                    | Warum neue Dateien erst nach der Verarbeitung in Notebook-Antworten auftauchen |

Ein Guide kann eine kurze Referenz beim zugehörigen Ablauf enthalten. Upload-Formate gehören zum Beispiel zu der Stelle, an der jemand eine Datei auswählt. Können Menschen mit einer anderen Frage direkt in einen längeren Abschnitt einsteigen, gib ihm eine aussagekräftige Überschrift und verlinke dorthin. Prüfe bei eigenständigen Zielen, ob eigene Seiten leichter auffindbar sind. Ein Notebook anzulegen und ein vorhandenes Notebook zu teilen sind zwei solcher Ziele. Vorlage, Studio und Chat können auf einer Sharepic-Seite stehen, wenn jeder Weg zum gleichen Ergebnis führt.

## Stimme und Wortwahl

- **Sprich die Person direkt mit „du“ an.** Schreib freundlich, ruhig und konkret. „Öffne die Projekte in der Seitenleiste“ nennt einen nächsten Schritt. Wertungen wie „ganz einfach“ helfen bei der Orientierung wenig.
- **Sag, wer handelt.** „Der Grünerator verarbeitet die Dateien im Hintergrund“ beschreibt den Zustand. „Öffne das Notebook und prüfe die Dokumentenliste“ beschreibt die Handlung. Schreib an entscheidenden Stellen aus, wer etwas sehen, bearbeiten oder freigeben kann.
- **Verwende feste Produktbegriffe.** Schreib **Grüneratoren**, **Grünerator-Agent**, **Rezepte**, **Projekte** und **Notebook**. „Grüneratoren“ ist der Sammelbegriff. Wenn der Text eine konkrete Funktion meint, benenne sie. Verwende denselben Begriff im Titel, in Schritten und in Links, sofern es um dieselbe Sache geht. Die Produktbegriffe werden in [CLAUDE.md](../../CLAUDE.md) gepflegt.
- **Erkläre Fachbegriffe beim ersten Gebrauch, wenn sie für die Aufgabe nötig sind.** „Der Grünerator liest die Datei ein, damit ihr Text im Notebook durchsuchbar wird“ erklärt, was die Verarbeitung für die Person bedeutet. In einer Referenz kann anschließend der Name „Indexierung“ stehen, wenn er beim Nachschlagen hilft.
- **Schreib für Österreich und Deutschland.** Prüfe Begriffe, Rollen, Beispiele und Links für beide Länder. Benenne Varianten gleichwertig und beim betroffenen Schritt, etwa „In Österreich wählst du die Rolle …“. Die Kennzeichnung im Frontmatter soll der tatsächlichen Verfügbarkeit entsprechen.
- **Wähle Beispiele aus der Praxis.** Ein Beschluss, eine Einladung zur Sitzung oder eine Studie machen die Aufgabe greifbar. Verwende fiktive oder bereits öffentliche Inhalte. Fiktive Namen und Adressen sollen klar als Beispiele erkennbar sein.

## Eine Anleitung aufbauen

### Titel und Einstieg

Für Guides eignet sich eine Frage, wie sie jemand in der Suche eingibt. „Wie erstelle ich ein eigenes Notebook?“ nennt die Aufgabe. In der Seitenleiste darf die kürzere Form „Eigenes Notebook erstellen“ stehen. Für Abschnitte eignen sich sprechende Handlungen wie „Dateien hochladen“ und „Sichtbarkeit ändern“. Ein Abschnitt „Einstellungen“ braucht eine genauere Überschrift, wenn dort mehrere Entscheidungen stehen.

Nenne im ersten Absatz das Ergebnis und bei Bedarf den Anwendungsfall. Eine ungefähre Dauer hilft, wenn sie sich sinnvoll abschätzen lässt. Unterscheide dabei zwischen der Zeit, in der jemand etwas tut, und einer Wartezeit, etwa für die Verarbeitung von Dateien. Nenne Einschränkungen, die über die gesamte Anleitung entscheiden, früh. Dazu gehören Plattform, benötigter Zugang und eine Rolle, ohne die der Ablauf gar nicht begonnen werden kann.

### Schritte und Ergebnisse

1. **Nenne den Ausgangspunkt.** Sag im ersten Schritt, welche Seite oder App geöffnet sein muss. Schreibe bei verschiedenen Oberflächen „Im Browser“, „In der iOS-App“ oder „In der Android-App“, wenn die Anweisungen tatsächlich voneinander abweichen.
2. **Beginne den Schritt mit einer Handlung.** „Wähle **Nur anzeigen**“ lässt sich ausführen. Gib pro nummeriertem Schritt eine Hauptaktion an. Ein Satz zum erwarteten Ergebnis kann direkt folgen.
3. **Setze Bedingungen vor die Handlung.** „Wenn du Projekt-Admin bist, öffne **Projektoptionen** und wähle **Per E-Mail einladen**.“ Eine Bedingung, die erst nach der Anweisung kommt, kann den Ablauf an der falschen Stelle unterbrechen.
4. **Zeige bei mehreren Wegen, wann welcher passt.** Wer bereits an einem Beitrag im Chat arbeitet, kann dort ein Sharepic anfordern. Wer ein vorhandenes Design übernehmen möchte, beginnt bei den Vorlagen. Erläutere diese Wahl vor den jeweiligen Schritten.
5. **Mach Erfolg sichtbar.** „Das neue Projekt öffnet sich automatisch.“ Beim Einladen kann das relevante Ergebnis sein, dass der Grünerator die Einladung per E-Mail verschickt. Beim Notebook kann das Anlegen abgeschlossen sein, während einzelne Quellen weiter verarbeitet werden.

Für einfache Aufgaben genügen oft drei bis sechs Schritte und rund 350 bis 450 Wörter. Nutze das als Orientierung. Eine kurze Aufgabe darf mit wenigen Sätzen auskommen. Ergänze bei Bedarf einen Abschnitt zum Verbessern des Ergebnisses, konkrete Fehlerhilfe oder Links zu nächsten Aufgaben. Kennzeichne optionale Handlungen dort, wo sie im Ablauf angeboten werden.

### Rechte, Daten und Fehlersituationen

- **Erkläre die Wirkung vor dem Klick.** Vor dem Erstellen eines öffentlichen Wolke-Links muss klar sein, wer mit dem Link auf den Ordner zugreifen kann. Bei Projekt- und Notebook-Freigaben benenne Personen, Reichweite und Rechte. Erkläre bei Bedarf auch, wie man den Zugriff beendet.
- **Beschreibe Zustände konkret.** Unterscheide bei Importen zwischen ausgewählt, hochgeladen, in Verarbeitung und verfügbar, soweit die App diese Zustände unterscheidet. Bei einem Teilfehler erklärst du, welche Dateien übernommen wurden und was erneut ausgewählt werden muss.
- **Schreibe Fehlerhilfe nach Symptomen.** Die Überschrift „**Teilen** fehlt“ hilft beim Überfliegen und bei der Suche. Darunter stehen die belegte Ursache und der nächste mögliche Schritt. Der Wortlaut einer Fehlermeldung kann die Überschrift sein, wenn er eindeutig ist.
- **Sag bei KI-Ergebnissen, was man prüfen kann.** Bei einer Zusammenfassung gehören Zahlen und Zitate zum Abgleich mit der Quelle. Bei KI-Bildern steht der Verweis auf die [Kennzeichnungsregeln](../docs/sonstiges/Kennzeichnungs-Guide.md) vor dem Weitergeben oder Veröffentlichen. Vermeide pauschale Zusagen über Korrektheit oder Vollständigkeit.

## Beispiele, Bilder und Links

Ein kopierbares Beispiel enthält einen konkreten Auftrag und ein erkennbares Ergebnis. Eine Eingabe für den Chat kann so aussehen.

```text
Fasse die drei Empfehlungen aus der angehängten Studie zusammen.
Nenne zu jeder Empfehlung die Seite oder den Abschnitt, auf den du dich stützt.
```

Der nächste Absatz kann zeigen, was eine Person mit der Antwort tut. In diesem Beispiel öffnet sie die genannten Fundstellen und vergleicht Zitate und Zahlen mit dem Original. So wird aus einem vorgeschlagenen Prompt eine Anleitung zur Auswertung.

Setze Screenshots ein, wenn sie die Orientierung erleichtern, eine Wahl zeigen oder einen fertigen Zustand erkennbar machen. Platziere das Bild beim zugehörigen Schritt, beschneide es auf den nötigen Bereich und beschreibe im Alternativtext das entscheidende Detail. Der Ablauf muss mit dem Text allein ausführbar sein. Gesprochene Inhalte in Videos brauchen Untertitel. Bildmaterial, Beispiele und Dateinamen dürfen keine internen Inhalte oder personenbezogenen Daten offenlegen.

Links sollen ihr Ziel benennen. „Notebook mit einem Projekt teilen“ hilft auch außerhalb des Satzes. Verlinke bei komplexen Themen direkt zum passenden Abschnitt und verwende im Repo relative Links für benachbarte Dokuartikel. Bündle weiterführende Aufgaben am Ende, wenn sie an dieser Stelle sinnvoll sind.

## Ein Guide im Repository

1. Wähle den passenden Aufgabenbereich unter `documentation/docs/guides/`. Richte das Frontmatter am benachbarten Guide aus. `sidebar_label` dient der Navigation, `description` beschreibt die Aufgabe, `laender` gibt den Geltungsbereich an, und `tags` machen den Artikel nach Aufgabenfeldern wie `kommunikation`, `gremienarbeit`, `wissen` und `verwaltung` auffindbar. Die [Guide-Übersicht](../docs/guides/intro.mdx) liest die Bereiche und Artikel aus der Seitenleiste. Docusaurus erzeugt aus den Tags eigene Übersichtsseiten.
2. Übernimm UI-Namen über `<UiLabel id="…" />`, wenn der Eintrag im [generierten UI-Katalog](../src/generated/ui-labels.json) vorliegt. Setze Menüeinträge, Schaltflächen und Feldnamen in Schritten fett. Setze Dateiendungen, Befehle und eingegebene Kürzel wie `@wolke` in Codeformat. Fehlt der Eintrag, prüfe die konkrete Oberfläche und den zuständigen Quellcode. Verwende den dort belegten Wortlaut. Für bereitgestellte Werte und Tabellen nutze die [generierten Referenzkomponenten](../src/components/Reference/index.tsx).
3. Halte die bestehende Adresse bei einer reinen Textüberarbeitung stabil. Wenn sich der öffentliche Pfad ändert, ergänze die Weiterleitung in der [Docusaurus-Konfiguration](../docusaurus.config.ts). Prüfe auch alte Abschnittslinks, wenn Überschriften geändert werden. Doku-Suche, Chat-Quellen und externe Links können solche Anker verwenden.
4. Aktualisiere bei Änderungen an Seiten oder Abschnitten den Doku-Index mit `pnpm docs:index` vom Repo-Stamm aus. Prüfe den Diff der generierten Datei zusammen mit dem Text. Die passenden Prüfkommandos und der Umfang des Reviews stehen im [Reviewverfahren](./reviewverfahren.md).

## Vertiefung

Als Vorbilder dienen Googles Vorgaben zu [Stimme und Ton](https://developers.google.com/style/tone) und [Handlungsanleitungen](https://developers.google.com/style/procedures), GitHubs [Quickstart-Format](https://docs.github.com/en/contributing/style-guide-and-content-model/quickstart-content-type), Notions [Erklärung von Zugriffsrechten](https://www.notion.com/help/sharing-and-permissions) und die [Dokumentationsformen von Diátaxis](https://diataxis.fr/).
