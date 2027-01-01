# CLAUDE-routing.md

Express 5 route typing, AI client access, and locale-aware backend code.

## Express 5 Route Typing

Express 5 changed `req.params` from `string` to `string | string[]`. Declare params explicitly.

**POST/PUT/PATCH with `validateBody`:**

```typescript
import { z } from 'zod';
import { validateBody, type TypedRequest } from '../../middleware/validateBody.js';

const mySchema = z.object({ title: z.string(), draft: z.boolean().optional() });

router.post('/:id', validateBody(mySchema), async (req: TypedRequest<z.infer<typeof mySchema>, { id: string }>, res: Response): Promise<void> => {
  const { title, draft } = req.body;  // typed by Zod
  const { id } = req.params;          // typed by generic P
  req.user?.id;                        // available (TypedRequest includes user)
});
```

> **NEVER intersect `TypedRequest` with `& AuthenticatedRequest` or `& Request`.** Express `body: any` absorbs typed body. `TypedRequest<T, P>` already includes `user?`, `mobileAuth?`, `jwtToken?`, `sessionID?`.

**GET/DELETE (no body):**

```typescript
router.get('/:id', async (req: AuthRequest<{ id: string }>, res: Response) => {
  const { id } = req.params; // correctly typed as string
});
```

Custom request types (`AuthRequest`, `AuthenticatedRequest`) accept optional params generic `P`. For complex params, use `getParam()` from `utils/params.js`.

## Zugriff auf das Modell

Eine Tür: `services/ai/generate.ts`. Kein Client im Request, kein
`app.locals.aiClient` — beides ist seit dem 16.08.2026 weg (Welle 3 der
Fassaden-Migration).

```typescript
import { aiText } from '../../services/ai/generate.js';

const antwort = await aiText({ lane: 'rede', system, prompt, temperature: 0.4 });
```

`aiText` liefert einen String und **wirft**, wenn kein Provider der Kette
geantwortet hat (`NoAnswerError`, ein `AiProviderError` mit `code`/`retryable`).
Für strukturierte Werte `aiObject`, für echtes Tool-Calling `aiTools`.

Zwei Fallen beim Umzug einer alten Aufrufstelle:

- Ein `type` **ohne** Zeile in `AI_LANES` landet auf `default` und wird als
  Versehen protokolliert. Wer bewusst woanders hin will, nimmt `AiCall.pinned`
  (ein Stufenname aus `intermediateLanes.ts` oder ein Provider/Modell-Paar).
- `response_format: {type:'json_object'}` heisst auf der Fassade `json: true`.
  Weglassen macht erzwungenes JSON still wieder zu einer Prompt-Bitte.

## Locale-Aware Backend Code

Platform serves German (`de-DE`) and Austrian (`de-AT`) users. Never hardcode party names or collection lists.

1. **Party name**: Use `{{partyName}}` in prompts — replaced by `localizePlaceholders()`. Also: `{{partyNameShort}}`, `{{partyNameGenitive}}`.
2. **Qdrant collections**: Filter by locale. Austrian: `oesterreich_gruene_documents`, `gruene_at_documents`. German: `grundsatz_documents`, `bundestag_content`, `kommunalwiki_documents`, `gruene_de_documents`.
3. **Web search**: Never hardcode party name. Use locale-aware name or omit.
4. **`enrichRequest(body, options, req)`**: `req` must be 3rd argument (not inside options).
5. **Ein direkter `aiText`-Aufruf**: Bypasses localization. Prefer `assemblePromptGraphAsync` or call `localizePlaceholders()` manually.

Utilities in `services/localization/index.ts`: `extractLocaleFromRequest(req)`, `localizePlaceholders(text, locale)`, `getDefaultCollectionsForLocale(locale)`.

## Admin-Flächen und ihr Gatter

Jede Admin-Fläche fährt dieselbe Bauform, und zwar aus einem Grund: `requireAuth`
am Präfix in `routes.ts` deckt **nur die Anmeldung** ab. Die Rolle prüft jeder
Handler selbst mit `requireInstanceAdmin(userId, email)` (`utils/adminAuthz.ts`) —
`ADMIN_EMAILS` oder `profiles.is_admin`. Der Frontend-Wächter
`RequireAdmin type="instanceAdmin"` (`apps/web/src/features/admin/components/RequireAdmin.tsx`)
ist Bequemlichkeit, kein Schutz.

**Admin-Parameter an normalen Endpunkten** (Beispiel: `?land=de-AT|de-DE` an den
Vorlagen-Listen, `services/sharepicVorlagen/vorlagenLocale.ts`) werden für alle
anderen **still ignoriert**, nicht mit 403 beantwortet: die Antwort ist dann genau
die ohne Parameter, ein Fehler schützte nichts. Geprüft wird mit dem stillen
`isInstanceAdmin` (kein Warn-Log), und nur, wenn der Parameter etwas ändern würde.

| Fläche | Präfix | Router |
|---|---|---|
| Vorlagen-Moderation | `/api/auth/admin/vorlagen` | `routes/auth/adminVorlagenContractRouter.ts` |
| Rezepte-Sichtbarkeit | `/api/auth/admin/skills` | `routes/skills/skillVisibilityContractRouter.ts` |
| Agenten-Sichtbarkeit | `/api/auth/admin/agents` | `routes/agents/agentVisibilityContractRouter.ts` |
| Instanz-Überblick | `/api/auth/admin/bgst` | `routes/admin/instanceAdminOverviewContractRouter.ts` |
| Landesverbands-Zuordnung | `/api/auth/admin/landesverbaende` | `routes/admin/lvAdminAssignmentContractRouter.ts` |
| **Chunk-Inspektor** | `/api/auth/admin/chunk-inspector` | `routes/admin/chunkInspectorContractRouter.ts` |
| Tabellen-Reparatur (`/admin/tabellen`: Quellen mit übersehenen Tabellen finden und über „Neu indexieren" einreihen; Liste ohne Titel/Dateinamen) | `/api/auth/admin/table-repair` | `routes/admin/tableRepairContractRouter.ts` |
| Konnektor-Test (Google/Microsoft über Nango, `/admin/konnektoren`) | `/api/auth/admin/connector-test` | `routes/admin/connectorTestContractRouter.ts` |
| Grünerator Wrapped (`/admin/wrapped`: Stand je Story, Abdeckung prüfen, rechnen, veröffentlichen; Logik `services/wrapped/compute.ts`) | `/api/auth/admin/wrapped` | `routes/admin/adminWrappedContractRouter.ts` |
| Meldungen (`content_reports`, je Ziel gruppiert; Auto-Ausblenden ab 3 Meldenden) | `/api/auth/admin/reports` | `routes/admin/adminReportsContractRouter.ts` |
| Next (`/admin/next`: je Funktion und Land die Stufe Nur Admins / Next / Alle, dazu Anfragen auf Vorabzugang je Person freischalten; gespeichert werden nur Abweichungen von `DEFAULT_STAGES`, Tabelle `early_access_stages`; Zugang beantwortet nur `hasEarlyAccess` in `services/earlyAccess/`) | `/api/admin/early-access` | `routes/earlyAccess/earlyAccessContractRouter.ts` |
| Support (`/admin/support/<threadId>`: ein Thread je Anliegen, Umschalter Offen/Erledigt, unbeantwortete zuerst; die Person sieht Antworten nur als „Grünerator-Support“; Nutzerseite `/api/support`, `routes/support/supportContractRouter.ts`) | `/api/auth/admin/support` | `routes/admin/adminSupportContractRouter.ts` |

**Der Chunk-Inspektor** (`/admin/chunks/:documentId?collection=…`, #3123) zeigt zu
einem Dokument, was der Abruf tatsächlich gespeichert hat: die Chunks in ihrer
Reihenfolge mit `page_number`, `quality_score`, Zeichenzahl, Tabellen-Erkennung
und Vektor-Auskunft, dazu ein Suchfeld, das die Produktions-Suche fährt und die
Treffer dieses Dokuments markiert. Drei Dinge daran sind absichtlich so und
sollten nicht „aufgeräumt" werden:

- **Er rechnet nichts nach.** Ein Feld, das kein Schreiber in die Nutzlast legt,
  erscheint als „nicht gespeichert". Bei Nutzerdokumenten sind das `quality_score`
  und `page_number` — die Nutzlast in
  `services/document-services/DocumentSearchService/vectorOperations.ts` trägt sie
  nicht, obwohl `smartChunkDocument` sie berechnet. Genau dieser Unterschied zu den
  Scraper-Sammlungen ist der Befund, den die Seite sichtbar machen soll; eine
  nachgerechnete Zahl würde ihn verdecken.
- **Er umgeht den Qualitätsfilter nicht.** Die Suche fährt
  `NotebookQAService.getSearchContext` unverändert. Die Liste zeigt
  `quality_score` neben der Abrufschwelle (`QUALITY_MIN_RETRIEVAL`, Vorgabe 0,4) und
  markiert Chunks darunter als „unter Abrufschwelle — nie abrufbar".
- **Bei Systemsammlungen ist die Suche nicht eingeschränkt.** Dort fragt der
  Abrufdienst `getDocumentIdsFn` gar nicht; die Suche läuft über die ganze Sammlung,
  die Antwort trägt `scoped: false`, und die Seite beschriftet das wörtlich. Bei
  Nutzer-Notebooks greift `getDocumentIdsFn` — dann läuft der Aufruf mit der Kennung
  der **Eigentümerin**, weil `checkNotebookAccess` einen Instanz-Admin nicht als
  Mitglied kennt.
