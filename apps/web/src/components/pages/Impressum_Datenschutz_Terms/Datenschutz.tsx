import { SCHEDULE_POLL_COPY } from '@gruenerator/contracts';

/**
 * Grundlage ist die kanzleifinale Fassung (datenschutz frankfurt · Schönberger &
 * Dielmann, 09.07.2026). Abweichend davon ist die Liste der Auftragsverarbeiter
 * an den tatsächlichen Stand des Codes angeglichen — sie benannte IONOS, das
 * hier seit Längerem nicht mehr angebunden ist („the IONOS backend is retired",
 * `routes/flux/imaginePure.ts`), und nannte Scaleway, GreenPT und Langfuse
 * nicht, über die tatsächlich Daten laufen. Ein fehlender Auftragsverarbeiter
 * ist der schwerere Fehler von beiden, deshalb die Korrektur vor der nächsten
 * Kanzleirunde.
 *
 * Die Formulierung zur Anbieterwahl („von Dir je Anfrage gewählt") war ebenfalls
 * falsch — sie trifft nur auf den Chat zu, sonst routet die Lane-Tabelle
 * (`AI_LANES` in `services/ai/lanes.ts`) nach Anfragetyp. Der zweite Ort mit
 * freier Modellwahl war der Playground; er ist entfernt, deshalb nennt der
 * Absatz ihn nicht.
 * Der Absatz steht jetzt in der Nachbesserung der Kanzlei
 * (Rückmeldung vom 11.08.2026), die die Zuordnung funktionsabhängig offenlegt,
 * wie Art. 13 DSGVO es für bestimmbare Empfänger verlangt. Einzige Abweichung
 * davon ist die Anbieterliste: die Kanzlei führt dort weiterhin IONOS, das hier
 * nicht mehr angebunden ist, und kennt GreenPT und Scaleway noch nicht.
 *
 * Firmierungen und Anschriften stammen aus den Rechtsseiten der Anbieter selbst
 * (Scaleway: mentions-legales; GreenPT: docs.greenpt.ai/privacy/terms), nicht
 * aus Firmendatenbanken.
 *
 * Wer hier etwas ändert, prüft zuerst den Code: `ProviderName` in
 * `services/ai/providers.ts`, `TRANSCRIPTION_CHAIN` in
 * `services/transcription/providerPolicy.ts` und — für die Sprachausgabe —
 * `services/voice/ttsService.ts` sind die Quelle der Wahrheit darüber, wohin
 * Eingaben tatsächlich gehen.
 *
 * KugelAudio kam am 02.09.2026 für die Sprachausgabe hinzu und ersetzte Mistral
 * Speech vollständig. Firmierung und Anschrift stammen aus dem Impressum des
 * Anbieters, die Zusagen zu Speicherung und Training aus seinem Trust Center
 * (Stand 10.08.2026) und dem EU-AVV vom 19.08.2026. Polen steht seitdem in der
 * Länderliste: KugelAudio führt Scaleway mit den Standorten FR/NL/PL als
 * Unterauftragnehmer.
 *
 * Am 23.09.2026 an den Code angeglichen (#3517): Cortecs fehlte, obwohl es seit
 * August die meisten Antworten schreibt (`GEMMA_31B_PRIMARY` in
 * `services/ai/gemmaHosts.ts`); Scaleway rechnet Mistral Medium 3.5 nur noch
 * hinter `SCALEWAY_MISTRAL_ROUTING` (Standard aus); Regolo/Seeweb ist seit
 * 30.09.2026 aus dem Produkt entfernt und deshalb auch hier gestrichen; die selbst gehosteten
 * Modelle sind seit 29.08.2026 stillgelegt
 * (`services/ai/litellmRetired.ts`). Die DOCX-Fassung liest diese Datei
 * (`apps/api/scripts/generate-legal-docx.mjs`), und
 * `scripts/check-privacy-subprocessors.mjs` bricht ab, wenn ein Host aus
 * `documentation/src/generated/models.json` hier keine Zeile hat.
 *
 * Am 30.09.2026 um die Fehlerberichte der Mobile-App ergänzt: welche Felder
 * gesendet und welche abgeschaltet sind, steht in
 * `apps/mobile/services/errorReporting.ts`. Ebenso um den eigenen
 * Update-Server (`services/ota/`, `apps/mobile/app.config.js`); Apps bis 1.5.4
 * fragen noch bei Expo in den USA — offen in #3904.
 *
 * Am 09.11.2026 um die Push-Mitteilungen der App ergänzt (Opt-in, Zustellung
 * direkt über APNs/FCM, Inhalt je Gerät verschlüsselt): was Apple und Google
 * sehen, steht in `apps/api/services/push/` (Kopfkommentare der Sender und
 * `pushCrypto.ts`), die Gerätezeile in `push_devices`.
 *
 * Am 21.12.2026 korrigiert (#6820): Apple Inc. ist NICHT nach dem DPF
 * zertifiziert (Teilnehmerliste geprüft, Google LLC schon), und der
 * Apple-Entwicklervertrag bietet für APNs weder Auftragsverarbeitungs- noch
 * Standardvertragsklauseln (die gibt es dort nur für iCloud, Anlage 4 Ziff. 3.6).
 * Grundlage für Apple ist deshalb Art. 49 Abs. 1 lit. a, zusammen mit Art. 9
 * Abs. 2 lit. a eingeholt im Dialog vor dem Einschalten
 * (`apps/mobile/components/settings/PushSettingsSection.tsx`). Der Text dort
 * und der hier müssen zusammen geändert werden.
 *
 * Am 27.12.2026 um den Kalender im Bereich „Termine“ ergänzt (eigene Termine,
 * abonnierte Kalender, Link zum Abonnieren, Kalender im Chat und über MCP):
 * was gelesen und weitergegeben wird, steht in `apps/api/services/calendar/`
 * und `routes/chat/agents/meetingTools.ts`; was Langfuse bei solchen Chats
 * nicht mehr bekommt, in `routes/chat/services/privateTurn.ts`. Dazu
 * Erinnerungen und Meldungen an Projekte (`services/calendar/events/`), der
 * Abgleich beim Antworten auf eine Terminumfrage (`services/schedulePolls/`) und die
 * Termine im Tagesbriefing (`services/friends/assistenz/`).
 *
 * Am 01.01.2027 um Groala und Soli ergänzt, die seitdem allen offenstehen. Was
 * sie lesen, steht in `services/friends/assistenz/inputs.ts` und
 * `services/friends/social/composeSocial.ts`; was gespeichert wird, in den
 * Tabellen `friend_prefs`, `friend_runs`, `friend_signals`, `friend_sharepics`
 * und `user_social_*`.
 *
 * Am 02.01.2027 um aufgenommene Meetings ergänzt: Ablauf und Fristen stehen in
 * `services/meetings/` (`meetingWorker.ts`, `meetingAudio.ts`, `meetingAccess.ts`),
 * die Aufnahme im Browser in `features/meetings/recorder/`. Von der Kanzlei noch
 * nicht geprüft.
 */

const Datenschutz = () => {
  return (
    <div className="page-container">
      <h1>Datenschutzerklärung</h1>
      <p>Stand: 2. Januar 2027</p>

      <h2>Einleitung</h2>
      <p>
        Wir freuen uns über Dein Interesse am GRÜNERATOR. Der Schutz Deiner personenbezogenen Daten
        und die Wahrung Deiner Privatsphäre haben für uns einen hohen Stellenwert. Gerade weil über
        den GRÜNERATOR politische Inhalte erstellt werden, ist uns bewusst, dass ein
        vertrauensvoller und datensparsamer Umgang mit Deinen Eingaben die Grundlage unseres
        Angebots ist.
      </p>
      <p>
        Mit dieser Datenschutzerklärung informieren wir Dich umfassend, transparent und in
        verständlicher Form darüber, welche personenbezogenen Daten (nachfolgend „Daten") wir im
        Zusammenhang mit dem Besuch unserer Website und der Nutzung des GRÜNERATOR verarbeiten, zu
        welchen Zwecken und auf welcher Rechtsgrundlage dies geschieht und welche Rechte Dir als
        betroffener Person zustehen. Der GRÜNERATOR ist eine KI-gestützte
        Content-Erstellungsplattform; wir verarbeiten grundsätzlich nur die Inhalte, die Du aktiv in
        die Eingabefelder eingibst.
      </p>

      <h2>Verantwortlicher</h2>
      <p>Verantwortlicher im Sinne der Datenschutz-Grundverordnung (DSGVO) ist:</p>
      <p>
        Moritz Wächter (GRÜNERATOR)
        <br />
        Villestraße 6–8
        <br />
        53347 Alfter
        <br />
        Deutschland
      </p>
      <p>
        E-Mail: <a href="mailto:info@moritz-waechter.de">info@moritz-waechter.de</a>
        <br />
        Website: <a href="https://gruenerator.eu">https://gruenerator.eu</a>
      </p>
      <p>
        Der GRÜNERATOR wird in technischer Zusammenarbeit mit der verdigado eG bereitgestellt, die
        als Auftragsverarbeiter Teile der Infrastruktur betreibt.
      </p>

      <h2>Kategorien der verarbeiteten Daten</h2>
      <p>Wir unterteilen die von uns verarbeiteten Daten in folgende Kategorien:</p>
      <ul>
        <li>
          <strong>Bestands- und Anmeldedaten:</strong> z. B. Name und Login-Daten des über den
          zentralen Anmeldedienst (Keycloak) verwalteten Benutzerkontos.
        </li>
        <li>
          <strong>Inhaltsdaten (Deine Eingaben):</strong> Texte, Prompts und sonstige Inhalte, die
          Du in die Plattform eingibst, sowie die in ein Notebook eingelesenen Dokumente.
        </li>
        <li>
          <strong>Hochgeladene Medien:</strong> Bilder zur Bearbeitung sowie Audio- und
          Videoaufnahmen zur Transkription.
        </li>
        <li>
          <strong>Kommunikations- und Sprachdaten:</strong> Audiostream bei Nutzung des
          Echtzeit-Sprachdialogs.
        </li>
        <li>
          <strong>Metadaten und technische Nutzungsdaten:</strong> IP-Adresse,
          Geräte-/Browserangaben, Zeitstempel, Session- und Protokolldaten.
        </li>
        <li>
          <strong>Besondere Kategorien personenbezogener Daten (Art. 9 DSGVO):</strong> Insbesondere
          können sich aus Deinen Eingaben politische Meinungen ergeben. Ob und welche solcher
          Inhalte verarbeitet werden, liegt vollständig in Deiner Entscheidung.
        </li>
      </ul>

      <h2>Kategorien der betroffenen Personen</h2>
      <ul>
        <li>Nutzer*innen des GRÜNERATOR.</li>
        <li>Besucher*innen unserer Website.</li>
      </ul>

      <h2>Zwecke, zu deren Verfolgung die Verarbeitung erfolgt</h2>
      <ul>
        <li>
          Bereitstellung der Website und des GRÜNERATOR sowie seiner Funktionen (Textgenerierung,
          Bildbearbeitung, Transkription, Notebooks, Web-Recherche, Sprachverarbeitung).
        </li>
        <li>Verwaltung des Benutzerkontos und Authentifizierung.</li>
        <li>
          Sicherheit und Stabilität der technischen Infrastruktur, Missbrauchsabwehr und
          Fehleranalyse.
        </li>
        <li>Kommunikation und Bearbeitung von Anfragen.</li>
        <li>Statistische Reichweitenmessung (nur nach Einwilligung).</li>
        <li>
          Qualitätskontrolle und Verbesserung der Sharepic-Erstellung (nur nach Einwilligung).
        </li>
      </ul>

      <h2>Übersicht und Erklärung der Rechtsgrundlagen</h2>
      <p>
        Im Folgenden informieren wir Dich über die Rechtsgrundlagen der DSGVO, auf deren Basis wir
        Daten verarbeiten. Zusätzlich können nationale Regelungen Deines Wohn- bzw.
        Aufenthaltslandes gelten.
      </p>
      <ul>
        <li>
          <strong>
            Vertragserfüllung und vorvertragliche Maßnahmen (Art. 6 Abs. 1 lit. b DSGVO):
          </strong>{' '}
          Verarbeitung zur Bereitstellung des Nutzungsverhältnisses und der Funktionen.
        </li>
        <li>
          <strong>Berechtigte Interessen (Art. 6 Abs. 1 lit. f DSGVO):</strong> insbesondere
          IT-Sicherheit, Missbrauchsabwehr, Stabilität und Fehleranalyse.
        </li>
        <li>
          <strong>Einwilligung (Art. 6 Abs. 1 lit. a DSGVO):</strong> z. B. Reichweitenmessung,
          Echtzeit-Sprachdialog sowie – soweit einschlägig – die Verarbeitung besonderer Kategorien.
        </li>
        <li>
          <strong>Verarbeitung besonderer Kategorien (Art. 9 Abs. 2 lit. a DSGVO):</strong>{' '}
          ausdrückliche Einwilligung, soweit Deine Eingaben besondere Kategorien (z. B. politische
          Meinungen) enthalten.
        </li>
        <li>
          <strong>Speicherung/Zugriff auf Endgeräte (§ 25 Abs. 1, Abs. 2 Nr. 2 TDDDG):</strong>{' '}
          technisch notwendige Speicherung ohne Einwilligung; einwilligungsbedürftige Speicherung
          nur mit Deiner Zustimmung.
        </li>
      </ul>

      <h2>Sicherheitsmaßnahmen</h2>
      <p>
        Wir treffen nach Maßgabe des Art. 32 DSGVO unter Berücksichtigung des Stands der Technik,
        der Implementierungskosten sowie der Art, des Umfangs, der Umstände und der Zwecke der
        Verarbeitung geeignete technische und organisatorische Maßnahmen, um ein dem Risiko
        angemessenes Schutzniveau zu gewährleisten. Dazu zählen insbesondere die verschlüsselte
        Übertragung der Daten mittels SSL/TLS (mind. Version 1.2), die verschlüsselte Speicherung
        ruhender Daten, Zugriffsbeschränkungen nach dem Need-to-know-Prinzip,
        Zwei-Faktor-Authentifizierung für administrative Zugänge sowie Datenschutz durch
        Technikgestaltung und datenschutzfreundliche Voreinstellungen (Art. 25 DSGVO).
      </p>

      <h2>Übermittlung und Offenbarung von personenbezogenen Daten gegenüber Dritten</h2>
      <p>
        Im Rahmen der Bereitstellung des GRÜNERATOR setzen wir spezialisierte technische
        Dienstleister ein, die für uns als Auftragsverarbeiter nach Art. 28 DSGVO tätig werden. Mit
        allen Auftragsverarbeitern bestehen entsprechende Verträge; eine Nutzung Deiner Daten zu
        Trainings- oder Modellentwicklungszwecken ist vertraglich ausgeschlossen bzw. per Opt-out
        deaktiviert. Eine Weitergabe an sonstige Dritte erfolgt nur, wenn Du eingewilligt hast, dies
        gesetzlich vorgeschrieben ist oder es zur Geltendmachung, Ausübung oder Verteidigung von
        Rechtsansprüchen erforderlich ist.
      </p>

      <p>
        <strong>Übersicht der eingesetzten Auftragsverarbeiter:</strong>
      </p>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- ein rollender Bereich muss per Tastatur erreichbar sein (axe scrollable-region-focusable) */}
      <div className="table-scroll" role="region" aria-label="Auftragsverarbeiter" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Dienstleister</th>
              <th>Sitz / Verarbeitungsort</th>
              <th>Leistung</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Hetzner Online GmbH</td>
              <td>Deutschland (EU)</td>
              <td>Hosting der Webanwendung und Server (ISO 27001)</td>
            </tr>
            <tr>
              <td>verdigado eG</td>
              <td>Deutschland / Finnland (EU)</td>
              <td>
                Kerninfrastruktur, Datenbank (PostgreSQL), Keycloak-Authentifizierung, Redis,
                Vektorsuche (Qdrant, pseudonymisiert), kollaboratives Schreiben (Etherpad, Pad-IDs
                ohne Personenbezug)
              </td>
            </tr>
            <tr>
              <td>Mistral AI</td>
              <td>Frankreich (EU)</td>
              <td>KI-Text- und Sprachverarbeitung (Textmodelle, Voxtral-Spracherkennung)</td>
            </tr>
            <tr>
              <td>KugelAudio GmbH</td>
              <td>Deutschland (Sitz), EU (Verarbeitung)</td>
              <td>
                Sprachausgabe (Vorlesen von Antworten, Echtzeit-Sprachdialog); keine dauerhafte
                Speicherung der Inhalte, kein KI-Training
              </td>
            </tr>
            <tr>
              <td>Scaleway SAS</td>
              <td>Frankreich (EU)</td>
              <td>
                Rechenleistung für KI-Textmodelle (Gemma 4) – derzeit nur ausnahmsweise, etwa wenn
                Cortecs eine Anfrage an Scaleway vermittelt
              </td>
            </tr>
            <tr>
              <td>GreenPT BV</td>
              <td>Niederlande (Sitz), Frankreich (Verarbeitung, EU)</td>
              <td>
                KI-Textmodelle, Ersatz-Websuche, Abruf einzelner Webseiten, Reranking von
                Suchergebnissen sowie Audio-/Videotranskription (keine dauerhafte Speicherung)
              </td>
            </tr>
            <tr>
              <td>Cortecs GmbH</td>
              <td>Österreich (Sitz), EU/EWR (Verarbeitung)</td>
              <td>
                Vermittlung von KI-Textmodellen (u. a. Gemma 4, Mistral Small) ausschließlich an
                Rechenzentrumsbetreiber, die in der EU bzw. im EWR ansässig sind und Eingaben nicht
                speichern (Zero Data Retention)
              </td>
            </tr>
            <tr>
              <td>DeepL SE</td>
              <td>Deutschland (EU)</td>
              <td>
                Maschinelle Übersetzung von Texten und Dokumenten – nur, wenn Du den Übersetzer oder
                das Übersetzungs-Werkzeug im Chat nutzt; Dokumente werden nach dem Abruf bei DeepL
                gelöscht
              </td>
            </tr>
            <tr>
              <td>
                <a href="https://melious.ai/de/legal/dpa" target="_blank" rel="noopener noreferrer">
                  Melious AI GmbH
                </a>
              </td>
              <td>Deutschland (EU)</td>
              <td>
                KI-Textmodelle, Bildgenerierung (FLUX.2 [klein]) sowie das Ausrechnen von Tabellen
                in der App;{' '}
                <a href="https://melious.ai/de/legal/dpa" target="_blank" rel="noopener noreferrer">
                  Auftragsverarbeitungsvertrag
                </a>
              </td>
            </tr>
            <tr>
              <td>Black Forest Labs</td>
              <td>
                EU (EU-API api.eu.bfl.ai); ist diese nicht erreichbar, globale API api.bfl.ai
                (Verarbeitung auch in den USA möglich)
              </td>
              <td>Bildgenerierung (FLUX)</td>
            </tr>
            <tr>
              <td>European Perspective SAS (Staan)</td>
              <td>Frankreich (EU, Hosting bei OVH)</td>
              <td>Websuche (Suchanfragen; Speicherung 25 Monate)</td>
            </tr>
            <tr>
              <td>GlitchTip (selbst gehostet)</td>
              <td>EU</td>
              <td>Fehler- und Anwendungsmonitoring</td>
            </tr>
            <tr>
              <td>xprem (selbst gehostet)</td>
              <td>EU</td>
              <td>Updates der GRÜNERATOR-App</td>
            </tr>
            <tr>
              <td>Langfuse (selbst gehostet)</td>
              <td>Deutschland (EU)</td>
              <td>Qualitätssicherung und Fehleranalyse der KI-Chat-Funktion</td>
            </tr>
          </tbody>
        </table>
      </div>

      <p>
        <strong>Ladungsfähige Anschriften:</strong> Hetzner Online GmbH, Industriestr. 25, 91710
        Gunzenhausen, Deutschland · verdigado eG, Heilig-Kreuz-Straße 16, 86609 Donauwörth,
        Deutschland · Mistral AI, 15 rue des Halles, 75001 Paris, Frankreich · Scaleway SAS, 8 rue
        de la Ville-l&apos;Évêque, 75008 Paris, Frankreich (RCS Paris 433 115 904) · GreenPT BV,
        Plompetorengracht 4, 3512 CC Utrecht, Niederlande (KvK 97084360) · Cortecs GmbH,
        Althanstraße 4, 1090 Wien, Österreich (FN 560802i) · KugelAudio GmbH, Rosenthaler Str. 36,
        10178 Berlin, Deutschland (Amtsgericht Charlottenburg, HRB 277989 B) · Melious AI GmbH,
        Universität des Saarlandes, Campus Starterzentrum, Geb. A1.2, 66123 Saarbrücken, Deutschland
        · European Perspective SAS (Staan), 42 avenue de la Porte de Clichy, 75017 Paris, Frankreich
        (RCS Paris 928 439 785).
      </p>

      <p>
        <strong>Gemeinsame Grundsätze aller Dienstleister:</strong> Verarbeitung ausschließlich in
        der EU, Auftragsverarbeitungsverträge nach Art. 28 DSGVO, kein KI-Training mit Deinen Daten,
        kurze Speicherfristen (bei den KI-Dienstleistern in der Regel maximal 30 Tage zur
        Missbrauchserkennung).
      </p>

      <h2>Datenverarbeitung in Drittländern</h2>
      <p>
        Die Verarbeitung Deiner Daten findet grundsätzlich auf dem Gebiet der Europäischen Union
        bzw. des Europäischen Wirtschaftsraums statt (insbesondere Deutschland, Frankreich,
        Finnland, Italien, Luxemburg, die Niederlande, Österreich, Polen und Schweden). Eine
        Übermittlung personenbezogener Daten in Drittländer außerhalb der EU/des EWR findet nicht
        statt, mit zwei Ausnahmen: Ist der EU-Endpunkt von Black Forest Labs (api.eu.bfl.ai) nicht
        erreichbar, senden wir Bildanfragen an dessen globalen Endpunkt (api.bfl.ai), der auch
        Rechenzentren in den USA nutzt. Das geschieht nur, solange der EU-Endpunkt gar nicht
        antwortet. Und schaltest Du in der GRÜNERATOR-App Push-Mitteilungen ein, stellen Apple bzw.
        Google (USA) sie zu, mit verschlüsseltem Inhalt (siehe „Push-Mitteilungen der
        GRÜNERATOR-App“; für Apple nur mit Deiner ausdrücklichen Einwilligung nach Art. 49 Abs. 1
        lit. a DSGVO). Sollte künftig ausnahmsweise eine weitere Drittlandübermittlung erfolgen,
        geschieht dies nur auf Grundlage eines Angemessenheitsbeschlusses (Art. 45 DSGVO) oder
        geeigneter Garantien wie der EU-Standardvertragsklauseln (Art. 46 DSGVO); wir informieren
        Dich hierüber gesondert.
      </p>

      <h2>Allgemeiner Hinweis zur Löschung von Daten</h2>
      <p>
        Wir löschen personenbezogene Daten, sobald die zugrunde liegende Einwilligung widerrufen
        wird oder keine sonstige Rechtsgrundlage mehr besteht, insbesondere wenn der
        Verarbeitungszweck entfällt. Werden Daten aus gesetzlichen Gründen (z. B. handels- oder
        steuerrechtliche Aufbewahrungspflichten: 10 Jahre für Buchungsbelege und Rechnungen gemäß §
        147 AO, § 257 HGB; 6 Jahre für Geschäftsbriefe; 3 Jahre für Daten zur Geltendmachung oder
        Abwehr vertraglicher Ansprüche gemäß §§ 195, 199 BGB) weiter benötigt, beschränken wir die
        Verarbeitung entsprechend. Nach Beendigung der Nutzung werden Deine Daten für weitere 30
        Tage aufbewahrt und anschließend gelöscht, soweit keine gesetzliche Aufbewahrungspflicht
        entgegensteht. Inhalte, die Du selbst löschst, liegen zunächst 30 Tage im Papierkorb, wo Du
        sie wiederherstellen oder vorzeitig endgültig löschen kannst, und werden danach endgültig
        gelöscht.
      </p>

      <p>
        <strong>Übersicht der wichtigsten Speicherfristen:</strong>
      </p>
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- ein rollender Bereich muss per Tastatur erreichbar sein (axe scrollable-region-focusable) */}
      <div className="table-scroll" role="region" aria-label="Speicherfristen" tabIndex={0}>
        <table>
          <thead>
            <tr>
              <th>Datenart</th>
              <th>Speicherdauer</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Sitzungsdaten (Redis)</td>
              <td>bis Sitzungsende, max. 24 Stunden</td>
            </tr>
            <tr>
              <td>Benutzerprofile</td>
              <td>bis zur Löschung durch die Nutzer*in</td>
            </tr>
            <tr>
              <td>Erinnerungen (Gedächtnis)</td>
              <td>bis zur Löschung durch die Nutzer*in, spätestens mit dem Konto</td>
            </tr>
            <tr>
              <td>Groala und Soli: Einstellungen, tägliche Läufe, Reaktionen, eigene Posts</td>
              <td>bis zur Löschung des Kontos; eigene Posts kannst Du vorher selbst löschen</td>
            </tr>
            <tr>
              <td>Meetings: Tonaufnahme</td>
              <td>bis Du die Auswertung übernimmst, höchstens 7 Tage</td>
            </tr>
            <tr>
              <td>Meetings: Transkript, Auswertung und Fragen dazu</td>
              <td>
                bis zur Löschung durch die Nutzer*in (gelöschte Meetings liegen zunächst im
                Papierkorb), spätestens mit dem Konto
              </td>
            </tr>
            <tr>
              <td>Eigene Termine und Kalender</td>
              <td>
                bis zur Löschung durch die Nutzer*in (gelöschte Termine liegen zunächst im
                Papierkorb), spätestens mit dem Konto
              </td>
            </tr>
            <tr>
              <td>Abonnierte und importierte Kalender</td>
              <td>
                Adresse bzw. Datei bis zum Entfernen, spätestens mit dem Konto; abgerufene Inhalte
                höchstens 15 Minuten
              </td>
            </tr>
            <tr>
              <td>Temporärer Chat</td>
              <td>
                24 Stunden nach der letzten Nachricht; wenn Du ihn behältst, wie jeder andere Chat
              </td>
            </tr>
            <tr>
              <td>KI-Anfragen bei KI-Dienstleistern</td>
              <td>max. 30 Tage (Missbrauchserkennung)</td>
            </tr>
            <tr>
              <td>Audio-/Videotranskription (Voxtral, GreenPT)</td>
              <td>keine dauerhafte Speicherung – Verarbeitung nur im Arbeitsspeicher</td>
            </tr>
            <tr>
              <td>KI-Chat-Protokolle (Langfuse, Qualitätssicherung)</td>
              <td>30 Tage</td>
            </tr>
            <tr>
              <td>Sharepics zur Qualitätskontrolle (nur nach Einwilligung)</td>
              <td>90 Tage, früher bei Löschung des Sharepics oder Widerruf</td>
            </tr>
            <tr>
              <td>Echtzeit-Sprachdialog (Mikrofon-/TTS-Stream)</td>
              <td>Live-Stream ohne Persistierung</td>
            </tr>
            <tr>
              <td>Fehlerberichte, Leistungsdaten und Server-Warnungen (GlitchTip)</td>
              <td>90 Tage</td>
            </tr>
            <tr>
              <td>Reichweitenmessung (Umami)</td>
              <td>13 Monate</td>
            </tr>
            <tr>
              <td>Server-Logs</td>
              <td>7 Tage</td>
            </tr>
          </tbody>
        </table>
      </div>

      <h2>Verarbeitungen im Einzelnen</h2>

      <h3>Bereitstellung der Website und Server-Logfiles</h3>
      <p>
        Beim Aufruf der Website verarbeiten wir die technisch erforderlichen Daten (u. a.
        IP-Adresse, Zeitpunkt, angefragte Ressource, Browsertyp), um die Auslieferung der Website zu
        ermöglichen und ihre Stabilität und Sicherheit zu gewährleisten. Rechtsgrundlage ist Art. 6
        Abs. 1 lit. f DSGVO. Die Logfiles werden nach 7 Tagen gelöscht. Das Hosting erfolgt durch
        die Hetzner Online GmbH (Deutschland) als Auftragsverarbeiter.
      </p>

      <h3>Registrierung und Benutzerkonto</h3>
      <p>
        Die Nutzung setzt eine Registrierung über den zentralen Anmeldedienst (Keycloak) der
        verdigado eG voraus. Wir verarbeiten die dabei angegebenen Bestands- und Anmeldedaten zur
        Bereitstellung und Verwaltung des Kontos. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO. Du
        kannst Dein Konto jederzeit löschen. Die Bereitstellung Deiner Daten ist weder gesetzlich
        noch vertraglich vorgeschrieben; ohne die für die Registrierung erforderlichen Angaben kann
        das Benutzerkonto und damit der GRÜNERATOR jedoch nicht genutzt werden.
      </p>

      <h3 id="ki-textgenerierung">KI-Textgenerierung und Chat</h3>
      <p>
        Die von Dir eingegebenen Texte werden zur Bearbeitung an KI-Dienstleister mit Verarbeitung
        in der EU weitergeleitet (Mistral AI/FR, Cortecs/AT mit Verarbeitung bei
        Rechenzentrumsbetreibern in der EU, Melious/DE, GreenPT/NL mit Verarbeitung in FR). Welcher
        Dienstleister eingesetzt wird, richtet sich nach der genutzten Funktion: Im Chat kannst Du
        das Modell selbst wählen; voreingestellt ist „Automatisch“, bei dieser Einstellung wählt die
        Plattform den Dienstleister anhand von Funktion und Verfügbarkeit. Bei allen übrigen
        Funktionen (u. a. Anträge, Reden, Sharepic-Texte, Notebooks, Präsentationen) ist der
        Dienstleister je Funktionstyp fest vorgegeben. Cortecs vermittelt Anfragen ausschließlich an
        Rechenzentrumsbetreiber, die in der EU bzw. im EWR ansässig sind und Eingaben nicht
        speichern; welcher Betreiber eine Anfrage bearbeitet hat, teilt Cortecs bei jeder Antwort
        mit, und wir prüfen es nach. Eine Nutzung Deiner Eingaben zum Training der KI findet nicht
        statt. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO; enthalten Deine Eingaben besondere
        Kategorien (z. B. politische Meinungen), stützt sich deren Verarbeitung auf Art. 9 Abs. 2
        lit. a DSGVO (Deine ausdrückliche Einwilligung, die wir vor der ersten Nutzung der
        KI-Funktionen gesondert einholen).
      </p>

      <h3 id="gedaechtnis">Gedächtnis (Erinnerungen)</h3>
      <p>
        Der GRÜNERATOR kann sich Angaben über Dich und Deine Arbeitsweise merken, damit Du sie nicht
        in jedem Chat wiederholen musst. Eine Erinnerung ist ein kurzer Satz, etwa Deine Funktion
        oder die gewünschte Anrede. Sie entsteht, wenn Du es im Chat ausdrücklich verlangst („Merk
        dir …“), wenn Du sie in den Einstellungen selbst einträgst oder wenn Du Erinnerungen
        importierst. Beim Import aus eingefügtem Text zerlegt ein KI-Modell eines der unter{' '}
        <a href="#ki-textgenerierung">KI-Textgenerierung und Chat</a> genannten Dienstleister den
        Text in einzelne Einträge; gespeichert wird erst, was Du in der Vorschau bestätigst.
      </p>
      <p>
        Die Erinnerungen liegen in unserer Datenbank und, für die Suche nach passenden Einträgen, in
        unserem Suchindex bei unseren oben genannten Hosting-Dienstleistern in der EU. Für den
        Suchindex wird der Text einer Erinnerung an Mistral AI übermittelt und dort in einen
        Zahlenvektor umgerechnet. Passende Erinnerungen werden Deinen Anfragen im Chat und in
        Notebooks beigefügt und dabei an den jeweils eingesetzten KI-Dienstleister übermittelt.
        Erinnerungen, die Du in einem Projekt anlegst, gelten nur in Deinen Chats dieses Projekts;
        andere Mitglieder sehen sie nicht, und wenn Du das Projekt verlässt, werden sie gelöscht.
      </p>
      <p>
        Zusätzlich liest ein KI-Modell in regelmäßigen Abständen, was Du selbst in den Chat
        geschrieben hast, und legt Dauerhaftes über Dich als Erinnerung an. Diese Funktion („Von
        selbst merken“) ist bei neu angelegten Konten eingeschaltet. Gab es Dein Konto schon, bevor
        wir diese Voreinstellung eingeführt haben, bleibt Deine Einstellung unverändert: Die
        Funktion ist dann nur an, wenn Du sie selbst eingeschaltet hast. Du kannst sie jederzeit
        unter Einstellungen → Erinnerungen ein- oder ausschalten. Hat das Modell etwas angelegt oder
        geändert, steht unter der Antwort im Chat der Hinweis „Gedächtnis aktualisiert“. Anhänge,
        eingefügte längere Texte und Suchergebnisse liest das Modell dafür nicht; in temporären
        Chats, in geteilten Chats und in der App findet keine solche Durchsicht statt. Das Modell
        ist angewiesen, keine Angaben über andere Personen, keine Angaben zu Gesundheit, Religion
        oder Weltanschauung, sexueller Orientierung, Herkunft, Gewerkschaftszugehörigkeit und
        Finanzen sowie keine Zugangsdaten zu speichern. Technisch ausschließen lässt sich ein
        solcher Eintrag nicht; Du erkennst automatisch angelegte Erinnerungen in den Einstellungen
        an der Kennzeichnung „Automatisch“.
      </p>
      <p>
        Unter Einstellungen → Erinnerungen siehst Du alle Einträge, kannst sie ändern, einzeln
        löschen und exportieren; gelöschte Erinnerungen werden sofort und endgültig entfernt. Dort
        schaltest Du auch das Gedächtnis insgesamt oder nur „Von selbst merken“ ab. Mit der Löschung
        Deines Kontos werden alle Erinnerungen gelöscht. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b
        DSGVO; enthält eine Erinnerung besondere Kategorien personenbezogener Daten, stützt sich
        deren Verarbeitung auf Art. 9 Abs. 2 lit. a DSGVO (Deine ausdrückliche Einwilligung).
      </p>

      <h3 id="friends">Groala und Soli (Grünerator Friends)</h3>
      <p>
        Groala und Soli sind dauerhafte Chats, die sich auch von sich aus melden können. Groala
        schreibt Dir nur dann ein Tagesbriefing, wenn Du es einschaltest. Soli schaut einmal am Tag
        nach Anlässen für einen Post, sobald Du den Chat mit Soli geöffnet oder Soli eingeschaltet
        hast; mit dem Schalter „Meldet sich von selbst“ stellst Du das ab. Ohne Deine Einwilligung
        in die KI-Nutzung laufen beide nicht.
      </p>
      <p>
        <strong>Was Groala liest:</strong> Deinen Vornamen und Deine Rollen, passende Erinnerungen
        aus dem Gedächtnis, aktuelle Nachrichten und Neuigkeiten der Grünen sowie, je nach
        Einstellung, Deine offenen Karten in Boards, neue Beiträge in Deinen Projekten, Deinen
        Kalender (siehe „Kalender und eigene Termine“), Namen neuer Dateien in den Cloud-Ordnern,
        die Du auswählst, und die Titel Deiner zuletzt bearbeiteten Inhalte und Chats.
      </p>
      <p>
        <strong>Was Soli liest:</strong> öffentliche Posts grüner Accounts, Deinen Vornamen, Deine
        Rollen und Deinen Landesverband, den Chat mit Soli, passende Erinnerungen, Deine Angaben
        dazu, wofür und mit welchem Account Du postest, und, wenn der Chat mit Soli in einem Projekt
        liegt, dessen Anweisungen und Vorgaben. Deine Karten, Projektbeiträge, Dateinamen und
        Termine liest Soli nur, wenn Du das einschaltest. Importierst Du den Daten-Export Deines
        Instagram-Kontos, liest ihn Dein Browser; der GRÜNERATOR speichert daraus nur Texte, Daten
        und Kennzahlen Deiner Posts, keine Bilder und keine Nachrichten.
      </p>
      <p>
        <strong>Posts der Landesverbände:</strong> Auf der Friends-Seite und in den Notebooks der
        Landesverbände zeigen wir deren neueste öffentliche Instagram-Posts mit Text, Datum, Konto
        und Link. Dafür speichern wir auch eine verkleinerte Kopie des Vorschaubilds, höchstens 90
        Tage lang, damit Dein Browser beim Ansehen nichts von Instagram lädt. Rechtsgrundlage ist
        Art. 6 Abs. 1 lit. f DSGVO (Information über die öffentliche Arbeit der Landesverbände).
      </p>
      <p>
        Die Texte schreibt ein KI-Modell, das dafür die genannten Angaben erhält (siehe{' '}
        <a href="#ki-textgenerierung">KI-Textgenerierung und Chat</a>). Wir speichern Deine
        Einstellungen und zu jedem Tag, ob ein Friend geschrieben hat, aus welchem Anlass und was er
        Dir schon gezeigt hat, damit sich nichts wiederholt. Wir speichern auch, wann Du seine
        Nachrichten geöffnet hast, damit er aufhört zu schreiben, wenn Du länger nicht
        hineinschaust. Dazu speichern wir, wie Du auf einen Vorschlag reagierst: ob Du antwortest,
        den Text kopierst, das Sharepic bearbeitest oder herunterlädst und wie Du ihn bewertest.
        Hast Du Deinen Account angegeben, vergleicht Soli Vorschläge mit dessen öffentlichen Posts
        und merkt sich, wenn Du einen umgesetzt hast.
      </p>
      <p>
        Aus diesen Reaktionen berechnen wir, welche Art von Vorschlägen hilft. In die Vorschläge für
        andere fließen nur zusammengefasste Werte ein, zu denen mindestens fünf Personen beigetragen
        haben. Die Sharepic-Entwürfe von Soli können unsere Administrator*innen ansehen, um die
        Qualität zu prüfen. Sie sehen nicht, für wen ein Entwurf entstanden ist; steht ein Name im
        Sharepic selbst, etwa weil Du ihn als Absender angegeben hast, ist er aber zu lesen.
        Entwürfe, für die Soli Deine Karten, Projektbeiträge, Dateinamen oder Termine gelesen hat,
        gehören nicht dazu. Die Nachrichten kannst Du mit dem Chat löschen, alles Übrige wird mit
        Deinem Konto gelöscht. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, für die Auswertung
        der Reaktionen und der Entwürfe Art. 6 Abs. 1 lit. f DSGVO (Verbesserung der Vorschläge);
        für besondere Kategorien personenbezogener Daten (z. B. politische Meinungen) gilt Deine
        ausdrückliche Einwilligung nach Art. 9 Abs. 2 lit. a DSGVO.
      </p>

      <h3 id="temporaerer-chat">Temporärer Chat</h3>
      <p>
        Einen Chat kannst Du als temporären Chat beginnen. Er erscheint nicht in Deinem Verlauf und
        nicht in der Suche, nutzt das Gedächtnis nicht, legt keine Erinnerungen an und lässt sich
        nicht teilen. 24 Stunden nach der letzten Nachricht löschen wir ihn samt seinen Nachrichten
        endgültig, ohne Umweg über den Papierkorb. Entscheidest Du Dich mit „Chat behalten“ dagegen,
        wird daraus ein normaler Chat mit Titel in Verlauf und Suche, für den die Fristen Deiner
        übrigen Chats gelten; was Du bis dahin geschrieben hast, wird weiterhin nicht für das
        Gedächtnis ausgewertet. Inhalte, die Du in einem temporären Chat erstellst (z. B. Dokumente
        oder Sharepics), bleiben erhalten, bis Du sie selbst löschst. Auch im temporären Chat werden
        Deine Eingaben zur Bearbeitung an die KI-Dienstleister übermittelt; die dort und bei der{' '}
        <a href="#qualitaetssicherung">Qualitätssicherung der Chat-Funktion</a> genannten Fristen
        gelten unverändert.
      </p>

      <h3>Bildbearbeitung und -generierung (Grünerator Imagine)</h3>
      <p>
        Bei Nutzung des Grünerator Imagine werden Deine hochgeladenen Bilder und Prompts unmittelbar
        an den Anbieter des gewählten Bildmodells weitergeleitet und dort ausschließlich zur
        Bearbeitung verwendet. Im Bild-Studio ist Black Forest Labs (FLUX, EU-API api.eu.bfl.ai)
        voreingestellt (zum Ausweichen bei einem Ausfall siehe „Datenverarbeitung in Drittländern“);
        für den Melious-Fallback verarbeitet Melious AI GmbH (Deutschland) Deine Eingaben mit FLUX.2
        [klein]. Die Funktion „KI-Bild erstellen“ im Sharepic-Editor nutzt diesen Melious-Fallback;
        dort gibt es keine Modellwahl. Bei der experimentellen Bearbeitung mit Boxen und bei „Layout
        planen“ übermitteln wir Bild bzw. Prompt zusätzlich an Melious AI GmbH, wo das Sprachmodell
        Gemma 4 die Bildelemente erkennt bzw. den Bildaufbau plant. Wir speichern die Bilder nicht
        auf unseren Servern; eine Nutzung zum KI-Training findet nicht statt. Rechtsgrundlage ist
        Art. 6 Abs. 1 lit. b DSGVO. Für die Qualitätskontrolle von Sharepics (siehe unten) werden
        hochgeladene Bilder nie verwendet.
      </p>

      <h3>Audio- und Videotranskription (Reel-Grünerator, Sprachaufnahme)</h3>
      <p>
        Zur Transkription werden Deine Audio- und Videodaten auf unseren Servern verarbeitet (u. a.
        Zuschnitt/Orchestrierung) und zur Sprache-zu-Text-Umwandlung an Mistral AI Voxtral
        (Frankreich, EU) und GreenPT (Verarbeitung in Frankreich, EU; Audio-Eingaben werden dort
        nicht dauerhaft gespeichert) übermittelt: Sprachaufnahmen vorrangig an Voxtral, Untertitel
        vorrangig an GreenPT, jeweils mit dem anderen Anbieter als Ersatz. Die Originaldateien
        werden nach der Verarbeitung sofort gelöscht; eine dauerhafte Speicherung, manuelle Sichtung
        oder Nutzung zu Trainingszwecken findet nicht statt. Rechtsgrundlage ist Art. 6 Abs. 1 lit.
        b DSGVO.
      </p>

      <h3 id="echtzeit-sprachdialog">Echtzeit-Sprachdialog (Voice Agent)</h3>
      <p>
        Der GRÜNERATOR bietet einen bidirektionalen Sprachdialog. Eine Sitzung beginnt nur nach
        Deinem ausdrücklichen, aktiven Start über das Mikrofon-Symbol. Dein Mikrofon-Audio wird im
        Browser auf 16&nbsp;kHz heruntergerechnet und über eine verschlüsselte Verbindung an unseren
        Server (verdigado eG, EU) und von dort zur Spracherkennung an Mistral AI Voxtral (EU)
        übermittelt; die Sprachausgabe erfolgt über KugelAudio (EU). Audio-Frames werden
        ausschließlich im Arbeitsspeicher durchgereicht (Live-Stream, keine Persistierung); es
        werden keine Sprachprofile erstellt. Das Mikrofon wird automatisch freigegeben, sobald Du
        die Sitzung beendest, den Tab wechselst oder minimierst, die Seite verlässt oder neu lädst,
        innerhalb der Anwendung in einen anderen Bereich navigierst oder das Fenster schließt.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. a DSGVO (Einwilligung durch aktive Aktivierung); Du
        kannst die Einwilligung jederzeit durch Beenden der Sitzung widerrufen.
      </p>
      <p>
        <strong>Deine Verantwortung:</strong> Sprache kann unbeabsichtigt sensible Informationen
        enthalten. Bitte nutze den Sprachdialog nur in einer Umgebung, in der sich keine weiteren
        Personen ohne deren Einwilligung in Hörweite befinden, und sprich keine Daten Dritter aus,
        für deren Verarbeitung Du keine Rechtsgrundlage hast. Die Funktion ist nicht für
        Minderjährige unter 16 Jahren ohne Einwilligung der Erziehungsberechtigten bestimmt.
      </p>

      <h3>Notebooks und Web-Recherche</h3>
      <p>
        Für die Notebook-Funktion werden vom Verantwortlichen bereitgestellte oder von benannten
        Webseiten automatisiert ausgelesene (gescrapte) Inhalte eingelesen, indexiert und für eine
        KI-gestützte Frage-Antwort-Funktion (Vektorsuche) vorgehalten. Für die Websuche werden Deine
        Suchanfragen an Staan (European Perspective SAS, Paris; Verarbeitung ausschließlich auf
        Servern von OVH in Frankreich) übermittelt, ersatzweise an GreenPT. Abweichend von den
        übrigen Dienstleistern speichert Staan die Suchanfragen 25 Monate. Schicke deshalb keine
        personenbezogenen Daten Dritter als Suchanfrage. Einzelne Webseiten, die für eine Antwort
        gelesen werden, ruft GreenPT ab. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b und lit. f DSGVO.
      </p>

      <h3 id="tabellen">Tabellen im Chat auswerten</h3>
      <p>
        Lässt Du eine angehängte Tabelle (Excel oder CSV) im Chat ausrechnen, erzeugt der GRÜNERATOR
        dafür Python-Code und fragt Dich vorher um Erlaubnis. Im Browser und in der Desktop-App
        läuft der Code auf Deinem Gerät; die Tabelle verlässt es dafür nicht. In der GRÜNERATOR-App
        läuft er auf einem Server von Melious AI GmbH (Deutschland, Rechenzentrum in der EU): dafür
        wird die ganze Tabelle zusammen mit dem Code dorthin übermittelt, in einer abgeschotteten
        Umgebung ohne Netzzugang verarbeitet und mit dem Ergebnis zurückgegeben. Was dabei entsteht
        (Ergebnis, Diagramme, erzeugte Dateien), speichern wir bei der Chat-Nachricht.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.
      </p>

      <h3 id="antragsgruen">Antragsgrün-Seiten (experimentell)</h3>
      <p>
        Auf Deinen Wunsch und erst nach Deiner Bestätigung legt der GRÜNERATOR mit einem eigenen
        Konto eine Antragsgrün-Seite auf antragsgruen.de an. Dabei werden an den Betreiber von
        antragsgruen.de übermittelt: Titel und Organisation der Versammlung, Dein Name als Kontakt
        im Impressum der Seite (öffentlich sichtbar, änderbar durch Dich) sowie Dein Name und die
        E-Mail-Adresse Deines GRÜNERATOR-Kontos, mit der Du als Seiten-Admin eingetragen wirst;
        Antragsgrün schickt Dir dorthin Deine Zugangsdaten. Reichst Du über den GRÜNERATOR einen
        Antrag ein, werden dessen Titel, Text und Begründung, Dein Name, gegebenenfalls Deine
        Organisation und Deine E-Mail-Adresse als Kontakt (nur für Admins der Seite sichtbar)
        übermittelt. Verbindest Du eine Seite, die Du selbst angelegt hast, liest das
        GRÜNERATOR-Konto dort die Personenverwaltung, um zu prüfen, dass es selbst und Du mit der
        E-Mail-Adresse Deines GRÜNERATOR-Kontos Admins sind; die Liste der Personen wird dabei nicht
        gespeichert. Für die Verarbeitung bei antragsgruen.de gilt dessen Datenschutzerklärung.
      </p>
      <p>
        Der GRÜNERATOR speichert nur Titel und Adresse der Seite mit der Zuordnung zu Deinem Konto.
        Unter „Einstellungen“ → „Antragsgrün“ kannst Du eine Seite jederzeit entfernen; mit dem
        Löschen Deines Kontos entfällt die Zuordnung. Das GRÜNERATOR-Konto bleibt Admin auf der
        Seite, bis Du es dort austrägst. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.
      </p>

      <h3 id="meetings">Meetings aufnehmen und auswerten</h3>
      <p>
        Unter „Termine“ kannst Du eine Sitzung aufnehmen oder eine vorhandene Aufnahme hochladen. Im
        Browser nimmt der GRÜNERATOR nur Dein Mikrofon auf, die Mac-App zusätzlich den Ton Deines
        Computers, also auch andere Teilnehmende einer Videokonferenz. Vorher musst Du bestätigen,
        dass alle Anwesenden von der Aufnahme und der Auswertung durch KI wissen und einverstanden
        sind. Den Zeitpunkt dieser Bestätigung speichern wir.
      </p>
      <p>
        Die Aufnahme liegt zunächst auf Deinem Gerät und wird dort nach der Auswertung, beim
        Abmelden oder nach 7 Tagen gelöscht. Zur Auswertung laden wir sie auf unsere eigenen Server
        und übermitteln den Ton zur Umwandlung in Text an Mistral AI Voxtral oder, als Ersatz, an
        GreenPT (siehe „Audio- und Videotranskription“). Dabei werden die Stimmen voneinander
        unterschieden und durchnummeriert. Namen schlägt ein KI-Modell nur vor, wenn sie in der
        Sitzung gefallen sind; alle anderen trägst Du selbst ein. Stimmprofile, mit denen sich
        Personen wiedererkennen ließen, speichern wir nicht. Aus dem Text erstellt ein KI-Modell
        Titel, Zusammenfassung, Themen, Beschlüsse und Aufgaben (siehe{' '}
        <a href="#ki-textgenerierung">KI-Textgenerierung und Chat</a>).
      </p>
      <p>
        Abweichend von der allgemeinen Transkription bleibt der Ton auf unseren Servern, damit Du
        beim Prüfen einzelne Stellen anhören kannst. Wir löschen ihn, sobald Du die Auswertung
        übernimmst oder das Meeting löschst, spätestens nach 7 Tagen. Anhören kannst nur Du ihn.
        Transkript und Auswertung bleiben gespeichert, bis Du das Meeting oder Dein Konto löschst.
      </p>
      <p>
        Teilst Du ein Meeting mit Personen oder Projekten, können diese Transkript und Auswertung
        lesen und Fragen dazu stellen. Fragen zu einem Meeting und die Antworten darauf speichern
        wir je Person, ohne dass andere sie sehen. Auch der Chat und Programme, die Du über MCP
        verbunden hast, können Deine eigenen und mit Dir geteilte Meetings auf Deinen Wunsch lesen;
        was ein verbundenes Programm damit macht, richtet sich nach dessen Datenschutzerklärung.
      </p>
      <p>
        Warst Du bei einer aufgenommenen Sitzung dabei, verarbeiten wir von Dir, was Du gesagt hast,
        und gegebenenfalls Deinen Namen. Rechtsgrundlage ist Deine Einwilligung (Art. 6 Abs. 1 lit.
        a DSGVO), die auch politische Meinungen und andere besondere Kategorien personenbezogener
        Daten umfasst (Art. 9 Abs. 2 lit. a DSGVO). Du kannst sie jederzeit mit Wirkung für die
        Zukunft widerrufen, bei der Person, die aufgenommen hat, oder bei uns. Für die Person, die
        aufnimmt, ist die Rechtsgrundlage Art. 6 Abs. 1 lit. b DSGVO.
      </p>

      <h3 id="terminumfragen">{SCHEDULE_POLL_COPY.plural}</h3>
      <p>
        Legst Du eine Terminumfrage an, speichert der GRÜNERATOR auf eigenen Servern Titel, Termine,
        Ort und Notiz sowie die Antworten der Eingeladenen. Wer mit Konto antwortet, erscheint mit
        dem Profilnamen; alle, die die Umfrage mit einem Konto öffnen, sehen, wer wann kann.
        Erlaubst Du Antworten ohne Konto, geben Gäste einen Namen an. Gäste sehen Deinen Namen und
        Zahlen, aber nicht, wer geantwortet hat.
      </p>
      <p>
        Damit Gäste ihre Antwort später ändern können, setzt der GRÜNERATOR nach dem Antworten ein
        technisch notwendiges Cookie („gruenerator_poll_answer“) mit einem zufälligen Schlüssel. Es
        gilt nur für diese Umfrage, bis sie gelöscht wird, höchstens ein Jahr. Der GRÜNERATOR
        speichert dazu nur eine Prüfsumme des Schlüssels.
      </p>
      <p>
        Eine Umfrage wird samt allen Antworten 90 Tage nach dem letzten vorgeschlagenen Termin
        endgültig gelöscht. Vorher kann die Person, die sie angelegt hat, die Umfrage oder einzelne
        Antworten löschen; mit Deinem Konto werden auch Deine Umfragen und Antworten gelöscht. Lässt
        Du Dir eine Umfrage im Chat zeigen, bleibt diese Antwort samt den Namen darin gespeichert,
        bis Du den Chat löschst. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO, bei Gästen Art. 6
        Abs. 1 lit. f DSGVO (Terminabsprache auf Einladung).
      </p>

      <h3 id="kalender">Kalender und eigene Termine</h3>
      <p>
        Im Kalender unter „Termine“ kannst Du eigene Termine anlegen. Der GRÜNERATOR speichert auf
        eigenen Servern Titel, Tage bzw. Uhrzeiten, Ort und Notiz sowie Namen und Farbe Deiner
        Kalender. Legst Du einen Termin in ein Projekt, sehen ihn alle Mitglieder des Projekts,
        solange Du selbst dazugehörst; ändern und löschen können ihn Du und die Admins des Projekts.
        Trittst Du aus oder wird das Projekt gelöscht, siehst nur noch Du ihn. Gelöschte Termine
        kommen in den Papierkorb, wo Du Deine wiederherstellen oder endgültig löschen kannst. Mit
        Deinem Konto werden auch Deine Termine und Kalender gelöscht, ebenso die Termine, die Du in
        Projekte gelegt hast.
      </p>
      <p>
        Auf Wunsch erinnert Dich der GRÜNERATOR an einen Termin. Dafür speichern wir, wie lange
        vorher Du erinnert werden möchtest, und Deine Voreinstellung für neue eigene Termine. Deine
        Erinnerungen sehen andere nicht. Kommt ein Termin in ein Projekt, verschiebt er sich, ändert
        sich sein Ort oder entfällt er, benachrichtigen wir die anderen Mitglieder des Projekts. Die
        Benachrichtigungen enthalten Titel, Zeit und gegebenenfalls den Ort. Du bekommst sie im
        GRÜNERATOR und, je nach Deinen Einstellungen, als Push-Mitteilung (siehe „Push-Mitteilungen
        der GRÜNERATOR-App“); Änderungen in Projekten können auch per E-Mail kommen.
      </p>
      <p>
        Öffnest Du angemeldet eine Terminumfrage, um zu antworten, vergleicht der GRÜNERATOR die
        vorgeschlagenen Zeiten mit Deinen eigenen Terminen, den Terminen Deiner Projekte,
        festgelegten Terminumfragen sowie abonnierten und verbundenen Kalendern. Das Ergebnis siehst
        nur Du. Es wird nicht gespeichert, und ein KI-Modell ist daran nicht beteiligt.
      </p>
      <p>
        Hast Du in Groalas Einstellungen das Tagesbriefing und darin den Kalender eingeschaltet,
        liest der GRÜNERATOR dafür Deine Termine von heute und morgen, auch aus Projekten sowie aus
        abonnierten und verbundenen Kalendern. Titel und Uhrzeit der nächsten Termine verarbeitet
        ein KI-Modell (siehe „KI-Textgenerierung und Chat“), und sie stehen danach im Chat mit
        Groala, bis das nächste Briefing sie ersetzt oder Du den Chat löschst.
      </p>
      <p>
        Liest der GRÜNERATOR Deinen Kalender im Chat oder für ein Programm, das Du über MCP
        verbunden hast, bekommt das KI-Modell des Chats bzw. das Programm zu den Einträgen im
        gefragten Zeitraum Titel, Zeit und Art sowie gegebenenfalls Ort, Notiz, den Namen von
        Kalender oder Projekt und den Link in den GRÜNERATOR. Auf Deinen Wunsch können der Chat und
        solche Programme auch Termine anlegen, ändern und löschen; dabei verarbeiten sie dieselben
        Angaben. Im Chat bleiben die Antworten im Chatverlauf gespeichert, bis Du den Chat löschst;
        was ein verbundenes Programm damit macht, richtet sich nach dessen Datenschutzerklärung.
        Gleichst Du im Chat eine Terminumfrage mit Deinem Kalender ab, werden dafür auch Deine
        eigenen Termine und abonnierten Kalender gelesen. Termine aus Google, Outlook und
        abonnierten Kalendern erhalten Programme über MCP nicht.
      </p>
      <p>
        Du kannst Kalender anderer Dienste abonnieren oder als Datei importieren. Die Adresse bzw.
        den Dateiinhalt speichern wir verschlüsselt. Eine abonnierte Adresse ruft unser Server ab,
        wenn Du sie hinzufügst und wenn der Kalender gelesen wird (in der Kalenderansicht oder für
        den Chat); ihr Betreiber sieht dabei unseren Server, nicht Dein Gerät. Den abgerufenen
        Inhalt halten wir höchstens 15 Minuten zwischen. Die Einträge siehst nur Du; fragst Du im
        Chat nach Deinen Terminen, verarbeitet das KI-Modell des Chats auch sie (Titel, Zeit und
        Kalendername). Entfernst Du einen Kalender, löschen wir die Adresse bzw. die Datei.
      </p>
      <p>
        Auf Deinen Wunsch erstellt der GRÜNERATOR einen Link, über den ein anderes Kalenderprogramm
        Deinen Kalender oder den eines Projekts abonnieren kann. Wer den Link hat, liest ohne
        Anmeldung die Arten von Einträgen, die Du ausgewählt hast, bei Terminen samt Ort und Notiz;
        der Link zu Deinem Kalender enthält auch Termine, die andere in Deine Projekte gelegt haben.
        Google-, Outlook- und abonnierte Kalender sind nie darin. Den Schlüssel im Link speichern
        wir als Prüfsumme und verschlüsselt. Du kannst den Link jederzeit abschalten oder neu
        erstellen; der Link zu einem Projekt liefert nichts mehr, wenn Du nicht mehr zum Projekt
        gehörst. Abgerufen wird der Link von dem Kalenderprogramm, das Du dafür wählst; bei einem
        Online-Kalender (zum Beispiel von Google, Apple oder Microsoft) erhält dessen Betreiber
        damit die Einträge. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO.
      </p>

      <h3 id="nuudel">nuudel-Umfragen (experimentell)</h3>
      <p>
        Auf Deinen Wunsch und erst nach Deiner Freigabe im Chat legt der GRÜNERATOR eine Umfrage auf
        nuudel.digitalcourage.de an, einem Dienst von Digitalcourage e.V. (Bielefeld). Dabei werden
        an Digitalcourage übermittelt: Titel, Beschreibung und Termine bzw. Optionen der Umfrage
        (für alle mit dem Link sichtbar) sowie Dein Name als Ersteller*in und die E-Mail-Adresse
        Deines GRÜNERATOR-Kontos; nuudel schickt Dir dorthin den Teilnahme- und den Admin-Link.
        Liest der GRÜNERATOR auf Deinen Wunsch das Ergebnis, ruft er bei nuudel die Stimmen der
        Teilnehmenden ab und verwendet sie nur für die Antwort im Chat. Für die Verarbeitung bei
        nuudel gilt die Datenschutzerklärung von Digitalcourage.
      </p>
      <p>
        Der GRÜNERATOR speichert Titel, Art und beide Links der Umfrage mit der Zuordnung zu Deinem
        Konto. Unter „Einstellungen“ → „Umfragen“ kannst Du eine Umfrage jederzeit aus der Liste
        entfernen; mit dem Löschen Deines Kontos wird die Zuordnung gelöscht. Die Umfrage selbst
        bleibt bei nuudel, bis sie abläuft oder Du sie dort löschst. Rechtsgrundlage ist Art. 6 Abs.
        1 lit. b DSGVO.
      </p>

      <h3 id="konnektoren">Verbundene Konten (Konnektoren)</h3>
      <p>
        Unter „Konnektoren“ kannst Du ein Konto bei Google oder Microsoft mit dem GRÜNERATOR
        verbinden. Die Verbindung kommt nur zustande, wenn Du sie selbst startest und im
        Zustimmungsdialog des Anbieters freigibst. Der GRÜNERATOR erhält dabei Zugangstoken, die er
        auf eigenen Servern über einen selbst betriebenen OAuth-Dienst (Nango) speichert. Mit ihnen
        greift er nur im freigegebenen Umfang auf Dein Konto zu, und nur, wenn Du eine Funktion
        aufrufst oder eingeschaltet hast, die das Konto nutzt.
      </p>
      <p>
        <strong>Google Kalender:</strong> Der GRÜNERATOR liest für den Zeitraum, den Du wählst, die
        Termine Deines Hauptkalenders, und zwar Titel, Beginn und Ende. Außerdem liest er die
        belegten Zeiten, um Dir freie Zeitfenster zu zeigen. Im Kalender unter „Termine“ liest er
        den Zeitraum, den Du gerade ansiehst. Dort werden die Termine nur angezeigt und nicht
        gespeichert. Beim Antworten auf eine Terminumfrage und im Tagesbriefing liest er den
        Kalender wie unter „Kalender und eigene Termine“ beschrieben. Fragst Du im Chat nach Deinen
        Terminen, verarbeitet das KI-Modell des Chats Titel, Beginn und Ende der Einträge im
        gefragten Zeitraum, und die Antwort bleibt im Chatverlauf gespeichert, bis Du den Chat
        löschst. An Programme, die Du über MCP verbindest, geben wir diese Termine nicht weiter.
        Bittest Du im Chat darum, eine Terminumfrage mit Deinem Kalender abzugleichen, liest er den
        Zeitraum, in dem die Termine der Umfrage liegen, einschließlich der Tage dazwischen und je
        eines Tages davor und danach. Das Ergebnis je Termin, mit Titel und Uhrzeit der Einträge,
        die sich damit überschneiden oder knapp daneben liegen, verarbeitet das KI-Modell des Chats
        (siehe „KI-Textgenerierung und Chat“), und es bleibt im Chatverlauf gespeichert, bis Du den
        Chat löschst. Der Zugriff auf Dein Google-Konto ist rein lesend; der GRÜNERATOR legt dort
        keine Termine an und ändert oder löscht keine.
      </p>
      <p>
        <strong>Microsoft Outlook Kalender:</strong> Für ihn gilt dasselbe wie für den Google
        Kalender.
      </p>
      <p>
        <strong>Kalender in den Friends:</strong> In den Einstellungen eines Friends kannst Du
        erlauben, dass er Deinen Kalender liest. Voreingestellt ist das aus. Schaltest Du es ein,
        ruft der Friend bei seinen regelmäßigen Läufen auch ohne einzelne Anfrage Deine Termine der
        nächsten Tage ab. Titel und Zeiten verarbeitet ein KI-Modell (siehe „KI-Textgenerierung und
        Chat“). Greift der Friend einen Termin in einer Nachricht auf, bleibt er mit dieser
        Nachricht im Chatverlauf gespeichert. Du kannst den Zugriff dort jederzeit wieder
        ausschalten.
      </p>
      <p>
        <strong>Google Drive, Docs und Sheets:</strong> Der GRÜNERATOR liest nur die Dateien, die Du
        auswählst, und verarbeitet sie für die Funktion, für die Du sie ausgewählt hast, zum
        Beispiel als Anhang im Chat (siehe „KI-Textgenerierung und Chat“). Wählst Du in den
        Einstellungen eines Friends Google Drive aus, prüft er bei seinen Läufen, ob es dort neue
        Dateien gibt. Dabei liest er Name, Ablageort und Änderungsdatum, nicht den Inhalt; diese
        Angaben kann ein KI-Modell verarbeiten.
      </p>
      <p>
        Die Nutzung und Übermittlung von Informationen, die der GRÜNERATOR über Google-APIs erhält,
        entspricht der{' '}
        <a
          href="https://developers.google.com/terms/api-services-user-data-policy"
          target="_blank"
          rel="noopener noreferrer"
        >
          Google API Services User Data Policy
        </a>
        , einschließlich der Anforderungen zur eingeschränkten Nutzung („Limited Use“). Daten aus
        Deinem Google-Konto werden nur für die Funktionen verwendet, die Du aufrufst oder
        einschaltest. Sie werden nicht verkauft, nicht für Werbung verwendet und nicht zum Training
        von KI-Modellen genutzt. Menschen sehen sie nur, wenn Du ausdrücklich zustimmst, es aus
        Sicherheitsgründen oder zur Erfüllung gesetzlicher Pflichten nötig ist.
      </p>
      <p>
        Unter „Konnektoren“ kannst Du eine Verbindung jederzeit trennen; dabei werden die
        gespeicherten Zugangstoken gelöscht. Zusätzlich kannst Du den Zugriff in Deinem Google-Konto
        unter „Drittanbieter-Apps und -Dienste“ widerrufen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. b
        DSGVO.
      </p>

      <h3>Fehler- und Anwendungsmonitoring (GlitchTip)</h3>
      <p>
        Zur Erkennung und Behebung technischer Fehler nutzen wir die selbst gehostete
        Open-Source-Software GlitchTip auf eigenen bzw. von der verdigado eG betriebenen Servern in
        der EU. Verarbeitet werden Fehlerberichte, Stack-Traces, Browserinformationen und
        IP-Adressen; eine Weitergabe an Dritte findet nicht statt. Löschung nach 90 Tagen.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO.
      </p>
      <p>
        Zur Messung der Ladezeiten erfassen wir außerdem bei einem Teil der Seitenaufrufe (etwa
        jedem zehnten) Leistungsdaten: die aufgerufene Seite, die Dauer von Seitenaufbau und
        Serveranfragen sowie Messwerte zur Darstellungsgeschwindigkeit. Der Server meldet zusätzlich
        Warn- und Fehlermeldungen aus seinen Protokollen an GlitchTip. Diese Daten werden ebenfalls
        nach 90 Tagen gelöscht.
      </p>
      <p>
        Auch die GRÜNERATOR-App für iOS und Android meldet technische Fehler an diese
        GlitchTip-Instanz, und zwar nur aus veröffentlichten App-Versionen. Übermittelt werden
        Fehlermeldung und Stack-Trace, die App-Version sowie technische Geräteangaben (z. B.
        Gerätemodell, Betriebssystem und Spracheinstellung). Nicht übermittelt werden
        Bildschirmfotos, Konsolenausgaben, Deine Eingaben oder eine Nutzerkennung.
      </p>

      <h3>Updates der GRÜNERATOR-App</h3>
      <p>
        Ab Version 1.5.5 fragt die GRÜNERATOR-App für iOS und Android beim Start bei unserem eigenen
        Update-Server (selbst gehostete Open-Source-Software xprem auf eigenen Servern in der EU)
        nach, ob eine neuere Programmversion bereitsteht, und lädt sie gegebenenfalls herunter.
        Dabei werden IP-Adresse, Plattform (iOS oder Android), App- und Programmversion, der
        Update-Kanal sowie eine zufällig erzeugte Installationskennung übermittelt, die keinen Bezug
        zu Deinem Benutzerkonto hat und bei einer Neuinstallation neu entsteht. Ein
        Geräteverzeichnis wird daraus nicht angelegt, eine Weitergabe an Dritte findet nicht statt.
        Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der schnellen
        Behebung von Fehlern und Sicherheitslücken).
      </p>

      <h3 id="push-mitteilungen">Push-Mitteilungen der GRÜNERATOR-App</h3>
      <p>
        Push-Mitteilungen sind in der GRÜNERATOR-App für iOS und Android ausgeschaltet. Erst wenn Du
        sie unter „Einstellungen → Benachrichtigungen“ einschaltest und der Übermittlung im
        folgenden Hinweis ausdrücklich zustimmst, fragt die App nach der Erlaubnis des
        Betriebssystems und meldet das Gerät bei uns an. Wir speichern dann ein Geräte-Token des
        Zustelldienstes, die Plattform (iOS oder Android) und einen Schlüssel, den Dein Gerät selbst
        erzeugt hat, verknüpft mit Deinem Konto und der Anmeldesitzung, mit der Du die Mitteilungen
        eingeschaltet hast. Welche Arten von Mitteilungen Dich erreichen, legst Du in denselben
        Einstellungen fest.
      </p>
      <p>
        Zugestellt werden Push-Mitteilungen technisch zwingend über den Dienst des jeweiligen
        Betriebssystemherstellers: bei iOS über den Apple Push Notification service (Apple Inc.,
        USA), bei Android über Firebase Cloud Messaging (Google LLC, USA). Einen weiteren Vermittler
        setzen wir nicht ein. Den Inhalt jeder Mitteilung (Titel, Text und Link) verschlüsseln wir
        vor dem Versand mit dem Schlüssel Deines Geräts (AES-256-GCM); entschlüsseln kann ihn nur
        Dein Gerät. Apple bzw. Google erhalten deshalb nur das Geräte-Token, den Zeitpunkt,
        technische Zustellangaben (Priorität und Gültigkeitsdauer) und den verschlüsselten Inhalt,
        bei iOS zusätzlich den gleichbleibenden Platzhaltertext „Neue Benachrichtigung“ und eine
        Kennung zum Gruppieren, die für jedes Gerät anders gebildet wird. Erkennbar ist für sie
        damit, dass und wann Dein Gerät eine Mitteilung der GRÜNERATOR-App erhält, nicht aber, was
        darin steht oder von wem sie stammt. Auf Android erzeugt das Firebase-SDK der App beim
        Einschalten zudem eine Installationskennung, die es an Google übermittelt; beim Ausschalten
        löschen wir das Geräte-Token auch bei Google.
      </p>
      <p>
        Rechtsgrundlage ist Deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Weil schon die Nutzung
        der GRÜNERATOR-App auf eine politische Haltung schließen lassen kann, holen wir sie als
        ausdrückliche Einwilligung ein (Art. 9 Abs. 2 lit. a DSGVO). Als Nachweis speichern wir zur
        Geräte-Anmeldung den Zeitpunkt Deiner Zustimmung und die Fassung des Hinweistexts. Du kannst
        sie jederzeit widerrufen, indem Du Push in der App wieder ausschaltest; die Rechtmäßigkeit
        der bis dahin erfolgten Verarbeitung bleibt davon unberührt. Das Speichern des Geräte-Tokens
        und des Schlüssels auf Deinem Gerät ist für die von Dir angeforderte Push-Funktion unbedingt
        erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG).
      </p>
      <p>
        Für die Übermittlung an Google LLC in die USA stützen wir uns auf den
        Angemessenheitsbeschluss der EU-Kommission zum EU-US Data Privacy Framework (Art. 45 DSGVO),
        nach dem Google LLC zertifiziert ist. Apple Inc. ist nach diesem Rahmen nicht zertifiziert,
        und für den Apple Push Notification service bietet Apple keine Standardvertragsklauseln an.
        Die Übermittlung an Apple stützen wir deshalb auf Deine ausdrückliche Einwilligung (Art. 49
        Abs. 1 lit. a DSGVO), die die App vor dem Einschalten einholt. Dabei weisen wir Dich auf das
        Risiko hin: In den USA ist kein dem EU-Recht gleichwertiges Schutzniveau gesichert,
        US-Behörden können auf die bei Apple vorliegenden Angaben zugreifen, und wirksame
        Rechtsbehelfe stehen Dir dort möglicherweise nicht zur Verfügung. Gering halten wir dieses
        Risiko, indem Apple nur die oben genannten Angaben erhält und nie den Inhalt einer
        Mitteilung. Die Anmeldung des Geräts löschen wir, sobald Du Push ausschaltest, Dich
        abmeldest, Deine Anmeldesitzung endet, Du Dein Konto löschst oder Apple bzw. Google melden,
        dass das Geräte-Token nicht mehr gültig ist.
      </p>

      <h3 id="qualitaetssicherung">Qualitätssicherung der KI-Chat-Funktion (Langfuse)</h3>
      <p>
        Zur Fehleranalyse und Qualitätssicherung der Chat-Funktion nutzen wir die selbst gehostete
        Open-Source-Software Langfuse auf eigenen Servern in Deutschland. Verarbeitet werden
        Chat-Eingaben und -Ausgaben, das verwendete KI-Modell, Token-Zahlen, eine pseudonyme Nutzer-
        und Thread-Kennung, Zeitstempel sowie – sofern Du sie abgibst – Deine Bewertung einer
        Antwort (Daumen hoch/runter). Hat ein Chat Einträge aus Deinem Kalender unter „Termine“ oder
        aus einem verbundenen Google- oder Outlook-Kalender oder Inhalte von Meetings gelesen,
        werden Eingaben und Ausgaben dieses Chats ab dann nicht mehr an Langfuse übertragen. Eine
        Weitergabe an Dritte findet nicht statt, ebenso wenig eine Nutzung zum KI-Training. Löschung
        nach 30 Tagen. Rechtsgrundlage ist Art. 6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der
        Qualitätssicherung).
      </p>

      <h3 id="sharepic-qualitaet">Sharepics zur Qualitätskontrolle (nur nach Einwilligung)</h3>
      <p>
        Wenn Du es erlaubst, legen wir von Sharepics, die Du im Chat erstellst, eine Kopie ab, damit
        unsere Administrator*innen die Qualität der Entwürfe prüfen und die Sharepic-Erstellung
        verbessern können. Gespeichert wird nur der Aufbau des Sharepics (Texte, Layout, Farben und
        Verweise auf die verwendeten Hintergrundbilder), kein Bild. Die Ansicht in der
        Administration zeigt nicht, wer ein Sharepic erstellt hat; die Zuordnung zu Deinem Konto
        speichern wir nur, damit wir die Kopien bei einem Widerruf löschen können.
      </p>
      <p>
        Nicht gespeichert werden Sharepics mit eigenen Fotos, Fotos aus Vorlagen, freigestellten
        Personen und Steckbriefen sowie Sharepics aus einem temporären Chat. Stock- und KI-Bilder
        prüfen wir vor dem Speichern auf unseren eigenen Servern mit einem Gesichtserkennungsmodell
        (YuNet); ist darauf ein Gesicht zu sehen oder lässt sich ein Bild nicht prüfen, legen wir
        keine Kopie an. Dabei werden keine biometrischen Merkmale gespeichert und keine Personen
        identifiziert; das Bild verlässt unsere Server nicht. Eine Weitergabe an Dritte oder eine
        Nutzung zum KI-Training findet nicht statt.
      </p>
      <p>
        Weil Sharepics politische Meinungen erkennen lassen können, beruht die Verarbeitung auf
        Deiner ausdrücklichen Einwilligung (Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a DSGVO). Wir
        fragen Dich danach beim ersten Sharepic im Chat; ohne Antwort speichern wir nichts. Du
        kannst die Einwilligung jederzeit unter Einstellungen → Datenschutz widerrufen; dann löschen
        wir sofort alle Kopien. Liegt ein Sharepic im Papierkorb, ist seine Kopie für die
        Administration nicht mehr sichtbar; gelöscht wird sie mit dem endgültigen Löschen des
        Sharepics oder Deines Kontos, spätestens aber nach 90 Tagen.
      </p>

      <h3>Interne Nutzungsstatistik</h3>
      <p>
        Um zu sehen, wie der Grünerator genutzt wird, zählen wir, wie viele Inhalte (z. B. Chats,
        Dokumente, Sharepics) angelegt werden. Gespeichert werden dafür ausschließlich Summen je
        Tag, Inhaltsart und Land (Deutschland, Österreich oder unbekannt) – ohne Kennung der Person
        und ohne Inhalte. Zusätzlich werten wir die Erstellungszeitpunkte der bei uns gespeicherten
        Inhalte aus; auch dabei werden nur Summen gebildet. Die Auswertung sehen ausschließlich die
        Administrator*innen der jeweiligen Instanz. Werte, hinter denen bei einer Aufschlüsselung
        nach Land weniger als fünf Personen stehen, werden nicht angezeigt. Rechtsgrundlage ist Art.
        6 Abs. 1 lit. f DSGVO (berechtigtes Interesse an der Weiterentwicklung und Planung des
        Angebots).
      </p>

      <h3>Cookies und lokale Speicherung im Browser</h3>
      <p>
        Technisch notwendige Cookies (insbesondere ein Session-Cookie zur Authentifizierung) setzen
        wir auf Grundlage von § 25 Abs. 2 Nr. 2 TDDDG i. V. m. Art. 6 Abs. 1 lit. b DSGVO ohne
        Einwilligung. Zusätzlich nutzen wir den lokalen Speicher Deines Browsers
        (localStorage/sessionStorage) für den Login-Status, Deine Einstellungen (z. B. Dark Mode),
        die Zwischenspeicherung von Entwürfen sowie den Einwilligungsstatus. Diese Daten werden
        ausschließlich lokal in Deinem Browser gespeichert und nicht an unsere Server übertragen; Du
        kannst sie jederzeit über die Browsereinstellungen löschen.
      </p>

      <h3 id="webanalyse">Reichweitenmessung mit Umami</h3>
      <p>
        Zur statistischen Auswertung der Zugriffe nutzen wir den Open-Source-Webanalysedienst Umami,
        den wir selbst auf eigenen Servern in Europa betreiben. Die Analyse wird erst nach Deiner
        ausdrücklichen Einwilligung aktiviert. Erfasst werden – nur nach Einwilligung – besuchte
        Seiten und Verweildauer, Referrer, Browsertyp und Betriebssystem, eine anonymisierte
        IP-Adresse sowie ein ungefährer Standort (Land/Region); es werden keine personenbezogenen
        Identifikatoren gebildet und keine Daten an Dritte weitergegeben. Rechtsgrundlage ist § 25
        Abs. 1 TDDDG i. V. m. Art. 6 Abs. 1 lit. a DSGVO. Speicherdauer 13 Monate. Deine
        Einwilligung kannst Du jederzeit mit Wirkung für die Zukunft widerrufen – über die
        Datenschutz-Einstellungen der Plattform oder durch Löschen des Eintrags „analyticsConsent"
        in Deinen Browser-Einstellungen. Das gilt auch für die Dokumentation unter
        doku.gruenerator.eu: Sie fragt die Einwilligung gesondert ab, und Du widerrufst sie dort am
        Ende jeder Seite. In der Desktop-App findet keine Reichweitenmessung statt; dort fragen wir
        deshalb auch keine Einwilligung dafür ab.
      </p>

      <h2>Rechte der betroffenen Personen</h2>
      <p>
        Eine automatisierte Entscheidungsfindung im Einzelfall einschließlich Profiling im Sinne des
        Art. 22 DSGVO findet nicht statt. Als betroffene Person stehen Dir die folgenden Rechte zu:
      </p>
      <ul>
        <li>
          <strong>Auskunft</strong> (Art. 15 DSGVO) über die von uns verarbeiteten Daten.
        </li>
        <li>
          <strong>Berichtigung</strong> unrichtiger und Vervollständigung unvollständiger Daten
          (Art. 16 DSGVO).
        </li>
        <li>
          <strong>Löschung</strong> (Art. 17 DSGVO) und Einschränkung der Verarbeitung (Art. 18
          DSGVO).
        </li>
        <li>
          <strong>Datenübertragbarkeit</strong> (Art. 20 DSGVO), soweit die Verarbeitung auf
          Einwilligung oder Vertrag beruht und automatisiert erfolgt.
        </li>
        <li>
          <strong>Widerruf</strong> erteilter Einwilligungen mit Wirkung für die Zukunft (Art. 7
          Abs. 3 DSGVO).
        </li>
        <li>
          <strong>Widerspruch</strong> aus Gründen Deiner besonderen Situation gegen Verarbeitungen
          auf Grundlage von Art. 6 Abs. 1 lit. f DSGVO (Art. 21 DSGVO).
        </li>
        <li>
          <strong>Beschwerde</strong> bei einer Aufsichtsbehörde (Art. 77 DSGVO). Die für uns
          zuständige Aufsichtsbehörde ist die Landesbeauftragte für Datenschutz und
          Informationsfreiheit Nordrhein-Westfalen (LDI NRW), Kavalleriestr. 2–4, 40213 Düsseldorf.
        </li>
      </ul>

      <p>
        <strong>Besonderheiten bei externer Verarbeitung:</strong> Deine Rechte hinsichtlich der zur
        Transkription an Mistral AI Voxtral bzw. GreenPT übermittelten Audiodaten kannst Du über uns
        geltend machen; die Audiodaten werden dort nicht dauerhaft gespeichert. Bilder im Grünerator
        Imagine speichern wir nicht, sondern leiten sie nur durch; Deine Rechte hinsichtlich
        etwaiger bei Black Forest Labs oder Melious AI GmbH befindlicher Bilddaten kannst Du dennoch
        jederzeit über uns geltend machen. Zusätzlich erreichst Du Black Forest Labs direkt unter{' '}
        <a href="mailto:support@blackforestlabs.ai">support@blackforestlabs.ai</a>.
      </p>
    </div>
  );
};

export default Datenschutz;
