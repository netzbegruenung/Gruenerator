# MCP Server Reference

> Referenced from `CLAUDE.md`. Es gibt **einen** Grünerator-MCP: OAuth-geschützt,
> nutzerbezogen, **in-process von `apps/api`** unter `POST /api/mcp-server`.
> Öffentlich: `https://mcp.gruenerator.eu` — `/v2` und `/mcp` bleiben dauerhafte
> Aliasse auf dieselbe Adresse (URLs sind F0). Code: `apps/api/routes/mcp-server/`
> (NICHT `apps/api/routes/mcp/` — das ist die nutzerverwaltete *ausgehende*
> MCP-Client-Registry, und auch nicht `apps/api/services/mcp/`, die deren
> Laufzeit ist).
>
> **Anonymen Zugang gibt es nicht mehr.** Der frühere Paketserver `services/mcp`
> ist entfernt; Clients, die `/mcp` ohne Token ansprechen, bekommen 401 mit
> `WWW-Authenticate` und finden daraus selbst in den Anmeldeweg.

## Der Server

- **Transport**: stateless streamable HTTP JSON (`POST /api/mcp-server`), fresh `McpServer` per request; GET/DELETE → 405.
- **Auth**: OAuth 2.1 via the Better Auth `mcp` plugin (`apps/api/config/betterAuth.ts`) — dynamic client registration + PKCE at `/api/auth/v2/mcp/{register,authorize,token}`. Keycloak stays the only IdP: authorize rides the existing Better Auth session, the login page resumes the flow, `/oauth/consent` (apps/web) shows the scope grant. Fallback auth: admin-minted `api_keys` Bearer tokens. **`permissions` und `MCP_SCOPES` sind zwei verschiedene Mengen** — die Zuordnung steht in `API_KEY_PERMISSION_SCOPES` (`routes/mcp-server/mcpAuth.ts`): `notebooks:read` öffnet `search`, `*` alles. Ein direkt vergebener MCP-Scope wird weiterhin wörtlich übernommen.
- **Discovery**: `/.well-known/oauth-authorization-server` + `/.well-known/oauth-protected-resource` served by the API at the origin root (nginx proxies them on both `gruenerator.eu` and `mcp.gruenerator.eu`).
- **Scopes**: `search`, `content:read`, `content:write`, `groups:read`, `groups:write`, `media:read`, `media:write` (defined in `apps/api/config/mcpServer.ts`). Tools and per-tool actions are only *registered* for granted scopes.
- **Tools** (21 + 3 + 7 Antragsgrün): `whoami`, `gruenerator_search`, `gruenerator_get_filters`, `gruenerator_examples_search`, `umfragen`, `briefing_lesen` (Lage des Tages aus dem Monitor, wie `/briefing`; die Brücke bekommt das Ergebnis mit `meldungen` statt `results`, sonst gäbe sie nur die Zeilen ohne Themen und X-Trends aus), `find_content`, `documents`, `boards_tasks`, `notebooks`, `groups` (mit `search` in Dateien und Docs eines Projekts, `feed` samt Kommentaren je `shareId` und `aufgaben` (offene Karten des Aufgaben-Boards); mit `groups:write` `post`, `comment` und `aufgabe_setzen` — nur neue Karte, Erledigen geht nicht, archivierte Projekte lehnen ab —, alle über dieselben Dienste wie das Web, also mit den Rechten des Projekts; `add_text` legt einen Text als Datei ins Projekt, hängt an `content:write`, nicht an `groups:write`. Projekt per `groupId` oder `groupName` löst für alle Aktionen genau eine Regel auf: `resolveMemberProject` in `projectContextTools.ts` — nur eigene Mitgliedschaften, Name exakt oder eindeutig), `projekt_kontext` (`groups:read`, liefert, was ein Projekt-Chat bekommt: Anweisungen, Notebooks, Rezepte, Dateien — über `loadProjectRunContext`, nie Mitgliederlisten), `media` (`list`, `search`, `transcript`), `create_document` (document/sheet/presentation), `edit_artifact` (bestehendes Dokument/Tabelle/Präsentation per Anweisung ändern, `content:write`, Kerne der Chat-Werkzeuge `edit_document_text`/`edit_sheet`/`edit_presentation`, `routes/mcp-server/editArtifactTool.ts`; Dokumente immer in zwei Schritten — die Vorschau liefert `ersetzungen`, `confirm=true` schreibt genau diese; Tabellen und Präsentationen fragen nur bei Löschungen zurück, die Präsentation wird bei `confirm` neu geplant), `create_board` (beide mit `groupId`/`groupName` direkt im Projekt; das Teilen läuft NACH der Generierung über `addGroupShare`, weil die Generatoren ihre Zeile selbst schreiben und `createInGroup` die Einfügung in seiner Transaktion braucht — das Recht wird vorher geprüft, ein spätes Nein lässt das Ergebnis privat), `create_sharepic` (mit Widget, siehe unten; dazu `sharepic_ueberarbeiten`, `sharepic_vorlagen` und die App-only-Werkzeuge `sharepic_review` und `sharepic_save`), `read_artifact` (`content:read`, liest ein eigenes oder geteiltes Artefakt, Text gedeckelt auf 100k Zeichen), `nuudel_umfrage_lesen` (`content:read`, nur lesend) und mit `content:write` `nuudel_umfrage_anlegen`, `nuudel_umfrage_bearbeiten`, `nuudel_umfrage_loeschen` (`nuudelTools.ts`, Chat-Werkzeuge mit `confirm=true`-Zwei-Schritt statt Loop-Freigabe; ohne `confirm` geht nichts an nuudel, auch `stimmen_verwerfen` braucht es; der Admin-Link ist eine Schreibberechtigung und wird rekursiv aus jeder Antwort samt `note` gestrichen), die Terminumfragen des Grünerators, nur für Konten, die sie anlegen dürfen (`profileMayUseSchedulePolls`): `terminumfragen_lesen` (`content:read`) und mit `content:write` `terminumfrage_anlegen`, `terminumfrage_bearbeiten`, `terminumfrage_antworten`, `terminumfrage_festlegen`, `terminumfrage_loeschen`, dazu mit `groups:write` `terminumfrage_teilen` (`routes/mcp-server/schedulePollTools.ts`; Antworten, Teilen, Festlegen und Löschen brauchen `confirm=true`), `wolke_dateien` (`content:read`, nur lesend: `list_connections`, `list`, `find`, `read` über `cloud_files`; sieht nur eigene, aktive Wolke-Verbindungen mit `mcp_enabled` — Schalter „KI-Apps“ in Einstellungen → Wolke, Standard aus —, nie Projekt-Freigaben, OneDrive oder Drive; `routes/mcp-server/wolkeTools.ts`), `text_uebersetzen` (`search`, nur mit DeepL-Key registriert). Antragsgrün): `whoami`, `gruenerator_search`, `gruenerator_get_filters`, `gruenerator_examples_search`, `umfragen`, `briefing_lesen` (Lage des Tages aus dem Monitor, wie `/briefing`; die Brücke bekommt das Ergebnis mit `meldungen` statt `results`, sonst gäbe sie nur die Zeilen ohne Themen und X-Trends aus), `find_content`, `documents`, `boards_tasks`, `notebooks`, `groups` (mit `search` in Dateien und Docs eines Projekts, `feed` samt Kommentaren je `shareId` und `aufgaben` (offene Karten des Aufgaben-Boards); mit `groups:write` `post`, `comment` und `aufgabe_setzen` — nur neue Karte, Erledigen geht nicht, archivierte Projekte lehnen ab —, alle über dieselben Dienste wie das Web, also mit den Rechten des Projekts; `add_text` legt einen Text als Datei ins Projekt, hängt an `content:write`, nicht an `groups:write`. Projekt per `groupId` oder `groupName` löst für alle Aktionen genau eine Regel auf: `resolveMemberProject` in `projectContextTools.ts` — nur eigene Mitgliedschaften, Name exakt oder eindeutig), `projekt_kontext` (`groups:read`, liefert, was ein Projekt-Chat bekommt: Anweisungen, Notebooks, Rezepte, Dateien — über `loadProjectRunContext`, nie Mitgliederlisten), `media` (`list`, `search`, `transcript`), `create_document` (document/sheet/presentation), `create_board` (beide mit `groupId`/`groupName` direkt im Projekt; das Teilen läuft NACH der Generierung über `addGroupShare`, weil die Generatoren ihre Zeile selbst schreiben und `createInGroup` die Einfügung in seiner Transaktion braucht — das Recht wird vorher geprüft, ein spätes Nein lässt das Ergebnis privat), `read_artifact` (`content:read`, liest ein eigenes oder geteiltes Artefakt, Text gedeckelt auf 100k Zeichen), `nuudel_umfrage_lesen` (`content:read`, nur lesend; der Admin-Link ist eine Schreibberechtigung und wird aus der Antwort gestrichen), `text_uebersetzen` (`search`, nur mit DeepL-Key registriert), `sites_lesen` und `blog_lesen` (`content:read`) und mit `content:write` `site_anlegen`, `site_bearbeiten`, `site_veroeffentlichen`, `site_neu_aufbauen`, `blog_artikel_schreiben`, `blog_artikel_veroeffentlichen`, `blog_artikel_loeschen` (`routes/mcp-server/siteTools.ts`, Chat-Werkzeuge aus `routes/chat/agents/siteTools.ts` und `siteBlogTools.ts`; Artikel-Veröffentlichen und -Löschen ebenfalls mit `confirm=true`; registriert nur bei Sites-Freischaltung (`profileHasSites` aus dem je Anfrage geladenen Profil, `sitesEntitled` in `serverFactory.ts`), sonst stehen sie nicht in der Liste; Editor-Links kommen absolut, Veröffentlichen und Neu-Aufbauen der Startseite mit `confirm=true`-Zwei-Schritt, das `undo` der Chat-Antwort fällt weg (Zurücknehmen gibt es nur als Knopf im Chat); Änderungen gehen als Operationsliste über Hocuspocus in den Entwurf, nie in die Zeile). `site_form_anlegen` (`content:write`, nur mit Sites-Freischaltung) legt eine Linkseite oder Visitenkarte aus den genannten Angaben an. Die Beschreibung bittet den Client, vorher nach dem Design zu fragen; ohne `design` gilt das Standarddesign der Form (die Auswahlkarte gibt es nur im Chat). Es läuft kein Modell, ungenannte Felder bleiben leer, bei ungültigen Angaben wird nichts angelegt. `sites_lesen` liefert `form` und `design`, `site_bearbeiten` kann `set_format`. Antragsgrün (`routes/mcp-server/antragsgruenTools.ts`, Namen wie im Chat): `antragsgruen`, `antragsgruen_lesen`, `antragsgruen_auswerten` (`search`, nur lesend, GRÜNE NRW; die Locale-Absage für de-AT kommt aus den Chat-Werkzeugen), `antragsgruen_seite_lesen` (`content:read`) und die drei Schreibwerkzeuge `antragsgruen_seite_anlegen`, `antragsgruen_antrag_stellen`, `antragsgruen_tagesordnung` (`content:write`, zweistufig mit `confirm=true`, `openWorldHint`; ausgeführt über `services/antragsgruen/hosting/orderRunner.ts`, denselben Weg wie `confirmController` nach dem Klick; nie eine E-Mail-Adresse, eingeladen wird die Person mit ihrer Kontoadresse). Die Hosting-Werkzeuge gibt es nur mit `hostingConfigFromEnv()`. Dazu die drei Landesverbands-Werkzeuge `notebooks_list`, `notebooks_search`, `notebooks_get_filters` — sie hängen **an keinem OAuth-Scope**, sondern an `api_keys.scopes.landesverbaende` (`routes/mcp-server/landesverbandTools.ts`). Als Eintrag in `MCP_SCOPES` stünden sie in `MCP_CLIENT_REGISTRATION_SCOPES`, und ein frisch registrierter claude.ai-Client bekäme sie mitgeliefert, ohne je einen Landesverband zu haben — dasselbe Argument, das `CHAT_COMPLETIONS_SCOPE` außerhalb der Liste hält. Implementations are **bridged from the chat agentic-loop tools** (`routes/chat/agents/personalDataTools.ts`) via `routes/mcp-server/chatToolBridge.ts` — change behavior there, not in a fork. Destructive/social writes use the in-band two-step `confirm=true` protocol.
- **Kalender und Meetings** (`routes/mcp-server/meetingTools.ts`, Chat-Werkzeuge aus `routes/chat/agents/meetingTools.ts` und `appointmentTools.ts`), je Bereich nur mit Zugang (`hasEarlyAccess` für `kalender` bzw. `meetings`; Aufnahmen stehen im Kalender nur mit Zugang zu Meetings): `kalender_lesen` (Filter `projekt`, `kalender`, `quellen`, `suche`) und `meetings_lesen` (`content:read`), `termin_anlegen` (`content:write`), `termin_bearbeiten` und `termin_loeschen` (`content:read` und `content:write`), `meeting_aufgaben_uebernehmen` (`content:write`) und `meeting_teilen` (`content:write` plus `groups:write`), die schreibenden mit `confirm=true`. `projekt` bei einem Termin braucht zusätzlich `groups:write`. Bei Terminen gilt das Ja nur mit dem `stand` der Rückfrage: er bindet Termin und Werte, hat sich etwas geändert, wird nichts geschrieben. **Grenze:** Termine aus Google und Outlook und abonnierte Kalender gibt es nur im Chat, nie über MCP — `kalender_lesen` läuft hier mit `external: false` und fragt weder Nango noch die Abos.
- **Prompts + resources**: `recherche` und `notebook-antwort` plus die Resources `gruenerator://methode` und `gruenerator://sammlungen` (`routes/mcp-server/methodPrompts.ts`); dazu die Grünerator-Agenten als Prompts, direkt aus `packages/shared/src/agents/mcpProjection.ts` gelesen (`routes/mcp-server/agentPrompts.ts` — der frühere Codegen nach `agents.generated.ts` entfällt, `apps/api` hängt ohnehin an `@gruenerator/shared`). Prompts hängen an keinem Scope: sie sind reiner Text und geben nichts frei. They carry the retrieve-then-cite method to the calling model, which otherwise has none — no tool synthesizes the party-corpus answer for it. **Every protocol line is derived from `agents/langgraph/prompts.ts` via the `mcp` answer surface, never restated.** The two surfaces differ in exactly one thing: in the app the UI renders citations from the references map, so a final source list is forbidden; over MCP the client sees only text, so the list is mandatory. Add a surface parameter rather than a sixth copy of the protocol.
- **Search collections come from `getMcpExposedCollections()`**, NOT from `ALL_COLLECTIONS` in `routes/chat/agents/searchTools.ts`. That constant is the chat agent's allow-list (8 entries) and using it here silently hid every Landesverband from the MCP surface. `gruenerator_get_filters` shares the Recherche page's 30-minute facet cache (`routes/research/researchController.ts`) — the aggregation fans out Qdrant facet queries and is far too costly per tool call.
- **Env**: `MCP_SERVER_ENABLED=true` gates the mount; `BETTER_AUTH_URL` is REQUIRED (OAuth issuer — discovery 500s without it); `MCP_SERVER_PUBLIC_URL` (default `https://mcp.gruenerator.eu` — **das ist zugleich die OAuth-`resource`**, aus der sich der Discovery-Pfad ableitet; eine Änderung entwertet bestehende DCR-Registrierungen), `MCP_SERVER_RATE_LIMIT` (default 60/min).
- **DB**: `ba_oauth_applications` / `ba_oauth_access_tokens` / `ba_oauth_consents` (migration `mcp_oauth_provider_tables.sql`, Drizzle schema `database/schema/oauthProvider.ts` — export keys MUST stay `oauthApplication`/`oauthAccessToken`/`oauthConsent`).

### Claude-Verzeichnis: was jedes Werkzeug einhalten muss

Der Server steht im Connector-Verzeichnis von Claude (Plugin dazu: [netzbegruenung/gruenerator-claude-plugin](https://github.com/netzbegruenung/gruenerator-claude-plugin), eigenes Repo, weil das Verzeichnis das Monorepo als zu groß ablehnt). Anthropic prüft ihn gegen die [Connector-Checkliste](https://claude.com/docs/connectors/building/review-criteria.md); der Wächter dafür ist `connector directory criteria` in `serverFactory.vitest.ts`.

- **Lesen und Schreiben sind getrennte Werkzeuge.** Ein Werkzeug, das über `action` beides kann, wird abgelehnt. Über einem Chat-Werkzeug stehen deshalb bis zu drei MCP-Werkzeuge: der alte Name liest (genau das, was ein Token ohne `content:write` immer sah), `<name>_write` legt an oder ändert, `<name>_delete` löscht. Eine neue Leseaktion gehört in `READS` im Wächter, eine Schreibaktion nie.
- **Jedes Werkzeug hat `title`, `readOnlyHint` und `destructiveHint`.** `registerAiTool` verlangt `title`; `destructive: false` nur für Werkzeuge, die ausschließlich anlegen.
- **Beschreibungen sagen, was das Werkzeug tut und wann es passt, nicht wie sich Claude verhalten soll.** Die Chat-Beschreibungen („NUTZE FÜR …“, Verweise auf Chat-Werkzeuge wie `search_threads`) taugen dafür nicht; wer ein Chat-Werkzeug brückt, gibt eine eigene `description` mit.
- **Keine KI-Bilder.** Werkzeuge, die mit KI-Modellen Bilder, Video oder Audio erzeugen, nimmt das Verzeichnis nicht an. `create_sharepic` bekommt deshalb nur den Freisteller (rembg), nicht die FLUX-Maler: ein Faktenbild fällt auf eine Farbfläche zurück, Infografik-Punkte bleiben ohne Illustration.

### Mit curl testen

```bash
# Discovery
curl -s https://mcp.gruenerator.eu/.well-known/oauth-protected-resource | jq
curl -s https://gruenerator.eu/.well-known/oauth-authorization-server | jq

# Unauthenticated → 401 + WWW-Authenticate challenge
curl -s -D - https://mcp.gruenerator.eu -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# With a token (OAuth access token or api_keys PAT)
curl -s https://mcp.gruenerator.eu \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"whoami","arguments":{}}}'
```

End-to-end OAuth: `npx @modelcontextprotocol/inspector` against the endpoint, or add it as a claude.ai custom connector (`https://mcp.gruenerator.eu`).

- **Deploy**: kein eigener Container mehr — der Server läuft im `api`-Image. Die
  nginx-`mcp.*`-Blöcke leiten Wurzel, `/v2` und `/mcp` auf `/api/mcp-server`; die
  Salt-Kopie im externen Infra-Repo braucht dieselbe Änderung. Bewusst nicht
  übernommen aus dem alten Server: `gruenerator_cache_stats` und
  `get_client_config` (Diagnose- bzw. Einrichtungshelfer — das erledigt die
  Doku-Seite) sowie die `country`-getriebene Mehrsammlungs-Suche (v1s Ersatz für
  ein fehlendes `collection`-Enum, das es hier gibt).

### `structuredContent` + `ref` — Zitieren über Aufrufe hinweg

Suchtools liefern ihr Ergebnis **zweimal**: als Text in `content` und als Objekt in `structuredContent`. Drei Fallen, die ersten drei gegen SDK 1.30 gemessen, die Form des Fehlers (zweiter Punkt) am 10.12.2026 neu gegen `@modelcontextprotocol/server` 2.4.0:

- **`content` wird NICHT abgeleitet.** Wer nur `structuredContent` zurückgibt, liefert `content: []`. Beide bauen, immer.
- **Sobald ein Tool `outputSchema` deklariert, ist `structuredContent` auf jedem ERFOLGREICHEN Pfad Pflicht** — sonst Fehler `Output validation error` — unter SDK v1 ein JSON-RPC-Fehler `-32602`, unter v2 ein Ergebnis mit `isError: true` und diesem Text (`transport.vitest.ts` hält es fest). Fehlerpfade sind ausgenommen: `validateToolOutput` steigt bei `isError` vorher aus. Deshalb nur Felder als required deklarieren, die **jeder** Erfolgszweig setzt (der „keine Treffer"-Zweig hat kein `documentGroups`).
- **Objekt an der Wurzel** — v1 erzwang es (`normalizeObjectSchema`), v2 erlaubt auch Array/String-Wurzeln (2025er-Clients bekommen sie in `{result: …}` gewickelt), wir halten es bei Objekten: Trefferlisten wrappen. Neu in v2: ein Ergebnis mit `structuredContent`, aber ohne `content`, bekommt vom SDK einen JSON-Textblock; wir bauen weiter beides selbst.

`ref` (`buildSourceRef` aus `@gruenerator/query/refs`) ist der stabile Zitatschlüssel, aus der **URL** abgeleitet — nicht aus `document_id`: die fehlt in 4 von 7 befüllten Sammlungen, und wo sie existiert, ist sie inhaltsabgeleitet (`lv_${md5(text)}`) und wechselt bei jeder Textänderung. `rank` gilt nur innerhalb einer Antwort. Zwei Treffer mit gleichem `ref` sind zwei Belegstellen derselben Quelle — kein Fehler. Die Nummerierung macht der Client, nicht der Server: über MCP schreibt er die Antwort, wir haben keinen Vorgangszustand (Gegenstück im Chat: `agenticLoop/sourceRegistry.ts`).

**Wo eine URL erst absolutiert wird (Notebooks), wird der ROHE gespeicherte Wert gehasht** — `absolutizeUrl` hängt `APP_BASE_URL` an, und dasselbe Dokument bekäme sonst auf Test und Prod verschiedene refs.

**Eine Suche, eine Ergebnisform: Passagen (`routes/mcp-server/passageSearch.ts`).** `gruenerator_search` durchsucht in einem Aufruf bis zu fünf Ziele — `collections` und eigene `notebookIds` (die nur mit `content:read`; ohne Person landet eine Notebook-ID in `unavailable`) — und liefert Passagen mit `score` je Chunk, `page`, `charStart`/`charEnd`, `notebookId` und `sourceId`; die beiden letzten gehen unverändert an `notebook_quellen read`/`cite`. `notebooks` `search` und `notebook_quellen find` auf einer Remote-Sammlung laufen über denselben Kern. Ein Ziel, das ausfällt, steht in `unavailable` und wird nie als „keine Treffer“ gezeigt; nur wenn KEIN Ziel durchsucht werden konnte, ist das Ergebnis ein Fehler (ohne `structuredContent`). Der Score je Passage ist `TopChunk.similarity` (seit 12/2026; vorher trug jede Passage den Dokumentwert, und Nachbarabschnitte ohne den Suchbegriff belegten die Spitze). Die fertige Antwort des Grünerators (`runNotebookSearch`) gibt es nur noch mit `notebooks` `search` + `answer=true`, nur für eigene Notebooks: eine Zusammenfassung aus zweiter Hand, die der Client ein zweites Mal zusammenfasst, ohne die Belege zu sehen. Ausgabefelder von `gruenerator_search` sind F0 — `collection` bleibt das erste Ziel, neue Felder nur additiv.

**Filter und Überblick ohne KI, je Ziel zugeschnitten.** `gruenerator_get_filters` nimmt `collection` oder (mit `content:read`) `notebookId`; `filters` und `sortBy` (`relevance`, `date_desc`, `date_asc`) von `gruenerator_search` gelten für jedes Ziel. Eigene Notebooks haben **keine** NLP-Felder — die Anreicherung (`ENRICHMENT_COLLECTIONS`) läuft nur über System-Sammlungen, und `published_at` steht in `documents` nur an einem Teil der Chunks. Ihre Filter kommen deshalb aus der Postgres-Zeile und der Verknüpfung (`services/notebook/notebookFacets.ts`: `source_type`, `document_type`, `gremium`, `tag`, `priority`, `date_from`/`date_to` über Dokumentdatum, sonst Upload) und wählen die Quellen **vor** der Suche aus (`documentIds`); ein unbekannter Filterschlüssel ist ein Fehler, nie ein stilles Übergehen. Die Priorität wirkt im Notebook-Ziel zusätzlich als `priorityBoost` in der Sortierung, wie im Notebook-Chat. `sortBy=date_*` ordnet die relevantesten Treffer nach Datum, holt aber nicht die neuesten Quellen — dafür filtert man den Zeitraum. `notebooks action="overview"` (`notebookOverviewMcp.ts`) liest bei System-Sammlungen die Übersicht der Notebook-Seite (`getNotebookOverview`, 12 h Cache; ein kalter Lauf dauerte für `berlin` am 18.12.2026 rund 30 s) und zählt bei eigenen Notebooks die Felder der Quellen.

**Nicht jedes Tool braucht ein `outputSchema`.** `notebooks` hat bewusst keins: `list`/`rename`/`delete` samt confirm-Rückfrage passten in keine gemeinsame Hülle — `registerAiTool` reicht nur Text durch, jeder übersehene Erfolgszweig wäre ein `-32602` auf einem funktionierenden Tool. Der `ref` steht dort in der Treffer- bzw. Quellenzeile. Dieselbe Überlegung hält `whoami` und `umfragen` schemafrei: daraus zitiert niemand.

### Sharepics über MCP: `create_sharepic` + Widget (MCP Apps)

**Der Server entwirft, der Browser zeichnet.** `create_sharepic` (Scope `content:write`, `routes/mcp-server/sharepicApp.ts`) ruft `draftSharepic` wie die Chat-Kreation und gibt nur den Entwurf zurück: `structuredContent` = `{spec, attributions, brief, photoUrls, appBase}`, kein Bild — Hosts kappen Tool-Ergebnisse bei ~150k Zeichen. Gezeichnet wird im `ui://gruenerator/sharepic.html`-Widget mit demselben Renderer wie im Studio (`composeCreatorSharepic` → `renderPreviews`), geprüft über das App-only-Werkzeug `sharepic_review` (Vision-Review, Patch-Schleife `reviseWithReview`), gespeichert über `sharepic_save` (`services/sharepicCreator/saveWidgetSharepic.ts`: ungebundenes Canvas mit Vorschaubild in der Mediathek, „Über MCP erstellt“). Danach öffnet „Im Studio öffnen“ das Canvas per `openLink`. Hosts ohne MCP Apps sehen nur den Text des Entwurfs. **Auswahl beim Client:** `form` (alle Formen außer Faktenbild, das eine gemalte Szene braucht) geht als `named` an `draftSharepic`, `assertMaterial` bleibt der Riegel; `vorlage` (Id aus `sharepic_vorlagen`, nur das eigene Land) füllt die Vorlage über `draftFromVorlage` (`services/sharepicCreator/vorlageDraft.ts`), dieselbe Funktion wie der Chat. Die Alternativen des Entwurfs stehen im Ergebnistext, damit der Client sie anbieten kann. Die Spec schreibt der Client bewusst nie selbst: `validateDraft` prüft Zahlen und Daten gegen den Auftrag, und Styleguide wie Beispiele bleiben intern. **Überarbeiten:** jeder Entwurf liegt 24 h in Redis (`services/sharepicCreator/mcpDraftStore.ts`, Schlüssel je Person, Kennung `sharepic-draft:<id>` im Ergebnistext und als `structuredContent.entwurf`); `sharepic_ueberarbeiten(entwurf, wunsch)` ruft `draftSharepic` mit dem Entwurf als `current` und `reportUnmet`, legt das Ergebnis unter einer neuen Kennung ab und zeigt dasselbe Widget. Die Prüfung im Widget bekommt den bisherigen Auftrag plus „Änderung: …“ (gedeckelt auf 2000 Zeichen). Ein gespeichertes Design lässt sich so nicht überarbeiten: Editor-Änderungen stehen nicht in der Spec.

- **Die Hülle lädt den Web-Build nach.** Die Resource ist eine kleine HTML-Seite mit `<base href="${APP_BASE_URL}/">`; sie liest `/mcp/sharepic-widget.json` (`{entry}`, ungecacht) und importiert den Eintrag. Der `<base>` lässt jeden wurzelrelativen Pfad des Bundles (`/assets/js/…`, `/emoji/`, `/illustrations/`, `/api/fonts`) auf der Web-Origin landen; dafür steht sie in `_meta.ui.csp.baseUriDomains`, dazu `resourceDomains` (App + `images.unsplash.com`) und `connectDomains`.
- **Eigener Build-Durchgang**, nicht zweiter Eingang des App-Builds: `build:mcp-widget` (`MCP_WIDGET_BUILD=1`, hängt am `build`-Skript) schreibt in dasselbe `build/` und erzeugt das Manifest. Als zweiter Eingang landete das Widget über die `$initial`-Chunk-Gruppen in `boot-app` neben `src/index.tsx` — es hätte beim Laden die ganze App in der Sandbox gestartet. Der Eintrag meldet sich über `globalThis.GrueneratorSharepicWidget`, weil App-Builds Entry-Exporte verwerfen dürfen.
- **Die Sandbox hat keine Sitzung.** Fotos kommen deshalb als signierte Adressen (`widgetPhotoUrls.ts`): Freigestellte Fotos als `/api/thumbs/media/…` (gemalte KI-Szenen gibt es über MCP nicht, siehe oben), Stock- und Vorlagen-Fotos als Art `sharepic-photo` (F0, Id = base64url der Ref), Live-Stock direkt von Unsplash. Ins gespeicherte Canvas kommen die **gewohnten relativen** Pfade (`chatMintBody`), nie die signierten. Die fertigen Bilder eines freien Sharepics (`gestaltung: 'frei'`) lädt das Widget unter `/api/thumbs/sharepic-frei/<id>`: Die Id ist zufällig und selbst die Berechtigung, sie verfällt mit dem Entwurf nach 24 Stunden (`freehand/imageStore.ts`).
- **CORS nur für feste Sandbox-Origins** (`config/mcpAppCors.ts`: `*.claudemcpcontent.com`, `*.web-sandbox.oaiusercontent.com`): die API für `/api/fonts/` und `/api/thumbs/`, das nginx im Web-Image für `/assets/`, `/illustrations/`, `/emoji/` und `/mcp/sharepic-widget.json` (Snippet `mcp-app-cors.conf` im `apps/web/Dockerfile`). ggraphic lädt Bilder mit `crossOrigin`, ohne ACAO bleibt jedes Bild leer; dasselbe gilt für die Ton-Messung der Fotos (`photoTone.ts`). **Salt:** das vorgelagerte nginx der Instanz darf diese Header weder streichen noch überschreiben, und `/mcp/` muss zum Web-Container durchgehen — nach dem ersten Deploy auf beta mit `curl -H 'Origin: https://x.claudemcpcontent.com' -I https://beta…/mcp/sharepic-widget.json` prüfen.
- **Offen:** ob ChatGPT `baseUriDomains` (und damit den `<base>`-Trick) umsetzt, ist ungeprüft; claude.ai ist live gemessen.
- **Lokal testen ohne Host:** eine Host-Seite, die das postMessage-Protokoll spricht (`ui/initialize` beantworten, nach `ui/notifications/initialized` ein `ui/notifications/tool-result` mit Entwurf schicken, `tools/call` für `sharepic_review`/`sharepic_save` stubben), lädt die Hülle von einer zweiten Origin in ein iframe; `build/` von einer dritten Origin mit ACAO für die Hüllen-Origin ausliefern. Die Hülle selbst erzeugt `sharepicWidgetHtml(appBase)`.

### Collections (single source of truth + runtime catalog)

Collections are defined **once** in `apps/api/config/systemCollectionsConfig.ts` (`SYSTEM_COLLECTIONS`, keyed by `-system` id, carrying `key`/`qdrantCollection`/`mcpExposed`/`agentOnly` + per-field `mcpHidden`). `COLLECTION_MAP` and the MCP catalog derive from it — do **not** hand-maintain a parallel list. Adding a collection = one edit here.

Der Server liest sie in-process (`getMcpExposedCollections()` → `routes/chat/agents/directSearchExecutors.ts`). Den früheren Laufzeit-Katalog über `GET /api/v1/collections` samt `GRUENERATOR_API_URL` braucht es nicht mehr — er war die Folge davon, dass der alte Paketserver ohne Zugriff auf die Konfiguration baute.

## Spec revision 2026-07-28 — readiness

**Seit dem 10.12.2026 läuft der eingehende Server auf dem v2-SDK** (`@modelcontextprotocol/server`
2.4.0, Spec 2026-07-28, Issue #6457). `routes/mcp-server/index.ts` baut je POST einen
`createMcpHandler(factory, { legacy: 'stateless', responseMode: 'json' })`; `legacy: 'stateless'`
bedient 2025er-Clients (claude.ai, ChatGPT) weiter wie bisher: frischer `McpServer` je Anfrage,
keine Session-ID, GET/DELETE → 405. 2026-07-28-Clients (Umschlag in `_meta`, `server/discover`)
bedient derselbe Handler. **`legacy: 'reject'` nicht setzen**, solange Konnektoren 2025 sprechen.
Express hat den Body schon geparst; `index.ts` baut daraus die Web-`Request` (`toWebRequest`) und
reicht `parsedBody` mit — den Node-Adapter `@modelcontextprotocol/node` brauchen wir nicht (er zöge hono nach).

Der **ausgehende** Client (`services/mcp/UserMCPClient.ts`, `routes/chat/agents/managedMcpCatalog.ts`,
`services/bundestag/BundestagMCPClient.ts`) bleibt vorerst auf `@modelcontextprotocol/sdk` v1 (`@modelcontextprotocol/client`
wäre das Gegenstück); das v1-Paket bleibt dafür installiert.

Gemessen gegen 2.4.0, nicht angenommen:

- Der 2025er-Pfad antwortet als SSE-Ereignis (`text/event-stream`, ein `message`), auch mit `responseMode: 'json'`
  — die Option gilt nur für den modernen Pfad. Vorher: `enableJsonResponse` (JSON). Beides ist gültiges Streamable HTTP.
- Der moderne Pfad verlangt im `_meta` `protocolVersion`, `clientCapabilities` und `clientInfo` sowie die Header
  `MCP-Protocol-Version`, `Mcp-Method` (und `Mcp-Name` bei `tools/call`); sonst 400/-32602 bzw. -32020.
- `McpServer`-Roh-Shapes (`inputSchema: { q: z.string() }`) gehen weiter durch eine als veraltet markierte
  Überladung; Umstellen auf `z.object({…})` ist ein eigener, mechanischer Schritt.
- `LATEST_PROTOCOL_VERSION` aus `@modelcontextprotocol/server` steht weiter auf `2025-11-25` (die Liste der 2025er-Versionen);
  2026-07-28 nennt erst `server/discover` (`supportedVersions`). Wer einen Kanarienvogel braucht, prüft das dort.

| Change | Owner | Our posture |
| --- | --- | --- |
| Remove `initialize` + `notifications/initialized` | SDK | **Done** — der Handler bedient 2026-07-28 ohne Handshake, 2025er-Clients weiter mit. |
| `server/discover` | SDK | **Done** (v2-Handler). |
| `subscriptions/listen` | SDK | Vom Handler bedient, aber ohne Nutzen: wir deklarieren keine Abos; je Anfrage ein eigener Handler (Auth-Kontext), also keine geteilte Event-Bus-Instanz. |
| MRTR / `InputRequiredResult`, `resultType` | SDK | **Done** im SDK; unsere Werkzeuge nutzen es nicht. |
| Remove `Mcp-Session-Id` | SDK | **Already aligned** — see below. |
| Remove SSE resumability / `Last-Event-ID` | SDK | **Already aligned** — no event store anywhere. |
| `CacheableResult` (`ttlMs`, `cacheScope`) | SDK | Im SDK (`ttlMs: 0`, `cacheScope: private` im modernen Pfad); `cacheHints` je Werkzeug bewusst ungenutzt. |
| `Mcp-Method` / `Mcp-Name` request headers | SDK | **Done** im SDK. |
| Error-code allocation policy | us | **Done** — see below. |
| Resource-not-found `-32002` → `-32602` | us | **Done** — die Resource-Handler werfen `-32602` (`ProtocolErrorCode.InvalidParams`). |
| Deprecate Roots / Sampling / Logging | us | No-op: neither server uses any of them. |
| Deprecate HTTP+SSE transport | us | Der Server ist Streamable-HTTP only. The outbound `UserMCPClient` keeps an SSE path for third-party servers whose URL ends in `/sse` — **deliberate back-compat**, not to be removed. |
| `iss` in authorization responses (RFC 9207) | mixed | Outbound client: **done** (validated in `McpOAuthService`). Als AS: **live** — Better Auth 1.7 meldet `authorization_response_iss_parameter_supported: true` (Prod, 10.12.2026 geprüft). |
| `application_type` on DCR (SEP-837) | mixed | Outbound client: **done** (sends `web`). Als AS: ungeprüft seit Better Auth 1.7 — `registerMcpClientBodySchema` kannte das Feld nicht. |
| DCR deprecated in favour of Client ID Metadata Documents | Better Auth | **Live** — `@better-auth/cimd` (`config/betterAuth.ts`), Prod meldet `client_id_metadata_document_supported: true`; DCR bleibt daneben. |

**Two places we are already conformant — do not "fix" them backwards:**

1. **Stateless, no session id.** Der Server lässt `sessionIdGenerator` weg und baut
   pro POST einen frischen `McpServer`; `GET`/`DELETE` → 405. Genau das hält die
   Werkzeug-Erkennung von claude.ai und ChatGPT am Laufen, und es ist die
   Richtung, die 2026-07-28 festschreibt.
2. **No SSE resumability.** No event store, no `Last-Event-ID`.

**Error codes.** The revision splits the server-error range: `-32000..-32019`
implementation-defined, `-32020..-32099` reserved for the spec. Both servers now
keep their codes in the lower window (rate limiting moved `-32029` → `-32003`);
die Konstanten stehen oben in `apps/api/routes/mcp-server/index.ts`.

**Known cosmetic mismatch:** the SDK's `McpServer` unconditionally registers
`tools.listChanged: true` and fires `sendToolListChanged()` on every
`registerTool`, even though a stateless transport can never deliver the
notification. Not worth working around.

**Wächter:** `apps/api/routes/mcp-server/transport.vitest.ts` fährt Anfragen eines 2025er- und eines
2026-07-28-Clients durch den echten Router und den v2-Handler (Werkzeugliste, `server/discover`, 401, 405,
Fehlerform bei fehlendem `structuredContent`). Er ersetzt den früheren Kanarienvogel `protocol-version.vitest.ts`,
der an `LATEST_PROTOCOL_VERSION` des v1-Pakets hing. Nicht geprüft: das Verhalten echter claude.ai-/ChatGPT-Konnektoren
nach dem Wechsel — nach dem Deploy einmal die Werkzeugliste in beiden öffnen.
