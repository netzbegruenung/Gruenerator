# Gebündelte Sidecars (Computer-Use, Phase 4/5)

Die Desktop-App bündelt die MCP-Server als Tauri-Sidecars (`bundle.externalBin`
in `tauri.conf.json`). Die Binaries liegen NICHT im Git — sie werden mit
`scripts/fetch-sidecars.sh` gepinnt heruntergeladen und per SHA-256 geprüft.

| Sidecar         | Projekt                                    | Lizenz | Pin (Version)         |
| --------------- | ------------------------------------------ | ------ | --------------------- |
| `browser-mcp`   | github.com/BrowserMCP/mcp (`packages/mcp`) | MIT    | siehe `checksums.txt` |
| `agent-desktop` | github.com/vercel-labs/agent-desktop       | MIT    | siehe `checksums.txt` |

## Ablauf (Release)

1. Reale Versionen in `scripts/fetch-sidecars.sh` pinnen und die SHA-256 der
   Artefakte in `checksums.txt` festschreiben.
2. Repo-Variable `COMPUTER_USE_SIDECARS=true` setzen — erst dann führt
   `.github/workflows/desktop-release.yml` den Fetch-Schritt aus und merged
   `tauri.release.conf.json` (externalBin) in den Build. Ohne die Variable
   bleibt der Release ein regulärer Build ohne Sidecars.
3. `scripts/fetch-sidecars.sh` lädt die gepinnten Artefakte für
   `aarch64-apple-darwin` und `x86_64-apple-darwin` (Pilot: macOS-Direktdownload)
   nach `binaries/browser-mcp-<target>` bzw. `binaries/agent-desktop-<target>`
   und verifiziert `checksums.txt`. Platzhalter-Versionen verweigert das Skript.
4. Tauri legt pro Target-Triple automatisch `<name>-<target-triple>` ab; die
   App findet sie unter `resource_dir/binaries/…` (Fallback: Env
   `GRUENERATOR_BROWSER_MCP_BIN` / `GRUENERATOR_AGENT_DESKTOP_BIN` für Dev).
5. Signierung läuft über die bestehenden Release-Workflows
   (`.github/workflows/desktop-release.yml`, Azure Trusted Signing) — die
   Sidecars werden mit dem App-Bundle signiert/notarisiert.

## Dev (ohne Bundle)

Im Dev-Modus (`tauri dev`) fehlen die gebündelten Binaries; stattdessen Env:

```sh
GRUENERATOR_BROWSER_MCP_BIN=./node_modules/@browsermcp/mcp/bin/mcp.js \
GRUENERATOR_AGENT_DESKTOP_BIN=./agent-desktop \
pnpm tauri dev
```

Hinweis: Lizenzen (MIT) und Prüfsummen werden beim Pinnen in `checksums.txt`
festgeschrieben; vor jedem Release gegen Upstream verifizieren.
