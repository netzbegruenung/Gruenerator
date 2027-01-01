# Greendesk: Wer sieht wen und was

Stand 24.12.2026. Auf Greendesk teilen sich fremde Organisationen eine Instanz. Alle Regeln hängen an
`CURRENT_PRODUCT.publicContent` (`false` bei Greendesk); der Grünerator verhält sich unverändert.

**Sichtbar** ist für eine Person, wer mit ihr ein aktives, nicht gelöschtes Projekt teilt (nicht das
System-Projekt) oder Zugriff auf dasselbe Dokument hat. Eine Definition:
`apps/api/services/user/personVisibility.ts`.

**Freigabe per Link** (`share_mode = 'authenticated'` bzw. der öffentliche Dokument-Link) bleibt: Wer die
Id oder den Link hat, darf öffnen. Verzeichnisse und Suchen über Fremde gibt es nicht.

## Personen

| Endpunkt | Grünerator | Greendesk |
|---|---|---|
| `GET /api/users/search` | Namensteil über alle Konten, E-Mail exakt | Namensteil nur über Sichtbare; Fremde nur über die exakte Adresse, dann nur Id und Name |
| `POST /api/users/batch` | alle Ids | nur Sichtbare. Die E-Mail entfernt PR #6936 für beide Produkte |
| `GET /api/docs/:id/permissions` (REST und Vertrag) | Zugriffsliste mit E-Mails | fremde E-Mails nur für die Person, die das Dokument angelegt hat |
| `GET /api/auth/groups/:id/members` | Mitglieder | unverändert (gemeinsames Projekt) |
| `GET /api/users/:id/…` Profilbild | per Id | unverändert |

## Projekte

| Endpunkt | Greendesk |
|---|---|
| `GET /api/auth/groups/discover` | leer |
| `PUT …/:groupId/visibility` mit `is_public` | 403 (`setGroupVisibility`, gilt auch für Chat und MCP) |
| Beitrittsanfrage | wie „nicht öffentlich“ (400); Beitritt nur per Einladung |
| Projektsuche per Name (`findGroups`) | nur eigene Projekte |

## Notebooks, Agents, Rezepte, Prompts

| Endpunkt | Greendesk |
|---|---|
| Öffentliche Notebook-Liste (`listPublicNotebooksForViewer`) | leer |
| `is_public` setzen (Teilen-Route, Anlegen, Bearbeiten) | 403 |
| Öffentliche Agents (Liste, Auflösung über `identifier`) | leer bzw. nichts; Id und Slug-Link bleiben |
| `is_public` für Agents und Rezepte | 403 |
| Öffentliche Rezepte (Liste, Zweig „öffentlich“ der Sichtbarkeit) | nichts; Link über Id oder Slug bleibt |
| `GET`/`POST /api/auth/…public_prompts` | leer |
| Prompt mit `is_public` anlegen oder ändern | 403 |
| `POST /api/auth/saved_prompts/:id` | 404, wenn die Person dahinter nicht sichtbar ist |
| `GET /api/user-agents/mentionable` | unverändert: eigene und über Projekte geteilte |

## Chat und Dokumente

| Stelle | Greendesk |
|---|---|
| Thread-Liste, Chat-Suche, Zugriff auf Threads (API und Hocuspocus) | `chat_threads.is_public` zählt nicht |
| `@`-Erwähnung von Dokumenten | `is_public` zählt nicht |
| Terminumfragen | hängen am Link: Mit Konto sieht man, wer wann kann, ohne Konto nur Zahlen und den Namen der Person, die gefragt hat. Anlegen dürfen alle, nicht nur Admins |
| Globale Suche | sucht schon nur eigene Chats |
| Vektorsuche mit fremden `documentIds` | schon vorher gesperrt: `authorizeDocumentScope` (Chat), Besitzprüfung in `/api/documents` |
| Kommentare an Beiträgen, Inhalte melden, Mediathek (Bilder auf Folien), Konnektoren, verbundene Cloud-Ordner, Papierkorb, Benachrichtigungen, Support, Gedächtnis | hängen an Besitz, Projekt oder Link; unverändert |

## Was Fremde noch sehen können

- **Wer die exakte E-Mail-Adresse kennt**, erfährt, dass es das Konto gibt, und den Anzeigenamen.
- **Wer einen Link hat**, sieht den Inhalt samt Namen der Autor*innen. Ein geöffnetes Link-Dokument trägt die
  Person in die Zugriffsliste ein; danach gelten beide als füreinander sichtbar (Name, Profilbild).
- **Zugriff vergeben per Id** (`POST /api/docs/:id/permissions`) braucht keine Zustimmung und macht die
  Person sichtbar. Ids gibt es nur über exakte Adresse, Link oder gemeinsames Arbeiten.
- **Profilbild per Id** ist ohne Prüfung abrufbar.
- **E-Mail in `/batch`**, bis PR #6936 gemergt ist (dann nur noch für niemanden).

## Offen, außerhalb dieser Änderung

- Die Teilen-Dialoge (`packages/docs`, `apps/web`) zeigen die „Öffentlich“-Schalter noch.
- Hocuspocus liest `PRODUCT` aus der Umgebung; das Greendesk-Image muss die Variable setzen, sonst gilt dort
  die Grünerator-Regel.
- `apps/api/routes/chat/agents/agentLoader.ts` lädt öffentliche Prompts weiter über ihre Id. Neue
  öffentliche Prompts können auf Greendesk nicht entstehen.
- Die Mediathek (`/api/media`) hat keine Speichergrenze je Person; Bilder dort sind über ihren Link ohne
  Anmeldung abrufbar.
