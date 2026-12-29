# Greendesk lokal starten

Greendesk ist ein zweites Produkt aus diesem Repo. Es braucht eigene Daten: nie die
Grünerator-Datenbank und nie das gemeinsame Qdrant verwenden. Die übliche `apps/api/.env`
zeigt bei `QDRANT_URL` auf den gemeinsamen Server, deshalb unbedingt überschreiben.
Dasselbe gilt für `UPLOADS_DIR`: Die Aufräumjobs löschen Dateien, zu denen die eigene Datenbank keine
Zeile kennt. Im Upload-Ordner des Grünerators wären das alle.

Einmalig (Postgres- und Redis-Container der Grünerator-Entwicklung laufen schon):

```bash
docker exec gruenerator-postgres-1 sh -c 'createdb -U "$POSTGRES_USER" greendesk_dev'
```

```bash
docker run -d --name greendesk-qdrant -p 127.0.0.1:6343:6333 qdrant/qdrant:latest
```

API auf Port 3101, aus `apps/api`. Liegt dort keine `.env` (Worktree), `DOTENV_CONFIG_PATH` auf die
Datei im Haupt-Checkout setzen; nicht per `source` laden, sie ist kein gültiges Shell-Skript. Nach
einem Testlauf mit den 27 Fragen ist das Tageskontingent (50) schnell leer, dann
`DAILY_AI_REQUESTS=500` dazusetzen.

```bash
UPLOADS_DIR=$HOME/greendesk-uploads PRODUCT=greendesk INSTANCE_ID=greendesk-local PRIMARY_DOMAIN=localhost PORT=3101 POSTGRES_DATABASE=greendesk_dev REDIS_URL=redis://localhost:6379/5 QDRANT_URL=http://localhost:6343 QDRANT_API_KEY=local QDRANT_BASIC_AUTH_USERNAME= QDRANT_BASIC_AUTH_PASSWORD= npx tsx --conditions=development server.ts
```

Web auf Port 3030, aus `apps/web`:

```bash
VITE_INSTANCE_ID=greendesk-local VITE_DEV_PORT=3030 VITE_DEV_API=http://localhost:3101 npx vite
```

Hocuspocus für Dokumente, Tabellen und Boards, aus `services/hocuspocus`: mit `PRODUCT=greendesk`, eigenem
Port und derselben Datenbank wie die API starten. Das Web findet ihn über `VITE_DEV_HOCUSPOCUS`
(z. B. `ws://localhost:1340`), die API über `HOCUSPOCUS_INTERNAL_URL` und `HOCUSPOCUS_INTERNAL_TOKEN`.
`HOCUSPOCUS_ENABLED=true` an der API weglassen, sonst startet sie einen zweiten.

Für den Dev-Login zusätzlich `VITE_E2E_AUTH_BYPASS=true` und `VITE_DEV_AUTH_BYPASS_TOKEN` setzen,
passend zu `ALLOW_DEV_AUTH_BYPASS` und `DEV_AUTH_BYPASS_TOKEN` der API.

Testfragen, 27 Stück, gegen die laufende API:

```bash
EVAL_BASE_URL=http://localhost:3101 pnpm --filter @gruenerator/api eval:greendesk
```

Die Fragen liegen in `apps/api/evals/greendesk/`, nicht in `evals/corpus/`: Was dort liegt, zählt
in die Klassifikator-Baseline des Grünerators.

Verbundene Cloud-Ordner gleicht `POST /api/internal/wolke-watch/run` ab (mit `ADMIN_TOKEN`). Die
Greendesk-Instanz braucht dafür einen eigenen stündlichen Aufruf.
