# Grünerator für Claude: umgezogen

Das Claude-Plugin des Grünerators liegt jetzt in einem eigenen Repository: [netzbegruenung/gruenerator-claude-plugin](https://github.com/netzbegruenung/gruenerator-claude-plugin).

Grund: Das Claude-Verzeichnis lädt zur Prüfung das ganze Repository herunter, und dieses Monorepo ist größer als die Grenze dafür (50 MiB komprimiert). Änderungen am Plugin gehen deshalb dorthin. Der MCP-Server, den das Plugin anspricht, bleibt hier unter `apps/api/routes/mcp-server/`.
