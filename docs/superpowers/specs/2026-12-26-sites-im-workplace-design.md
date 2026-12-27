# Websites im Workplace: Design

Stand 26.12.2026, gelesen gegen `origin/master` `1f85a91b32`. Richtung am 26.12.2026 freigegeben. Umsetzung: [Plan](../plans/2026-12-26-sites-im-workplace.md).

## 1. Worum es geht

Die Übersicht `/sites` fällt weg. Websites werden eine Inhaltsart in „Deine Inhalte“ im Workplace, neben Designs, Dokumenten, Boards und Videos. Damit gibt es einen Ort für alles, was eine Person angelegt hat.

**Entschieden**

1. Nur die Übersicht verschwindet. Editor, Blog, Creator, Chatbot-Seite und die öffentlichen Seiten auf grsites.de bleiben unter ihren Adressen.
2. Websites stehen unter „Alle“ und im neuen Filter „Websites“.
3. Chatbots stehen **nur** im Filter „Websites“, unter der Liste.
4. Zuerst API und Web, die App in einem eigenen zweiten Schritt.

**Nicht-Ziele:** Umbau von Editor oder Creator, neue Freischaltregeln, Chatbots als eigene Inhaltsart, Websites im Workplace eines Projekts, neue Adressen für den Editor.

**Darf nicht passieren:** Jemand findet eine bestehende Website oder einen Chatbot nicht mehr, ein alter Link endet im Leeren, oder eine Person ohne Freischaltung sieht etwas von Sites.

## 2. Was man sieht

```
/workplace                          /workplace?typ=site
Woran arbeitest du heute?           Woran arbeitest du heute?
  … Website → /sites/erstellen        …
Deine Inhalte        [Filter]       Deine Inhalte      [Filter: Websites]
[Design] [Dokument] [Website]       [Anna · Veröffentlicht] [OV Köln · Entwurf]
[Reel]   [Board]                    Chatbots          n von m  [+]
                                    [Frag Anna · Antwortet]
```

| Situation | Verhalten |
|---|---|
| Karte | Die heutige `SiteTile`: Bild, Titel, Adresse, Status, Projektname und ihr Menü nach Rolle |
| Filter „Websites“ ohne Website | „Noch keine Website“ mit Knopf „Website erstellen“; Chatbots bleiben sichtbar |
| Suche ohne Treffer | wie bei allen Arten: „Nichts gefunden“ |
| Suche | findet Titel und Adresse |
| Kachel „Website“ | öffnet direkt den Creator statt der Übersicht |
| `/sites` und alte Links darauf | Weiterleitung auf `/workplace?typ=site` |
| „Zurück“ aus Editor oder Chatbot | ein Schritt zurück, wenn man aus dem Workplace kam, sonst `/workplace?typ=site` |
| Höchstzahl (25) erreicht, kein Projekt zum Ausweichen | Der Creator sagt es vor dem Absenden und sperrt den Knopf |
| Nicht freigeschaltet | kein Filter, keine Karte, keine Kachel; `/sites` zeigt „Seite nicht gefunden“; `?typ=site` verhält sich wie „Alle“ |

Die Gruppen „Meine Websites / Projekte / Mit mir geteilt“ und die Zählung „n von 25“ entfallen. Das Projekt steht weiter auf der Karte.

## 3. Technik

- **Eine Liste, eine Rechteprüfung.** `GET /api/content/mediathek` bekommt die Art `site`. Welche Websites jemand sieht, entscheidet weiter nur `listSitesFor`. Die SQL-Union erhält die Ids daraus und sortiert, sucht und blättert; eine zweite Fassung der Rollenregeln entsteht nicht.
- **Freischaltung auf dem Server.** Ohne `isUserSitesEntitled` kommt keine Website in die Antwort, egal was der Client schickt.
- **Nur auf Anfrage.** Websites kommen nur mit `sites=1`. Ausgelieferte Apps kennen die Art nicht und würden sie als „Videoprojekt“ beschriften. Vorbild ist `office=1`.
- **Der Filter ist nicht Teil der gemeinsamen Liste.** `STUDIO_LIBRARY_FILTERS` steuert auch die App. Das Web ergänzt „Websites“ selbst und nur bei Freischaltung.
- **Karte und Chatbots werden nachgeladen.** Das Paket `@gruenerator/sites` samt Provider gehört nicht in das erste Paket des Workplace.
- **Aktionen bleiben bei der Karte.** `SiteTile` ruft weiter die Sites-API. Die Sites-Mutationen erneuern zusätzlich die Workplace-Liste, sonst bliebe eine umbenannte oder gelöschte Website dort stehen.

## 4. Einstiege

| Einstieg | Danach |
|---|---|
| „Mehr“-Menü der Seitenleiste | entfällt |
| Kachel in der Tool-Registry | entfällt; sie speist nur noch Doku-Katalog und Favoriten, nicht die Oberfläche |
| Schon angeheftetes „Sites“ | bleibt und führt über die Weiterleitung in den Filter |
| Suche („Sites“, „website“) | bleibt, Pfad `/sites`; daran hängt auch die Sichtbarkeitsprüfung |
| Benachrichtigungen, Datenschutz-Übersicht, „Als Blogbeitrag“ | unverändert, `/sites` leitet weiter |

Die Registry-Id `sites` und alle Pfade unter `/sites/…` bleiben (F1 bzw. F0).

## 5. Betrachtete Wege

1. **Eigene Inhaltsart in der Liste (gewählt).** Suche, Filter, Sortierung und Blättern gelten für Websites wie für alles andere. Kostet eine Erweiterung des Vertrags und der Abfrage.
2. **Eigener Abschnitt „Websites“ im Workplace.** Weniger Arbeit, aber neben Suche und Filter, und die Seite wird länger.
3. **Nur weiterleiten.** Scheidet aus: Bestehende Websites und Chatbots wären nicht mehr auffindbar.

## 6. Risiken

- **Last:** `listSitesFor` lädt für jede Seite der Liste alle Websites der Person. Bei höchstens 25 eigenen plus geteilten ist das vertretbar. Es läuft nur bei `sites=1`, bei „Alle“ oder „Websites“ und ohne Formatfilter.
- **Reihenfolge beim Deploy:** API und Web zusammen. Ein neues Web gegen eine alte API bekäme für `typ=site` einen Fehler 400.
- **WebView der App:** Die App hat ihre eigene Übersicht. Wer dort aus der Chatbot-Seite zurückgeht, muss in der App landen, nicht im Web-Workplace innerhalb der WebView.

## 7. Schritt 2: App (eigener Plan)

Die App schickt dann `sites=1`, zeigt den Filter „Websites“ mit Chatbots darunter und öffnet Karten in ihrer Detailseite. Danach fallen `SitesScreen`, die Tools-Kachel und der anheftbare Tab weg; ein gespeicherter Tab `sites` braucht eine Migration in `tabBarStore`. Heute zeigt die App Sites nur Instanz-Admins, das Web allen Freigeschalteten. Das ist vor Schritt 2 zu entscheiden.

## 8. Von mir festgelegt

- Beschriftung „Websites“, Wert in der Adresse `typ=site`.
- Der Hinweis zur Höchstzahl übernimmt den Text der Übersicht: „Du hast die Höchstzahl an Websites erreicht. Lösche eine, um eine neue anzulegen.“
- Ohne Website öffnet sich der Creator nicht mehr von selbst.
