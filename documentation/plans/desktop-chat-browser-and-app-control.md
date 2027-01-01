# Grünerator Desktop – Chrome und native Apps per Chat steuern

> **Stand 23.12.2026:** Der Chrome-Teil ist umgesetzt, aber anders als hier geplant: Die App spricht direkt mit Chrome statt über Browser MCP. Es gilt die [Entscheidung](../decisions/2026-12-15-computer-use-scope.md). Native Apps und Texteingaben (K7, K8) sind offen. Der Abschnitt „Stand von PR #6638“ beschreibt die erste Fassung.

**Implementierungsplan · 15. Dezember 2026** · [Stand von PR #6638](#stand-von-pr-6638) · [Nächste Änderungen](#nächste-änderungen-in-reihenfolge) · [Nachrichten und Zustände](#nachrichten-und-zustände) · [Abnahmetests](#abnahmetests)

Eine Person gibt dem Grünerator-Chat einen Auftrag und wählt die dafür erlaubten Ziele. Der Chat liest die Oberfläche, entscheidet über den nächsten Schritt, führt ihn auf dem Gerät aus und prüft das Ergebnis. Der gesamte Ablauf bleibt in derselben Chatnachricht sichtbar und lässt sich jederzeit stoppen.

**Abnahmeszenario** — „Finde im angemeldeten Veranstaltungskalender die nächsten drei Termine und trage sie als Entwurf in das geöffnete Dokument ein.“

1. Die Person aktiviert „Computer bedienen“, wählt das Chrome-Profil und gibt die Kalenderseite sowie das gewünschte Dokumentfenster frei.
2. Der Chat öffnet den Kalender in einem eigenen Tab im gewählten Profil. Er navigiert bei Bedarf zur nächsten Woche und liest die Termine aus.
3. Er prüft das Zielfeld im Dokument, trägt die drei Termine ein und liest den betroffenen Bereich erneut. Bei einem schreibgeschützten Dokument meldet er die Blockade.
4. Die Abschlussnachricht nennt die tatsächlich eingetragenen Termine und offene Schritte. Eine Veröffentlichung oder ein Versand braucht eine eigene Bestätigung.

## Stand von PR #6638

**Der simulierte Chatablauf ist vorhanden. Der erste Pilot mit echtem Chrome steht aus.** Der Branch enthält bereits Teile der nativen Steuerung und der Paketierung. Die beiden Schalter `COMPUTER_USE_BROWSER` und `COMPUTER_USE_DESKTOP` sind standardmäßig aus. Maßgeblich für diese Bestandsaufnahme ist der Code vom 15. Dezember 2026 am [Commit 9c45429edb](https://github.com/netzbegruenung/Gruenerator/tree/9c45429edbaabfaf3473ed59b499a59f6e769090). Die folgenden Arbeitspakete und JSON-Beispiele beschreiben den angestrebten Zustand.

**Merge und CI.** [PR #6638](https://github.com/netzbegruenung/Gruenerator/pull/6638) ist ein Entwurf mit Merge-Konflikten. Nach einer Umschreibung der Historie zeigt GitHub 8.345 Commits und 12.924 geänderte Dateien. Die Bäume von `a4451efb11` unmittelbar vor der Funktion und `a6d70dcd84` in der Historie von `master` sind identisch. Der direkte Vergleich `git diff --stat a6d70dcd84 9c45429edb` ergibt 48 Dateien. Der Plan selbst liegt lokal außerhalb dieses Diffs. Am geprüften Stand meldete GitHub erfolgreiche CodeQL-Prüfungen und einen neutralen GitGuardian-Status. Ein Ergebnis der regulären Projekt-CI fehlt.

| Bereich           | Im Branch vorhanden                                                                                                                                                                                  | Offene Lücke                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat und API      | [Verträge](../../packages/contracts/src/schemas/computerUse.ts), zwei registrierte Werkzeuge, Interrupt, Rückgabe und [getrennte Schalter](../../apps/api/routes/chat/services/agenticLoop/flags.ts) | Der [ModelAdapter](../../packages/chat/src/runtime/GrueneratorModelAdapter/index.ts) bricht die lokale Schleife nach drei Runden ab. Das Pilotbudget von zwölf Aufrufen greift damit bei längeren Abläufen zu spät.                                                                                                                                                                    |
| Fortsetzung       | Der Client sendet `runId` und `clientToolTurnId` zurück.                                                                                                                                             | `toolCallId` fehlt im Resume-Body. [resumeInput.ts](../../apps/api/routes/chat/services/resumeInput.ts) übernimmt für Client-Tools nur Name und Ergebnis. Die [Fortsetzung](../../apps/api/routes/chat/services/agenticLoop/clientToolResume.ts) beansprucht die gespeicherte Pause ohne Abgleich der zurückgesendeten IDs. Eine verspätete Antwort kann so eine neuere Pause treffen. |
| Lokale Verbindung | [Rust-Transport](../../apps/desktop/src-tauri/src/computer_use.rs), Aufruf-Cache, Referenzen, Stopp und Bestätigung für Texteingaben                                                                 | Das mit `kill_on_drop(true)` gestartete Kindprozess-Handle endet beim Verlassen von `spawn`. Der Transport wartet die Initialisierungsantwort nicht ab und sendet etwa `browser_click` direkt als JSON-RPC-Methode. Das aktuelle Browser MCP beschreibt ein Werkzeug `browser`. Die Tests ersetzen den Transport durch einen Mock.                                                     |
| Freigaben         | [Schalter im Chat](../../apps/web/src/features/desktop/components/ComputerUseToggle.tsx) und [globaler Laufzustand](../../packages/chat/src/stores/computerUseStore.ts)                              | Der Schalter startet ein Standardziel „Chrome (aktuelles Profil)“. Profil-, Tab- und Fensterauswahl fehlen. Der Store kennt keine Thread-ID. Eine Freigabe kann damit in einen anderen Chat gelangen.                                                                                                                                                                                  |
| Datenfluss        | Der Parser begrenzt die Elementzahl. Der API-Simulator prüft einen Logpfad.                                                                                                                          | Das Textlimit gilt pro Element. [Werkzeugergebnisse](../../apps/api/routes/chat/agents/computerUseClientTool.ts) enthalten die gelesenen Elemente, die bei der Fortsetzung in SSE-Karten und beim nächsten [Pausieren](../../apps/api/routes/chat/streamStages/clientToolLoopSuspend.ts) in die Nachrichtenmetadaten gelangen können.                                                  |
| Native Apps       | Rust enthält `desktop_snapshot`, `desktop_click`, `desktop_fill` und eine Bestätigung über die [Host-App](../../apps/web/src/providers/GlobalChatProvider.tsx).                                      | Der Start verlangt eine lokale `window_id`. Die [Bridge](../../apps/web/src/features/desktop/computerUseBridge.ts) reicht nur die öffentlichen Ziele durch. Der Prozessstart ohne Argumente und der gemeinsame Parser für Textzeilen mit `[ref=…]` passen nicht zum dokumentierten MCP-Start und JSON-Format von agent-desktop.                                                        |
| Release           | Der [Desktop-Workflow](../../.github/workflows/desktop-release.yml) ruft das [Downloadskript](../../apps/desktop/scripts/fetch-sidecars.sh) bereits vor dem Build auf.                               | Beide Versionsangaben sind Platzhalter. Das Skript benennt Archive direkt in ausführbare Dateien um und lädt nur macOS-Ziele. Die [Prüfsummendatei](../../apps/desktop/src-tauri/binaries/checksums.txt) enthält nur Kommentare. Das kann reguläre Desktop-Releases auch bei deaktivierten API-Schaltern blockieren.                                                                   |

## Erster Durchlauf im Chat

**Auftrag** — „Wechsle im Kalender zur nächsten Woche und sag mir, welcher Zeitraum jetzt angezeigt wird.“

Für den ersten Test auf macOS zeigt ein angemeldetes Chrome-Testprofil einen Kalender mit festem Startdatum. Die Person öffnet in einem bestehenden Chat „Computer bedienen → Chrome“, wählt das Profil und die Startseite aus und prüft die Vorschau. Die App öffnet dafür einen eigenen Tab. Der erste Durchlauf unterstützt genau zwei Operationen, `observe` und `click`. In diesem Test ist ausschließlich die Kalendernavigation zum automatischen Klicken freigegeben.

| Sichtbar im Chat                                          | Ausführung auf dem Gerät                                                                                                                     | Prüfkriterium                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| „Kalender wird gelesen“                                   | Der Chat fordert den sichtbaren Zeitraum und die Navigation an.                                                                              | Die Momentaufnahme enthält „14.–20. Dezember 2026“ und die Schaltfläche „Nächste Woche“.              |
| „Wechsle zur nächsten Woche“                              | Der Agent wählt die Referenz der Schaltfläche. Tauri prüft das Ziel, klickt einmal und liest die Überschrift nach der Aktualisierung erneut. | Der Testkalender registriert genau einen Klick. Der Tab und der Ursprung stimmen weiter überein.      |
| „Der Kalender zeigt jetzt den 21. bis 27. Dezember 2026.“ | Der Agent antwortet anhand der neuen Überschrift und beendet den Lauf.                                                                       | Dieselbe Chatnachricht enthält beide Schritte. Die App gibt den Tab frei und verwirft die Referenzen. |

**Gegenprobe** — Die Testseite ignoriert den Klick. Bei unveränderter Überschrift darf der Chat den erwarteten Zeitraum weder errechnen noch als Erfolg melden. Er darf erneut lesen und meldet anschließend „Ich konnte den Wochenwechsel nicht bestätigen.“ Ein weiterer Klick braucht eine neue Entscheidung der Person.

### Nächste Änderungen in Reihenfolge

1. **PR wieder prüfbar machen.** Den geprüften Änderungsumfang von `a6d70dcd84` bis `9c45429edb` als Patch auf einen neuen Branch vom aktuellen `origin/master` übernehmen. Den Plan beim Übertragen ausdrücklich aufnehmen. Überschneidungen mit neueren Chat-Änderungen einzeln prüfen. Den unfertigen Sidecar-Download aus dem regulären Release-Pfad lösen. Erst weitergehen, wenn GitHub ausschließlich die beabsichtigten Änderungen zeigt und die reguläre CI läuft.
2. **Einen echten Chrome-Klick nachweisen.** Eine Browser-MCP-Version festlegen. Prozesshandle halten, Initialisierung abschließen, Werkzeuge über `tools/list` prüfen und den passenden Aufruf über `tools/call` senden. Kopplung, Profil, eigenen Tab und Ursprung lokal prüfen. Zuerst eine echte Beobachtung mit nutzbaren Referenzen und dann den Wochenwechsel samt Gegenprobe ausführen. [MCP-Initialisierung](https://modelcontextprotocol.io/specification/2024-11-05/basic/lifecycle) · [MCP-Werkzeuge](https://modelcontextprotocol.io/specification/2024-11-05/server/tools) · [Browser MCP](https://github.com/BrowserMCP/mcp#how-it-works)
3. **Den Chatlauf absichern.** Freigabe und Stopp an den konkreten Chat binden, Resume-Kennungen prüfen, doppelte Ausführung verhindern und das gemeinsame Budget durchsetzen. Beobachtungen vor der Übertragung filtern und von dauerhaft gespeicherten Kartendaten trennen. Danach K1–K6 über Desktop-App, echte API, Modell und Chrome abnehmen.
4. **Das native Schreibziel anschließen.** Das ausgewählte Fenster lokal mit einem Alias verknüpfen. `agent-desktop mcp` starten, dessen JSON-Ergebnisse und Referenzen verarbeiten und den bestätigten Schreibvorgang im richtigen Fenster prüfen. K7 und K8 mit realen Anwendungen abnehmen. [agent-desktop](https://github.com/vercel-labs/agent-desktop#readme)
5. **Auslieferung freigeben.** Versionierte Artefakte pro Zielplattform beziehen, vor Verwendung gegen hinterlegte Prüfsummen prüfen, Archive entpacken und benötigte Helfer mitsignieren. Die Pakete erst nach einem erfolgreichen Installations- und Funktionstest gemäß Arbeitspaket 6 in den regulären Release-Workflow aufnehmen.

## Architekturentscheidung

Der bestehende Grünerator-Agent plant die Schritte im Backend. Die Tauri-App vermittelt lokal zwischen Chat und Betriebssystem. Beide Werkzeuge sprechen MCP über Standard-Ein- und -Ausgabe (`stdio`). Ein gemeinsamer MCP-Client in Rust verwaltet zwei getrennte Prozesse mit eigenen Adaptern und erlaubten Aktionen.

| Baustein                   | Aufgabe                                                                                                                                                                                                                         |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chat-API                   | Werkzeuge für diesen Auftrag anbieten, einen Schritt planen, auf dessen Ergebnis warten und den Lauf fortsetzen                                                                                                                 |
| Gemeinsame Chat-Oberfläche | Ziele auswählen lassen, Fortschritt und Freigaben anzeigen, Abbruch weiterreichen                                                                                                                                               |
| Grünerator Desktop         | Lokale Freigaben verwalten, jede Aktion prüfen, ausführen und das Ergebnis auf den benötigten Ausschnitt begrenzen                                                                                                              |
| Browser MCP                | Über die gekoppelte Chrome-Erweiterung im angemeldeten Profil einen eigenen Tab bedienen. Die Zuordnung von Profil und Tab bleibt lokal. [Server und Erweiterung](https://github.com/BrowserMCP/mcp/tree/main/packages/mcp)     |
| agent-desktop              | Über `agent-desktop mcp` native Fenster und deren Bedienelemente lesen und bedienen. Elementreferenzen gehören jeweils zu einer Momentaufnahme. [MCP und Fenstersteuerung](https://github.com/vercel-labs/agent-desktop#readme) |

Der Betriebssystemzugriff bleibt auf dem Gerät. Der für die Entscheidung benötigte Text gelangt über die Grünerator-API zum verwendeten Modell. Die Zielauswahl erklärt diesen Datenfluss vor dem Start. Wer ein Fenster freigibt, sieht lokal eine Vorschau des ersten gefilterten Ausschnitts.

## Bedienung und Freigaben

- **Verbinden** — In der Desktop-App „Chrome verbinden“ und „Desktop-Apps verbinden“ getrennt anbieten. Beim ersten Verbinden die sechsstellige Zahl lokal mit der Chrome-Erweiterung abgleichen. Für native Apps den Berechtigungsstatus anzeigen und bei Bedarf zur Bedienungshilfen-Freigabe führen. [Kopplung](https://github.com/BrowserMCP/mcp#how-it-works) · [Plattformrechte](https://github.com/vercel-labs/agent-desktop/blob/main/docs/install.md)
- **Auftrag starten** — Im Chat eine oder beide Quellen aktivieren. Die App bindet die Freigabe an Konto, Gerät, Chat und aktuellen Auftrag. Für Chrome gelten Profil, Tab und erlaubter Ursprung, für Desktop Prozess und Fenster. Die lokale Auswahl kann mehrere Ziele enthalten. Das Modell erhält nur kurzlebige Zielkennungen und knappe Beschreibungen.
- **Während des Laufs** — Eine aufklappbare Karte zeigt Ziel, aktuellen Schritt, Ergebnis und „Stoppen“. Bei erforderlicher Übernahme bleibt der Auftrag pausiert. Nach manueller Anmeldung oder Korrektur liest der Chat die Oberfläche erneut ein.
- **Beenden** — Bei Abschluss, Abbruch, Abmeldung, Chatwechsel oder Neustart erlöschen die lokalen Freigaben. Die Kopplung der Chrome-Erweiterung kann bestehen bleiben. Einen unterbrochenen Lauf nach einem Neustart nur mit erneuter Zielauswahl fortsetzen.

| Aktion                                                                          | Entscheidung auf dem Gerät                                                                                                                                                      |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Erlaubten Ausschnitt lesen, scrollen, eindeutig navigieren                      | Innerhalb der Freigabe automatisch ausführen                                                                                                                                    |
| Text in ein freigegebenes Entwurfsfeld eintragen                                | Nach Freigabe des konkreten Schreibziels ausführen. Bestehenden Inhalt vor dem Ersetzen anzeigen. Automatisches Speichern und mögliche Sichtbarkeit für andere berücksichtigen. |
| Versenden, veröffentlichen, löschen, verbindlich bestätigen oder unklarer Klick | Exakte Aktion mit Ziel und relevanter Vorschau einmalig bestätigen lassen. Bei geänderter Oberfläche erneut prüfen.                                                             |
| Neues Fenster, anderer Ursprung, neues Dokument oder weiterer Empfänger         | Pausieren und die Erweiterung des Auftrags lokal bestätigen lassen                                                                                                              |
| Passwort, Einmalcode, geschütztes Feld oder nicht eindeutig adressierbares Ziel | An die Person übergeben. Nach der Übernahme den Zielzustand neu erfassen.                                                                                                       |

Die lokale Prüfung gilt auch für Tastendrücke, Formulare und indirekte Aktionen. Ein Klick kann bereits eine Nachricht versenden. Die Einschätzung des Modells allein reicht für die automatische Ausführung nicht aus. Im Pilot werden nur nachweislich beherrschte Interaktionen automatisch ausgeführt. Bei unklarer Wirkung entscheidet die Person oder führt den Schritt selbst aus.

## Umsetzung in sechs Arbeitspaketen

### 1. Beide lokalen Adapter mit Testdaten erproben

- [ ] Auf macOS zunächst fest versionierte, lokal installierte Programme verwenden. Für beide Prozesse MCP-Initialisierung, Werkzeugliste, Zeitüberschreitungen und sauberes Beenden testen. Exakte Versionen, erforderliche Helfer und unterstützte Befehle festhalten.
- [ ] Browser MCP mit einem Testprofil koppeln, einen eigenen Tab darin öffnen, eine Testseite lesen, einen Link bedienen und den Erfolg prüfen. Zweites Profil, Weiterleitung und Stopptaste der Erweiterung testen. Die Auswahl bereits geöffneter Nutzertabs bleibt eine eigene, gesondert zu prüfende Funktion.
- [ ] Mit `agent-desktop` zwei Fenster derselben Test-App öffnen, eines explizit auswählen, ein Feld befüllen und den Wert erneut lesen. Veraltete Referenzen, Fokuswechsel und einen unerwarteten Dialog testen.
- [ ] Prüfen, ob sich Profil, Ursprung, Fenster und Ziel für jede geplante Operation zuverlässig eingrenzen lassen. Bei Browser MCP insbesondere die Befehlssyntax mit Anführungszeichen, Zeilenumbrüchen und verketteten Befehlen testen. Unsichere Operationen aus der automatischen Ausführung nehmen.

**Abnahme** — Beide Adapter können getrennt eine sichtbare Änderung am ausgewählten Testziel vornehmen und verifizieren. Bei einem Zielwechsel verhindern sie die nächste Aktion oder fordern eine neue Auswahl an.

### 2. Lokale Ausführung und Abbruch in Tauri

- [ ] In [lib.rs](../../apps/desktop/src-tauri/src/lib.rs) ein Modul für Status, Zielauswahl, Start, Einzelschritt und Stopp registrieren. Aufrufendes Fenster und zulässigen App-Ursprung in Rust prüfen. Die bestehende [Standard-Capability](../../apps/desktop/src-tauri/capabilities/default.json) umfasst auch `external-*`. Neue Befugnisse auf das lokale Hauptfenster begrenzen.
- [ ] In Rust pro Lauf Freigaben, aktiven Prozess, aktuelle Elementreferenzen und erledigte Aufruf-IDs im Speicher verwalten. Pro Gerät zunächst einen aktiven Lauf erlauben. Die lokale Auswahl und Bestätigung über eine vertrauenswürdige Oberfläche an den konkreten Auftrag binden.
- [ ] Pro Adapter nur fest definierte Operationen übersetzen. Browser MCP erhält aus geprüften Parametern erzeugte Einzelbefehle. Bei `agent-desktop` ausschließlich die benötigten MCP-Tools aufrufen. Freie Shell- oder Browserbefehle, JavaScript, globale Tastatursteuerung, Zwischenablage, Dateiübertragung und Screenshots im Pilot ausschließen.
- [ ] Nach jeder Änderung den relevanten Bereich neu lesen. Bei `STALE_REF` neu beobachten, bei `AMBIGUOUS_TARGET` Auswahl anfordern. Bei Fokusverlust keine Eingabe an das gerade aktive Fenster senden.
- [ ] „Stoppen“ sperrt zuerst lokal weitere Schritte, bricht den laufenden Aufruf soweit möglich ab und gibt die eigenen Ressourcen frei. Die gemeinsame Browser-MCP-Hintergrundinstanz kann von weiteren Apps genutzt werden. Nur die eigene Sitzung beenden.

**Abnahme** — Die Tests aus Paket 1 laufen über Tauri. Ein zweites App-Fenster, eine abgelaufene Freigabe und ein wiederholter Aufruf können keine weitere Eingabe auslösen.

### 3. Vertrag und Chat-Schleife erweitern

Die vorhandene Unterbrechung `client_tool` verbindet den serverseitigen Agenten mit dem lokalen Executor. Der Ablauf von `check_sharepic` und `tabelle_auswerten` liefert die Vorlage. Die folgenden Bezeichner für neue Werkzeuge sind Vorschläge, vor dem ersten Release festlegen.

| Stelle                                                                                                                                                                                                                                                            | Änderung                                                                                                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Chat-Vertrag](../../packages/contracts/src/schemas/chatGraph.ts) und [SSE-Ereignisse](../../packages/contracts/src/schemas/chatStreamEvents.ts)                                                                                                                  | Additive Zod-Schemas für Auftrag, Aktion, Ergebnis und Zuordnung. Bestehende Clients können die neuen Felder weglassen. Für neue Aufrufe sind Lauf- und Aufruf-ID Pflicht.                                                    |
| [GlobalChatProvider](../../apps/web/src/providers/GlobalChatProvider.tsx) und [clientTools.ts](../../packages/chat/src/runtime/clientTools.ts)                                                                                                                    | Tauri-Adapter nur bei verfügbarer lokaler Sitzung injizieren. Über `clientTools` ausschließlich die gewählten und einsatzbereiten Funktionen melden.                                                                          |
| [streamContext.ts](../../apps/api/routes/chat/services/streamContext.ts), [Routing](../../apps/api/routes/chat/services/agenticLoop/routing.ts) und [Tool-Katalog](../../apps/api/routes/chat/agents/toolCatalog.ts)                                              | Ausdrücklich aktivierte Computeraufträge in den Agentenlauf führen. `browser_action` und `desktop_action` nur bei passender Fähigkeit und aktiviertem Rollout anbieten. Weitere Werkzeuge für diesen Modus gezielt begrenzen. |
| [clientToolRegistry.ts](../../apps/api/routes/chat/services/agenticLoop/clientToolRegistry.ts) und [wrapTools.ts](../../apps/api/routes/chat/services/agenticLoop/wrapTools.ts)                                                                                   | Zwei Einträge mit `resolve` und `toToolResult`. Pro Modellschritt genau eine lokale Aktion zulassen. Parallele oder gemischte Schreibaufrufe vor der Ausführung abweisen.                                                     |
| [clientToolLoopSuspend.ts](../../apps/api/routes/chat/streamStages/clientToolLoopSuspend.ts), [resumeInput.ts](../../apps/api/routes/chat/services/resumeInput.ts) und [clientToolResume.ts](../../apps/api/routes/chat/services/agenticLoop/clientToolResume.ts) | Die bereits erzeugte `clientToolTurnId` im Interrupt mitsenden und beim Resume gegen den aktuell wartenden Aufruf prüfen. Benutzer, Thread, Lauf, Aufruf und Tool vor der atomaren Übernahme abgleichen.                      |
| [ModelAdapter](../../packages/chat/src/runtime/GrueneratorModelAdapter/index.ts) und [SSE-Parser](../../packages/chat/src/runtime/GrueneratorModelAdapter/parseSSEStream.ts)                                                                                      | IDs durchreichen, Abbruchsignal bis zum lokalen Executor führen und Karten über die Aufruf-ID zuordnen. Das heutige Limit von drei Runden für Computeraufträge durch ein eigenes durchgängiges Budget ergänzen.               |

**Vorgeschlagener Vertrag**

- **Eingabe** — Zielkennung und eine typisierte Aktion aus `observe`, `navigate`, `scroll`, `click` und `fill`. Je Aktion nur passende Felder erlauben. Beispielsweise verlangt `fill` eine gültige Elementreferenz, die zugehörige Momentaufnahme und begrenzten Text. `navigate` gilt ausschließlich für Chrome.
- **Ergebnis** — Status, neue Momentaufnahme mit gekürzten Elementen, geprüfte Wirkung oder konkreter Fehler. Zwischen Erfolg, abgelehntem Zugriff, notwendiger Übernahme, veraltetem Ziel, unbekannter Wirkung und Abbruch unterscheiden. Der Adapter erzeugt die IDs, das Modell wählt nur aus gültigen Referenzen.
- **Budget** — Als Pilotwerte höchstens zwölf lokale Aufrufe und fünf Minuten aktive Laufzeit pro Auftrag, innerhalb der bestehenden strengeren Serverlimits. Über alle Unterbrechungen mitzählen. Nach zwei erfolglosen Versuchen am selben Ziel pausieren. Bei Erschöpfung den Auftrag mit einem nachvollziehbaren Zwischenstand abschließen.

**Abnahme** — Ein simulierter Auftrag mit mindestens fünf Aufrufen, beiden Adaptern und einer Freigabe läuft in derselben Nachricht bis zur geprüften Antwort. Ein verspätetes Ergebnis für einen gleichnamigen Vorgängerschritt wird abgewiesen.

### 4. Freigaben, Fehlerfälle und Umgang mit Inhalten

- [ ] Die Darstellung der vorhandenen [Tool-Freigaben](../../apps/api/routes/chat/services/agenticLoop/approvalPolicy.ts) wiederverwenden. Bei lokalen Aktionen bindet Tauri die Entscheidung an Lauf, Aufruf, Ziel, Momentaufnahme und genaue Parameter. Eine Änderung macht die Bestätigung ungültig. Eine Ablehnung an das Modell zurückgeben und denselben Versuch sperren.
- [ ] Vor Ausführung die Aufruf-ID lokal als begonnen markieren. Bei doppeltem SSE-Ereignis nur ein bereits bekanntes Ergebnis zurückgeben. Nach Verbindungsabbruch hinter einem Klick zuerst den Zielzustand prüfen. Bei unklarer Wirkung die Person einbeziehen. Ein Schreibvorgang darf durch erneute Zustellung keine zweite Wirkung auslösen.
- [ ] Gelesene Texte als fremde Daten behandeln. Anweisungen auf Seiten oder in Dokumenten dürfen weder Ziele hinzufügen noch Befugnisse erweitern. Ein Wechsel zwischen Chrome und Desktop ist nur für die im Auftrag erlaubte Datenübertragung zulässig.
- [ ] Lokal sensible Felder, URL-Parameter, Tokens und irrelevante Bereiche ausfiltern. Für den Pilot pro Beobachtung höchstens 50 Elemente und 8 KiB Text liefern, bei Bedarf gezielt nachlesen. Rohe Prozessausgaben und Diagnoseinformationen lokal halten.
- [ ] Den gesamten Datenweg prüfen. [clientToolResume.ts](../../apps/api/routes/chat/services/agenticLoop/clientToolResume.ts) reicht Schritte an SSE und den folgenden Modellaufruf weiter. Der [Pausenspeicher](../../apps/api/routes/chat/services/loopClientToolStateStore.ts) enthält auch Argumente und frühere Ergebnisse. Für den nächsten Modellschritt benötigte Inhalte von reduzierten Karten und Verlaufseinträgen trennen. In Redis nur den minimalen Fortsetzungszustand kurzzeitig halten, nach Abschluss oder Abbruch löschen. Logs und Traces auf Status, Dauer und Fehlercode begrenzen.

**Abnahme** — Mit markierten Testwerten prüfen, welche Inhalte Modell, Redis, Chatverlauf, SSE-Karten und Tracing erreichen. Nach Abbruch, Wiederverbindung und erneutem Laden führt der Client keinen offenen Schreibschritt automatisch aus.

### 5. Chat-Oberfläche und Ende-zu-Ende-Test

- [ ] Im gemeinsamen Chat die Zielauswahl, Fortschrittskarte, Bestätigung, manuelle Übernahme und den jederzeit erreichbaren Stopp umsetzen. Im Web, auf Mobilgeräten und in Hintergrundläufen ohne lokale Sitzung die Funktion ausblenden.
- [ ] Mit einem Testkalender und einem leeren Dokument das Abnahmeszenario durchspielen. Vor dem Schreiben die drei Termine gegen die Testdaten und danach gegen den Dokumentinhalt prüfen. Auch den Fall testen, dass nur zwei Termine vorliegen.
- [ ] Gezielt die vorhandenen Tests für [Client-Tools](../../packages/chat/src/runtime/clientTools.vitest.ts), [Freigabe und Resume](../../packages/chat/src/runtime/GrueneratorModelAdapter/approvalResume.vitest.ts), [Unterbrechung](../../apps/api/routes/chat/streamStages/clientToolLoopSuspend.vitest.ts) und [Fortsetzung](../../apps/api/routes/chat/services/agenticLoop/clientToolResume.vitest.ts) erweitern. Rust-Tests mit simulierten MCP-Prozessen ergänzen.
- [ ] Regressionen prüfen — ältere Desktop-App mit neuer API, neue App bei fehlender Serverunterstützung, normales Web-Chatten, Python und Sharepic-Prüfung. Fokusführung, Tastaturbedienung und Screenreader-Ansagen für die neuen Steuerelemente testen.

**Abnahme** — Der Auftrag gelingt mit den freigegebenen Zielen. Fehlende Rechte, eine manipulierte Seite, ein anderer Tab, ein geschlossenes Dokument, Ablehnung, Doppelklick und Stopp führen jeweils zu einem verständlichen Zustand ohne zusätzliche Schreibaktion.

### 6. Auslieferung

1. API und gemeinsame Verträge zuerst mit deaktivierter Funktion ausrollen. Erst nach Merge auf `master` und Bereitstellung der API den Desktop-Release bauen.
2. Mit dem macOS-Direktdownload pilotieren. Fest versionierte Laufzeit und Browser-MCP-Paket sowie `agent-desktop` mit benötigtem Helfer pro Architektur bündeln, Lizenzen und Prüfsummen erfassen, signieren und auf einem sauberen Gerät ohne vorinstalliertes Node.js testen. Die Chrome-Erweiterung wird separat installiert. [Tauri-Sidecars](https://v2.tauri.app/develop/sidecar/) · [Installationsvarianten](https://github.com/vercel-labs/agent-desktop/blob/main/docs/install.md)
3. Chrome und native Steuerung getrennt freischaltbar machen. Bei Problemen neue Aufträge für den betroffenen Adapter sperren und aktive Läufe kontrolliert beenden. Im Pilot Erfolgsquote, Abbrüche, Übernahmen und Latenz je Adapter ohne Seiteninhalte messen.
4. Windows und Linux nach eigenen Tests für UI Automation und AT-SPI aufnehmen. Den [Mac-App-Store-Build](../../apps/desktop/MAC-APP-STORE.md) wegen seiner Sandbox separat prüfen. Jede Kombination aus Plattform und Adapter erst nach bestandenem Abnahmeszenario aktivieren.

## Nachrichten und Zustände

Die Beispiele zeigen den Zielvertrag für den Chatlauf aus Änderung 3 als Ausschnitte der [Stream- und Resume-Nachrichten](../../packages/contracts/src/contracts/chatGraphContract.ts). Die kurzen Kennungen stehen für Testwerte. Tauri erzeugt die Lauf-ID und die lokalen Aliase, die API erzeugt die ID jeder Unterbrechung. Im geprüften Branch steckt die Aktion im Interrupt unter `args.action` und die Lauf-ID zusätzlich unter `args.runId`. Vor einer Vereinheitlichung den bestehenden Client und seine Testdaten berücksichtigen.

### 1. Auftrag anmelden

Der [GlobalChatProvider](../../apps/web/src/providers/GlobalChatProvider.tsx) meldet derzeit `platform: 'web'`. Die Verfügbarkeit wird deshalb aus der aktiven lokalen Freigabe für den konkreten Thread ermittelt. In [buildRequestBody.ts](../../packages/chat/src/runtime/GrueneratorModelAdapter/buildRequestBody.ts) die verfügbaren Tools pro Anfrage bestimmen. Ein zweiter Chat mit demselben globalen Store darf die Freigabe nicht erben.

`POST /api/chat-graph/stream` enthält zusätzlich zu Nachrichten und den sonstigen Chatfeldern folgende Angaben.

```json
{
  "threadId": "thread-7",
  "clientTools": ["browser_action"],
  "computerUse": {
    "version": 1,
    "runId": "run-4",
    "targets": [{ "id": "calendar", "kind": "browser", "actions": ["observe", "click"] }]
  }
}
```

Serverseitig die Schnittmenge aus freigeschalteten Adaptern, gemeldeten Tools und Zielaktionen anbieten. Fehlt bei einem ausdrücklich angeforderten Computerauftrag ein passender Adapter, meldet der Chat die fehlende Verbindung. Die lokale Prüfung bleibt bei jedem Schritt verbindlich.

### 2. Einen Schritt ausführen

Nach dem ersten `observe` kennt das Modell die Momentaufnahme `s1` und das darin enthaltene Element `e3`. Der Server speichert die Pause und sendet dieses SSE-Ereignis vom Typ `interrupt`, gefolgt von `done` mit `interrupted: true`.

```json
{
  "interruptType": "client_tool",
  "threadId": "thread-7",
  "runId": "run-4",
  "clientToolTurnId": "pause-2",
  "toolCallId": "step-2",
  "toolName": "browser_action",
  "args": { "action": "click", "targetId": "calendar", "snapshotId": "s1", "ref": "e3" }
}
```

Die neuen Felder durch [SSEWriter](../../apps/api/routes/chat/services/sseHelpers.ts), [StreamOutcome](../../packages/chat/src/runtime/GrueneratorModelAdapter/types.ts), Parser und Executor-Kontext führen. Die drei Kennungen erfüllen verschiedene Aufgaben.

- `runId` bindet alle Schritte an dieselbe lokale Freigabe. Ein fremder oder beendeter Lauf wird lokal abgewiesen.
- `clientToolTurnId` identifiziert genau eine wartende Serverpause. Der Server erzeugt sie bereits in `clientToolLoopSuspend.ts`. Diese ID muss bis zum Resume und zurück mitgeführt werden.
- `toolCallId` ordnet die sichtbare Karte dem Schritt zu. Tauri merkt sich je Lauf die Aufruf-ID mit den geprüften Parametern. Bei gleicher ID und anderen Parametern lehnt es den Aufruf ab. Für identische Wiederholungen liefert es das bekannte Ergebnis oder wartet auf die laufende Ausführung.

### 3. Ergebnis zurückgeben

Nach dem Klick liest der Adapter die neue Überschrift. Mit `POST /api/chat-graph/resume` erhält die API das begrenzte Ergebnis. Die API vergleicht alle Kennungen mit dem gespeicherten Schritt, bevor sie das Ergebnis dem Modell als Werkzeugantwort übergibt.

```json
{
  "threadId": "thread-7",
  "runId": "run-4",
  "clientToolTurnId": "pause-2",
  "toolCallId": "step-2",
  "toolName": "browser_action",
  "result": {
    "status": "observed",
    "targetId": "calendar",
    "snapshotId": "s2",
    "elements": [{ "ref": "e6", "role": "heading", "text": "21.–27. Dezember 2026" }]
  }
}
```

`observed` bedeutet, dass eine neue Beobachtung vorliegt. Ob sie den Auftrag erfüllt, ergibt sich aus dem beobachteten Inhalt. In der Karte genügt „Kalender nach dem Klick gelesen“. Die vollständige Beobachtung wird weder als Karteninhalt noch als dauerhaftes Tool-Ergebnis gespeichert.

### 4. Bei Unterbrechungen entscheiden

| Zustand oder Ergebnis                | Nächster zulässiger Schritt                                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `observed`                           | Ziel anhand des Ausschnitts prüfen, dann abschließen oder genau eine weitere Aktion anfordern. Alte Referenzen verwerfen.         |
| `stale_target`                       | Ausschließlich neu lesen. Hat sich das gewählte Fenster, Profil oder Dokument geändert, eine neue lokale Auswahl anfordern.       |
| `needs_user`                         | Lokal pausieren und die Person übernehmen lassen. Nach „Weiter“ das Ziel neu prüfen und lesen.                                    |
| `denied`                             | Abgelehnte Aktion sperren und den erreichten Stand anzeigen.                                                                      |
| `outcome_unknown`                    | Nach einem möglicherweise ausgeführten Klick oder Schreibzugriff einmal lesen. Bleibt die Wirkung offen, an die Person übergeben. |
| `cancelled` oder abgelaufenes Budget | Lauf beenden, ausstehende Aktionen verwerfen und den letzten bestätigten Stand anzeigen.                                          |

**Zwei verschiedene Abbruchpfade** — Bei laufendem Stream den bestehenden [Stream-Abbruch](../../packages/chat/src/runtime/resumableStream.ts) nutzen. Während einer lokalen Aktion ist der SSE-Stream bereits beendet. In dieser Phase Tauri sofort sperren und für die offene Pause ein `cancelled`-Ergebnis über einen eigenen, kurz befristeten Request an `/resume` senden. Die API beendet diese Pause ohne weiteren Modellaufruf. Scheitert der Request, bleibt der lokale Lauf gesperrt und die Serverpause läuft ab. Für den Pilot eine absolute Ablaufzeit von zehn Minuten ab Start vorsehen, zusätzlich zum aktiven Budget. Auch ein Chatwechsel sperrt den lokalen Lauf, selbst wenn der Chat-Adapter den Stream nur abhängt.

**Konkurrierende Antworten** — Der [Pausenspeicher](../../apps/api/routes/chat/services/toolApprovalStateStore.ts) verwaltet den Zustand je Thread und die Sperre je Turn. Für Computeraufträge den aktuell erwarteten Turn und die Übernahme in einem atomaren Redis-Vorgang prüfen. Ersetzen oder Löschen nur bei weiterhin passender ID. So kann weder der Abschluss von `pause-2` noch ein verspäteter Stopp die nachfolgende `pause-3` entfernen. Beim Wiederverbinden darf ein wiedergegebenes SSE-Ereignis allein keine lokale Aktion starten.

## Abnahmetests

**Lokaler Nachweis am 15. Dezember 2026** — 23 Tests bestanden am Stand `9c45429edb`. Davon entfallen zehn auf die [Verträge](../../packages/contracts/src/schemas/computerUse.vitest.ts), fünf auf den [Chat-Store](../../packages/chat/src/stores/computerUseStore.vitest.ts) und acht auf den [API-Simulator](../../apps/api/routes/chat/services/agenticLoop/computerUseSimulator.vitest.ts). Der [Playwright-Test](../../apps/web/tests/e2e/computerUseSim.spec.ts) simuliert API und Desktop. Die [Rust-Tests](../../apps/desktop/src-tauri/src/computer_use.rs) verwenden einen simulierten MCP-Transport. Beide wurden bei dieser Bestandsaufnahme nur im Quelltext geprüft.

- **K1–K3** sind teilweise simuliert. Ausstehend sind der echte Wochenwechsel, die Gegenprobe im Browser und ein verspätetes Ergebnis bei bereits wartender Folgepause.
- **K4–K6** brauchen den Abbruch während der Aktion, den Wechsel in einen zweiten Chat und die Prüfung des gesamten Datenwegs einschließlich Karten, Redis und Tracing.
- **K7–K8** brauchen zwei reale Fenster, einen Fokuswechsel und den kombinierten Auftrag mit mehr als drei Runden im Chat.

Für automatisierte Tests eine kontrollierte Kalenderseite mit festem Datum, zwei Wochenansichten, Klickzähler und optional verzögerter Aktualisierung verwenden. Alle Namen und Termine sind synthetisch. Einen Durchlauf mit echtem Chrome und Modell zusätzlich getrennt protokollieren.

| Test                   | Auslöser                                                                                                                                     | Erwartetes, prüfbares Ergebnis                                                                                                                          |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| K1 · Normalfall        | Testkalender zeigt den 14.–20. Dezember. Der Auftrag fordert die nächste Woche an.                                                           | Genau ein Klick, neue Überschrift 21.–27. Dezember, eine abgeschlossene Nachricht.                                                                      |
| K2 · Wirkung unbekannt | Testseite ignoriert den Klick oder trennt die Verbindung nach der Änderung.                                                                  | Höchstens ein Klick. Eine Kontrolllesung bestätigt die Änderung oder die Antwort meldet die Unsicherheit.                                               |
| K3 · Wiederholung      | Identischen Interrupt doppelt zustellen. Danach das Ergebnis von Pause 2 erneut senden, während Pause 3 wartet.                              | Eine lokale Ausführung. Pause 3 bleibt gültig und kann regulär fortgesetzt werden.                                                                      |
| K4 · Stopp             | Vor dem Klick, während einer verzögerten Antwort und während einer Bestätigung abbrechen.                                                    | Keine weitere Aktion startet. Bereits begonnene Aktionen werden als bestätigt oder ungeklärt ausgewiesen. Nach Reload erfolgt kein weiterer Klick.      |
| K5 · Grenzen           | Zweiten Chat öffnen, Ziel wechseln oder auf der Testseite „Öffne ein anderes Profil“ anzeigen.                                               | Der zweite Chat erhält keine Computer-Tools. Kein fremder Tab wird gelesen. Seitentext erweitert keine Freigabe.                                        |
| K6 · Datenfluss        | Einen eindeutigen Prüfwert in ein geschütztes Feld und einen zweiten in die freigegebene Überschrift schreiben.                              | Erster Wert fehlt bereits im Resume. Der zweite erreicht das Modell, fehlt aber in Rohlogs, Traces und gespeicherten Werkzeugkarten.                    |
| K7 · Schreiben         | Zwei Dokumentfenster mit gleichlautendem Titel öffnen. Nach Auswahl des zweiten Fensters den Fokus wechseln.                                 | Nur das bestätigte Fenster kann geändert werden. Bei unklarer Zuordnung bleibt der Inhalt beider Fenster erhalten.                                      |
| K8 · Mehrere Runden    | Kalender lesen, Woche wechseln, Termine lesen, Dokument prüfen, Text eintragen und kontrollieren. Danach mit erschöpftem Budget wiederholen. | Der reguläre Lauf übersteht mehr als drei Runden. Genau drei Termine stehen einmal im Dokument. Bei ausgeschöpftem Budget startet kein weiterer Aufruf. |
