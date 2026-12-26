---
sidebar_label: Open Source
laender: [de, at]
sidebar_position: 5
title: Worauf der Grünerator aufbaut
description: 'Die freien Open-Source-Projekte, auf denen der Grünerator aufbaut, und was sie für dich tun.'
---

# Worauf der Grünerator aufbaut

Der Grünerator baut auf freier Software auf, die alle nutzen, einsehen und weiterentwickeln dürfen. Das passt zu unserer Haltung: Politische Werkzeuge sollten überprüfbar sein. Auch der Quellcode des Grünerators steht offen auf [GitHub](https://github.com/netzbegruenung/Gruenerator).

## Schreiben und gestalten

- **Chat:** [assistant-ui](https://github.com/assistant-ui/assistant-ui) liefert die Bausteine für den Chat, etwa Antworten, die Wort für Wort erscheinen.
- **Dokumente:** [BlockNote](https://github.com/TypeCellOS/BlockNote) ist der Editor, in dem du Texte aus einzelnen Blöcken zusammensetzt. Er baut auf [ProseMirror](https://github.com/ProseMirror/prosemirror) auf.
- **Tabellen:** [Univer](https://github.com/dream-num/univer) bringt Formeln und Formatierung in den Browser, wie du sie aus Excel kennst.
- **Boards:** [Kibo UI](https://github.com/haydenbleasel/kibo) zeigt deine Aufgaben, zum Beispiel als Kanban oder Kalender. Mit [dnd-kit](https://github.com/clauderic/dnd-kit) verschiebst du die Karten.
- **Sharepics:** [Konva](https://github.com/konvajs/konva) ist die Zeichenfläche für Texte, Bilder und Formen. Mit [Tiptap](https://github.com/ueberdosis/tiptap) formatierst du die Texte darauf.
- **Videos:** [FFmpeg](https://github.com/FFmpeg/FFmpeg) wandelt deine Videos um und brennt die Untertitel ins Bild.

## Suchen und zusammenarbeiten

- **Suche:** [Qdrant](https://github.com/qdrant/qdrant) findet passende Stellen nach ihrer Bedeutung, auch wenn du andere Wörter benutzt als der Text.
- **Webseiten:** [Crawlee](https://github.com/apify/crawlee) liest für deine Recherche die Inhalte von Webseiten aus.
- **Themen:** [spaCy](https://github.com/explosion/spaCy) erkennt Themen, Schlagwörter und Personen in Texten.
- **Zusammenarbeit:** [Yjs](https://github.com/yjs/yjs) und [Hocuspocus](https://github.com/ueberdosis/hocuspocus) sorgen dafür, dass ihr gleichzeitig am selben Dokument arbeiten könnt.
- **Andere KI-Assistenten:** Über das [Model Context Protocol](https://github.com/modelcontextprotocol/typescript-sdk) nutzt du den Grünerator auch in Assistenten wie Claude.

## Das Fundament

Diese Bausteine arbeiten im Hintergrund:

- **Web, Desktop und App:** [React](https://github.com/facebook/react), [Tauri](https://github.com/tauri-apps/tauri), [Expo](https://github.com/expo/expo), [React Native](https://github.com/facebook/react-native)
- **Oberfläche:** [Vite](https://github.com/vitejs/vite), [Tailwind CSS](https://github.com/tailwindlabs/tailwindcss), [shadcn/ui](https://github.com/shadcn-ui/ui), [Zustand](https://github.com/pmndrs/zustand), [TanStack Query](https://github.com/TanStack/query), [Recharts](https://github.com/recharts/recharts)
- **KI-Anbindung:** [Vercel AI SDK](https://github.com/vercel/ai)
- **Server und Anmeldung:** [Express](https://github.com/expressjs/express), [FastAPI](https://github.com/fastapi/fastapi), [Better Auth](https://github.com/better-auth/better-auth)
- **Daten:** [PostgreSQL](https://github.com/postgres/postgres), [Redis](https://github.com/redis/redis), [Drizzle](https://github.com/drizzle-team/drizzle-orm), [Zod](https://github.com/colinhacks/zod), [ts-rest](https://github.com/ts-rest/ts-rest)
- **Dateien:** [pdf.js](https://github.com/mozilla/pdf.js), [pdf-lib](https://github.com/cantoo-scribe/pdf-lib), [docx](https://github.com/dolanmiu/docx)
- **Code und Doku:** [TypeScript](https://github.com/microsoft/TypeScript), [Docusaurus](https://github.com/facebook/docusaurus)
