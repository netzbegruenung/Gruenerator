#!/usr/bin/env bash
# Lädt die gepinnten Computer-Use-Sidecars (BrowserMCP + agent-desktop) für den
# Release-Build und verifiziert die SHA-256-Prüfsummen aus ../src-tauri/binaries/checksums.txt.
#
# Pilot: macOS-Direktdownload (aarch64 + x86_64). Windows/Linux folgen nach
# eigenen UI-Automation-/AT-SPI-Tests (Plan Phase 4/5, Arbeitspaket 6).
set -euo pipefail

cd "$(dirname "$0")/../src-tauri/binaries"

# Gepinnte Versionen — siehe README.md. Pro Target-Triple ein Artefakt.
# Platzhalter "0.1.0" = noch kein echter Pin: das Skript verweigert den Download,
# damit kein regulärer Release versehentlich Platzhalter-Artefakte bündelt.
# Wird nur noch über vars.COMPUTER_USE_SIDECARS=true im Release-Workflow aufgerufen.
BROWSER_MCP_VERSION="0.1.0"   # TODO: beim ersten Pin auf die reale Release-Version setzen
AGENT_DESKTOP_VERSION="0.1.0" # TODO: beim ersten Pin auf die reale Release-Version setzen

for v in "$BROWSER_MCP_VERSION" "$AGENT_DESKTOP_VERSION"; do
  if [[ "$v" == "0.1.0" ]]; then
    echo "FEHLER: Platzhalter-Version $v — erst reale Versionen in fetch-sidecars.sh pinnen" >&2
    echo "und checksums.txt befüllen, dann vars.COMPUTER_USE_SIDECARS=true setzen." >&2
    exit 1
  fi
done

TARGETS=(aarch64-apple-darwin x86_64-apple-darwin)

fetch() {
  local name="$1" version="$2" target="$3" url="$4"
  local out="${name}-${target}"
  echo "==> ${name} ${version} (${target})"
  curl -fsSL "$url" -o "$out"
  chmod +x "$out"
  echo "$out" >> /dev/null
}

for target in "${TARGETS[@]}"; do
  fetch browser-mcp "$BROWSER_MCP_VERSION" "$target" \
    "https://github.com/BrowserMCP/mcp/releases/download/v${BROWSER_MCP_VERSION}/browser-mcp-${target}.tar.gz"
  fetch agent-desktop "$AGENT_DESKTOP_VERSION" "$target" \
    "https://github.com/vercel-labs/agent-desktop/releases/download/v${AGENT_DESKTOP_VERSION}/agent-desktop-${target}.tar.gz"
done

# Checksummen prüfen (leer/Platzhalter = nur warnen, bis erste reale Pins stehen)
if [ -s checksums.txt ]; then
  echo "==> sha256-Verifikation"
  sha256sum -c checksums.txt
else
  echo "!! checksums.txt fehlt/leer — sha256 der Artefakte jetzt in checksums.txt festschreiben:"
  sha256sum browser-mcp-* agent-desktop-* 2>/dev/null || true
fi

echo "Fertig. Artefakte: $(ls browser-mcp-* agent-desktop-* 2>/dev/null | tr '\n' ' ')"
