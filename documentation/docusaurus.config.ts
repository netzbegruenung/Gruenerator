import { themes as prismThemes } from 'prism-react-renderer';
import type { Config } from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';
import { SECTIONS, EXTRA_LINKS } from './src/nav/sections';
import { groupedSidebarItems } from './src/nav/sidebarGroups';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

// Navbar, footer and the startpage grid all come from src/nav/sections.ts —
// edit the structure there, not here.
function section(id: string) {
  const found = SECTIONS.find((s) => s.id === id);
  if (!found) throw new Error(`sections.ts has no section '${id}'`);
  return found;
}

const config: Config = {
  title: 'Grünerator Doku',
  tagline: 'Dokumentation für den Grünerator',
  favicon: 'favicon.ico',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  // Production URL. Was a dead Coolify placeholder hostname, which put that
  // hostname into every <loc> of sitemap.xml and into the canonical tags.
  url: 'https://doku.gruenerator.eu',
  // Set the /<baseUrl>/ pathname under which your site is served
  // For GitHub pages deployment, it is often '/<projectName>/'
  baseUrl: '/',

  // GitHub pages deployment config.
  // If you aren't using GitHub pages, you don't need these.
  organizationName: 'netzbegruenung', // GitHub org.
  projectName: 'Gruenerator', // Monorepo hosting documentation/.

  onBrokenLinks: 'throw',
  markdown: {
    hooks: {
      onBrokenMarkdownLinks: 'warn',
    },
  },

  // Algolia site verification
  headTags: [
    {
      tagName: 'meta',
      attributes: {
        name: 'algolia-site-verification',
        content: '37CB511CF150BAAE',
      },
    },
  ],

  // Even if you don't use internationalization, you can use this field to set
  // useful metadata like html lang. For example, if your site is Chinese, you
  // may want to replace "en" with "zh-Hans".
  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
    // The pages are German. The locale stays 'en' because the German search
    // labels live in i18n/en/code.json; only the announced language changes,
    // which is what screen readers and search engines read.
    localeConfigs: { en: { htmlLang: 'de' } },
  },

  clientModules: [require.resolve('./src/embedded.ts')],

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          // Hidden until ready — remove entries to re-enable in the sidebar.
          // intern: dev-only LV-Korpus analysis pages, internal.
          // finetuning + welches-ki-tool-wofuer: temporarily out of the docs —
          // remove the two entries to re-publish them (keep in sync with
          // EXCLUDED_FILES in scripts/generate-docs-index.mjs).
          exclude: [
            'intern/**',
            'basics/finetuning.md',
            'basics/welches-ki-tool-wofuer.md',
            'integrationen/chrome-erweiterung.md',
            // "Alle Werkzeuge" is out of the docs (12/2026): a full tool list
            // read as noise next to the guides. The generator behind it
            // (tools:generate) keeps running; remove this entry, the one in
            // EXCLUDED_FILES and the redirect below to bring it back.
            'basics/tools.mdx',
            // Sites is admin-only for now (12/2026): the guide is out of the docs
            // until the feature opens up. Remove this entry, the one in
            // EXCLUDED_FILES and the redirects to /docs/guides to bring it back.
            'guides/texte-dokumente/kandidatur-website-veroeffentlichen.md',
          ],
          // "Edit this page" points at the docs in the monorepo.
          editUrl: 'https://github.com/netzbegruenung/Gruenerator/tree/master/documentation/',
          // The sidebar already says where a page sits; a breadcrumb row above
          // every title repeated it (quiet layout, 12/2026).
          breadcrumbs: false,
          // Group headings inside Basics — see src/nav/sidebarGroups.ts. Guides group by folder instead.
          sidebarItemsGenerator: groupedSidebarItems,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  themes: [
    [
      require.resolve('@easyops-cn/docusaurus-search-local'),
      {
        hashed: true,
        language: ['en', 'de'],
        searchResultLimits: 5,
        searchResultContextMaxLength: 30,
        searchBarShortcutHint: false,
        explicitSearchResultPath: false,
      },
    ],
  ],

  // Every page that moved in the structure rebuild keeps its old address. The
  // chat has already cited doc URLs to users, and the app deep-links into the
  // docs — without these, those links would 404.
  plugins: [
    [
      '@docusaurus/plugin-client-redirects',
      {
        redirects: [
          // 12/2026: the three "KI verstehen" pages moved from Basics to Sonstiges.
          {
            from: '/docs/basics/wie-llms-funktionieren',
            to: '/docs/sonstiges/wie-llms-funktionieren',
          },
          {
            from: '/docs/basics/risiken-und-gefahren-von-llms',
            to: '/docs/sonstiges/risiken-und-gefahren-von-llms',
          },
          { from: '/docs/basics/Kennzeichnungs-Guide', to: '/docs/sonstiges/Kennzeichnungs-Guide' },
          // 12/2026: chat guides moved into the Chat area, "Wissen & Projekte"
          // split into Notebooks and Projekte, and "Antwort weitergeben" split
          // into the Erklärseite (Chat) and the Podcast (Notebooks).
          // 12/2026: "Dateien im Chat auswerten" became a section of the chat writing guide.
          {
            from: '/docs/guides/chat/dateien-im-chat-auswerten',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          {
            from: '/docs/guides/texte-dokumente/texte-im-chat-schreiben',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          {
            from: [
              '/docs/guides/texte-dokumente/antwort-weitergeben',
              '/docs/guides/chat/antwort-als-erklaerseite-weitergeben',
            ],
            to: '/docs/guides/chat/chat-antworten-exportieren#antwort-als-erklärseite-weitergeben',
          },
          {
            from: '/docs/guides/einrichten/erinnerungen-erstellen',
            to: '/docs/guides/chat/erinnerungen-erstellen',
          },
          {
            from: '/docs/guides/wissen-projekte/eigenes-notebook-erstellen',
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen',
          },
          {
            from: [
              '/docs/guides/wissen-projekte/magic-search-in-notebooks-nutzen',
              '/docs/guides/notebooks/magic-search-in-notebooks-nutzen',
            ],
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen#magic-search-nutzen',
          },
          {
            from: '/docs/guides/wissen-projekte/projekt-erstellen',
            to: '/docs/guides/projekte/projekt-erstellen',
          },
          {
            from: '/docs/guides/wissen-projekte/im-projekt-chatten',
            to: '/docs/guides/projekte/im-projekt-chatten',
          },
          {
            from: '/docs/guides/wissen-projekte/board-fuer-aufgaben-nutzen',
            to: '/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen',
          },
          {
            from: '/docs/guides/wissen-projekte/inhalte-wiederherstellen',
            to: '/docs/guides/einrichten/inhalte-wiederherstellen',
          },
          { from: '/docs/category/wissen--projekte', to: '/docs/guides' },
          { from: '/docs/category/texte--dokumente', to: '/docs/category/office' },
          {
            from: '/docs/guides/projekte/board-fuer-aufgaben-nutzen',
            to: '/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen',
          },
          {
            from: '/docs/guides/texte-dokumente/text-vertonen',
            to: '/docs/guides/weitere-tools/text-vertonen',
          },
          {
            from: '/docs/guides/texte-dokumente/texte-dokumente-uebersetzen',
            to: '/docs/guides/weitere-tools/texte-dokumente-uebersetzen',
          },
          { from: '/docs/category/einrichten--anpassen', to: '/docs/category/einstellungen' },
          {
            from: '/docs/guides/einrichten/agent-umwandeln',
            to: '/docs/guides/projekte/eigene-rezepte-erstellen',
          },
          {
            from: '/docs/guides/einrichten/eigene-rezepte-erstellen',
            to: '/docs/guides/projekte/eigene-rezepte-erstellen',
          },
          {
            from: '/docs/guides/einrichten/marktplatz-nutzen',
            to: '/docs/guides/marktplatz/marktplatz-nutzen',
          },
          // The combined writing guide keeps links from chat citations and
          // shipped app binaries working, including the original post-card URL.
          {
            from: [
              '/docs/guides/texte-dokumente/social-media-beitrag',
              '/docs/guides/einsteigerinnen/social-media-beitrag',
              '/docs/gruenerieren/social-media-post',
              '/docs/chat/social-media-post',
            ],
            to: '/docs/guides/chat/texte-im-chat-schreiben#social-media-beitrag-schreiben',
          },
          {
            from: [
              '/docs/guides/texte-dokumente/antrag-stadtrat',
              '/docs/guides/einsteigerinnen/antrag-stadtrat',
            ],
            to: '/docs/guides/chat/texte-im-chat-schreiben#antrag-für-den-gemeinderat-schreiben',
          },
          // Guides restructure 11/2026: the folders by experience level
          // (einsteigerinnen/, fortgeschrittene/, experimentell/, landesverbaende/)
          // became folders by task, and /docs/guides is a real overview page
          // again. Every old address keeps resolving for existing citations.
          {
            from: '/docs/guides/einsteigerinnen/ki-bilder-erstellen',
            to: '/docs/guides/bilder-videos/ki-bilder-erstellen',
          },
          {
            from: '/docs/guides/einsteigerinnen/sharepic-erstellen',
            to: '/docs/guides/bilder-videos/sharepic-erstellen',
          },
          {
            // Leave the destination fragment-free so old section links keep their anchors.
            from: [
              '/docs/guides/einsteigerinnen/sharepics-im-editor-bearbeiten',
              '/docs/guides/bilder-videos/sharepics-im-editor-bearbeiten',
            ],
            to: '/docs/guides/bilder-videos/sharepic-erstellen',
          },
          {
            from: '/docs/guides/einsteigerinnen/video-schneiden',
            to: '/docs/guides/bilder-videos/video-schneiden',
          },
          {
            from: '/docs/guides/einsteigerinnen/reel-erstellen',
            to: '/docs/guides/bilder-videos/video-untertiteln',
          },
          {
            from: '/docs/guides/fortgeschrittene/eigene-agentinnen-erstellen',
            to: '/docs/guides/projekte/eigene-rezepte-erstellen',
          },
          {
            from: '/docs/guides/experimentell/android-app-installieren',
            to: '/docs/guides/einrichten/app-installieren#android',
          },
          {
            from: '/docs/guides/fortgeschrittene/eigene-rezepte-erstellen',
            to: '/docs/guides/projekte/eigene-rezepte-erstellen',
          },
          {
            from: '/docs/guides/einsteigerinnen/erinnerungen-erstellen',
            to: '/docs/guides/chat/erinnerungen-erstellen',
          },
          {
            from: '/docs/guides/einsteigerinnen/gruenerator-personalisieren',
            to: '/docs/guides/einrichten/gruenerator-personalisieren',
          },
          {
            from: '/docs/guides/experimentell/iphone-ipad-app-installieren',
            to: '/docs/guides/einrichten/app-installieren#iphone-und-ipad',
          },
          {
            from: '/docs/guides/landesverbaende/landesverband-einrichten',
            to: '/docs/guides/einrichten/landesverband-einrichten',
          },
          {
            from: '/docs/guides/einsteigerinnen/dokument-bearbeiten',
            to: '/docs/guides/texte-dokumente/dokument-bearbeiten',
          },
          {
            from: '/docs/guides/einsteigerinnen/text-vertonen',
            to: '/docs/guides/weitere-tools/text-vertonen',
          },
          {
            from: '/docs/guides/einsteigerinnen/texte-dokumente-uebersetzen',
            to: '/docs/guides/weitere-tools/texte-dokumente-uebersetzen',
          },
          {
            from: '/docs/guides/fortgeschrittene/formulare-mit-tally-und-typeform',
            to: '/docs/guides/verbinden/formulare-mit-tally-und-typeform',
          },
          {
            from: '/docs/guides/fortgeschrittene/gruene-wolke-einbinden',
            to: '/docs/guides/verbinden/gruene-wolke-einbinden',
          },
          {
            from: '/docs/guides/fortgeschrittene/gruenerator-mit-ki-chat-verbinden',
            to: '/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden',
          },
          {
            from: '/docs/guides/fortgeschrittene/konnektoren-einrichten',
            to: '/docs/guides/verbinden/konnektoren-einrichten',
          },
          {
            from: '/docs/sonstiges/mcp-was-kann-ich-fragen',
            to: '/docs/guides/verbinden/mcp-was-kann-ich-fragen',
          },
          {
            from: '/docs/guides/fortgeschrittene/sally-meetings-transkribieren',
            to: '/docs/guides/verbinden/sally-meetings-transkribieren',
          },
          {
            from: '/docs/guides/einsteigerinnen/eigenes-notebook-erstellen',
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen',
          },
          {
            from: '/docs/guides/einsteigerinnen/magic-search-in-notebooks-nutzen',
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen#magic-search-nutzen',
          },
          {
            from: '/docs/guides/einsteigerinnen/gemeinsames-projekt-erstellen',
            to: '/docs/guides/projekte/projekt-erstellen',
          },
          {
            from: '/docs/guides/einsteigerinnen/sharepics-ki-bilder-studio',
            to: '/docs/guides/bilder-videos/sharepic-erstellen',
          },
          { from: '/docs/category/einsteigerinnen', to: '/docs/guides' },
          { from: '/docs/category/fortgeschrittene', to: '/docs/guides' },
          { from: '/docs/category/experimentell', to: '/docs/guides' },
          { from: '/docs/category/landesverbaende', to: '/docs/guides' },
          // The overview moved from /docs/guides/intro to /docs/guides (12/2026).
          { from: '/docs/guides/intro', to: '/docs/guides' },
          // "Im Chat recherchieren" was deleted (12/2026).
          { from: '/docs/guides/chat/im-chat-recherchieren', to: '/docs/guides/chat' },
          // Sites guide is hidden while the feature is admin-only (see docs.exclude).
          {
            from: '/docs/guides/texte-dokumente/kandidatur-website-veroeffentlichen',
            to: '/docs/guides',
          },
          // Guide pairs merged (12/2026): sharing lives in the editing/creating guide,
          // both app guides in one.
          {
            from: '/docs/guides/texte-dokumente/dokument-teilen',
            to: '/docs/guides/texte-dokumente/dokument-bearbeiten#dokument-teilen',
          },
          {
            from: '/docs/guides/wissen-projekte/notebook-teilen',
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen#notebook-teilen',
          },
          {
            from: '/docs/guides/einrichten/iphone-ipad-app-installieren',
            to: '/docs/guides/einrichten/app-installieren#iphone-und-ipad',
          },
          {
            from: '/docs/guides/einrichten/android-app-installieren',
            to: '/docs/guides/einrichten/app-installieren#android',
          },
          // gruenerieren/* → chat/*
          { from: '/docs/gruenerieren/ki-chat', to: '/docs/guides/chat' },
          {
            from: '/docs/gruenerieren/was-kann-ich-fragen',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          {
            from: '/docs/gruenerieren/dateien-hinzufuegen',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          {
            from: '/docs/gruenerieren/ki-modelle',
            to: '/docs/basics/gruenerator-pro-eu',
          },
          // websuche.md was removed — its topic is now part of "Texte im Chat schreiben".
          {
            from: '/docs/gruenerieren/websuche',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          // Structure rebuild 08/2026: office/, wissen/ and grueneratoren/ were
          // merged into features/, the two how-to pages moved into guides/ and
          // the Inhaltsdatenbank into sonstiges/. Same rule as every move
          // before: the old address keeps resolving forever. These URLs sit in
          // the chat's own citations and in the docs index the chat searches,
          // so a dead one is a dead link inside an answer.
          { from: '/docs/office/intro', to: '/docs/guides/texte-dokumente/dokument-bearbeiten' },
          {
            from: '/docs/office/dokumente',
            to: '/docs/guides/texte-dokumente/dokument-bearbeiten',
          },
          { from: '/docs/office/tabellen', to: '/docs/guides/texte-dokumente/tabellen-bearbeiten' },
          {
            from: '/docs/office/praesentationen',
            to: '/docs/guides/texte-dokumente/praesentation-erstellen',
          },
          {
            from: '/docs/office/boards',
            to: '/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen',
          },
          {
            from: '/docs/office/ki-im-editor',
            to: '/docs/guides/chat/chat-antworten-exportieren#das-dokument-mit-dem-chat-bearbeiten',
          },
          { from: '/docs/grueneratoren/agentura', to: '/docs/guides/marktplatz/marktplatz-nutzen' },
          {
            from: '/docs/wissen/landesverbaende',
            to: '/docs/guides/einrichten/landesverband-einrichten',
          },
          {
            from: '/docs/grueneratoren/eigene-agentinnen-erstellen',
            to: '/docs/guides/projekte/eigene-rezepte-erstellen',
          },
          {
            from: '/docs/wissen/eigenes-notebook-erstellen',
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen',
          },
          { from: '/docs/wissen/inhaltsdatenbank', to: '/docs/sonstiges/inhaltsdatenbank' },
          // Former feature pages and their category indexes.
          { from: '/docs/features/intro', to: '/docs/guides' },
          { from: '/docs/features/chat/ki-chat', to: '/docs/guides/chat' },
          {
            from: '/docs/features/chat/was-kann-ich-fragen',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          {
            from: '/docs/features/chat/dateien-hinzufuegen',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          {
            from: '/docs/features/chat/ki-modelle',
            to: '/docs/basics/gruenerator-pro-eu',
          },
          {
            from: '/docs/features/texte-dokumente/office',
            to: '/docs/guides/texte-dokumente/dokument-bearbeiten',
          },
          {
            from: '/docs/features/texte-dokumente/dokumente',
            to: '/docs/guides/texte-dokumente/dokument-bearbeiten',
          },
          {
            from: '/docs/features/texte-dokumente/ki-im-editor',
            to: '/docs/guides/chat/chat-antworten-exportieren#das-dokument-mit-dem-chat-bearbeiten',
          },
          {
            from: '/docs/features/texte-dokumente/tabellen',
            to: '/docs/guides/texte-dokumente/tabellen-bearbeiten',
          },
          {
            from: '/docs/features/texte-dokumente/praesentationen',
            to: '/docs/guides/texte-dokumente/praesentation-erstellen',
          },
          {
            from: '/docs/features/texte-dokumente/boards',
            to: '/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen',
          },
          {
            from: '/docs/features/texte-dokumente/explainables',
            to: '/docs/guides/chat/chat-antworten-exportieren#antwort-als-erklärseite-weitergeben',
          },
          {
            from: '/docs/features/texte-dokumente/podcasts',
            to: '/docs/guides/notebooks/podcast-aus-notebook-erstellen',
          },
          {
            from: '/docs/features/texte-dokumente/sites',
            to: '/docs/guides',
          },
          {
            from: '/docs/features/bilder-videos/sharepics',
            to: '/docs/guides/bilder-videos/sharepic-erstellen',
          },
          {
            from: '/docs/features/bilder-videos/parteitage',
            to: '/docs/guides/bilder-videos/video-schneiden#parteitagsrede-weiterverwenden',
          },
          {
            from: '/docs/features/wissen-projekte/projekte',
            to: '/docs/guides/projekte/projekt-erstellen',
          },
          {
            from: '/docs/features/wissen-projekte/notebooks',
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen',
          },
          {
            from: '/docs/features/wissen-projekte/papierkorb',
            to: '/docs/guides/einrichten/inhalte-wiederherstellen',
          },
          {
            from: '/docs/features/einrichten/marktplatz',
            to: '/docs/guides/marktplatz/marktplatz-nutzen',
          },
          {
            from: '/docs/features/einrichten/landesverbaende',
            to: '/docs/guides/einrichten/landesverband-einrichten',
          },
          { from: '/docs/features/chat', to: '/docs/guides/chat' },
          {
            from: '/docs/features/texte-dokumente',
            to: '/docs/guides/texte-dokumente/dokument-bearbeiten#dokument-anlegen',
          },
          {
            from: '/docs/features/bilder-videos',
            to: '/docs/guides/bilder-videos/sharepic-erstellen',
          },
          {
            from: '/docs/features/wissen-projekte',
            to: '/docs/guides/projekte/projekt-erstellen',
          },
          {
            from: '/docs/features/einrichten',
            to: '/docs/guides/einrichten/landesverband-einrichten',
          },
          { from: '/docs/features', to: '/docs/guides' },
          { from: '/docs/category/features', to: '/docs/guides' },
          // Earlier paths that once redirected through Features.
          { from: '/docs/chat/ki-chat', to: '/docs/guides/chat' },
          {
            from: '/docs/chat/was-kann-ich-fragen',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          {
            from: '/docs/chat/ki-modelle',
            to: '/docs/basics/gruenerator-pro-eu',
          },
          {
            from: '/docs/chat/dateien-hinzufuegen',
            to: '/docs/guides/chat/texte-im-chat-schreiben',
          },
          {
            from: '/docs/chat/im-projekt-chatten',
            to: '/docs/guides/projekte/im-projekt-chatten',
          },
          { from: '/docs/features/office', to: '/docs/guides/texte-dokumente/dokument-bearbeiten' },
          {
            from: '/docs/features/dokumente',
            to: '/docs/guides/texte-dokumente/dokument-bearbeiten',
          },
          {
            from: '/docs/features/tabellen',
            to: '/docs/guides/texte-dokumente/tabellen-bearbeiten',
          },
          {
            from: '/docs/features/praesentationen',
            to: '/docs/guides/texte-dokumente/praesentation-erstellen',
          },
          {
            from: '/docs/features/boards',
            to: '/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen',
          },
          {
            from: '/docs/features/ki-im-editor',
            to: '/docs/guides/chat/chat-antworten-exportieren#das-dokument-mit-dem-chat-bearbeiten',
          },
          {
            from: '/docs/features/explainables',
            to: '/docs/guides/chat/chat-antworten-exportieren#antwort-als-erklärseite-weitergeben',
          },
          {
            from: '/docs/features/podcasts',
            to: '/docs/guides/notebooks/podcast-aus-notebook-erstellen',
          },
          {
            from: '/docs/features/sites',
            to: '/docs/guides',
          },
          { from: '/docs/features/sharepics', to: '/docs/guides/bilder-videos/sharepic-erstellen' },
          {
            from: '/docs/features/parteitage',
            to: '/docs/guides/bilder-videos/video-schneiden#parteitagsrede-weiterverwenden',
          },
          { from: '/docs/features/projekte', to: '/docs/guides/projekte/projekt-erstellen' },
          {
            from: '/docs/features/notebooks',
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen',
          },
          {
            from: '/docs/features/papierkorb',
            to: '/docs/guides/einrichten/inhalte-wiederherstellen',
          },
          { from: '/docs/features/marktplatz', to: '/docs/guides/marktplatz/marktplatz-nutzen' },
          {
            from: '/docs/features/landesverbaende',
            to: '/docs/guides/einrichten/landesverband-einrichten',
          },
          // agents/* → grueneratoren/*
          { from: '/docs/agents/agentura', to: '/docs/guides/marktplatz/marktplatz-nutzen' },
          // Marktplatz 10/2026: the Agentura, the public Vorlagen and the
          // sticker „Entdecken" merged into one Marktplatz page.
          { from: '/docs/features/agentura', to: '/docs/guides/marktplatz/marktplatz-nutzen' },
          {
            from: '/docs/agents/eigene-agentinnen-erstellen',
            to: '/docs/guides/projekte/eigene-rezepte-erstellen',
          },
          // notebooks + landesverbaende + inhaltsdatenbank → wissen/*
          {
            from: '/docs/notebooks/eigenes-notebook-erstellen',
            to: '/docs/guides/notebooks/eigenes-notebook-erstellen',
          },
          { from: '/docs/landesverbaende', to: '/docs/guides/einrichten/landesverband-einrichten' },
          {
            from: '/docs/ueber-den-gruenerator/inhaltsdatenbank',
            to: '/docs/sonstiges/inhaltsdatenbank',
          },
          // Former project, account and integration pages
          {
            from: '/docs/projekte/intro',
            to: '/docs/guides/projekte/projekt-erstellen',
          },
          { from: '/docs/Profil/einstellungen', to: '/docs/sonstiges/einstellungen' },
          {
            from: '/docs/konto/projekte',
            to: '/docs/guides/projekte/projekt-erstellen',
          },
          { from: '/docs/konto/einstellungen', to: '/docs/sonstiges/einstellungen' },
          {
            from: '/docs/integrationen/ki-chat-einrichten',
            to: '/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden',
          },
          {
            from: '/docs/integrationen/konnektoren',
            to: '/docs/guides/verbinden/konnektoren-einrichten',
          },
          {
            from: '/docs/integrationen/mcp-was-kann-ich-fragen',
            to: '/docs/guides/verbinden/mcp-was-kann-ich-fragen',
          },
          {
            from: '/docs/integrationen/chrome-erweiterung',
            to: '/docs/guides/verbinden/gruenerator-mit-ki-chat-verbinden',
          },
          {
            from: '/docs/Profil/gruene-wolke-tutorial',
            to: '/docs/guides/verbinden/gruene-wolke-einbinden',
          },
          {
            from: '/docs/konto/gruene-wolke',
            to: '/docs/guides/verbinden/gruene-wolke-einbinden',
          },
          {
            from: '/docs/konto/landesverband-einrichten',
            to: '/docs/guides/einrichten/landesverband-einrichten',
          },
          // Basics: "Über den Grünerator" and "Grundlagen" merged into basics/
          { from: '/docs/ueber-den-gruenerator/intro', to: '/docs/basics/intro' },
          { from: '/docs/ueber-den-gruenerator/tools', to: '/docs/basics/intro' },
          { from: '/docs/basics/tools', to: '/docs/basics/intro' },
          {
            from: '/docs/ueber-den-gruenerator/gruenerator-pro-eu',
            to: '/docs/basics/gruenerator-pro-eu',
          },
          {
            from: '/docs/ueber-den-gruenerator/nachhaltigkeit',
            to: '/docs/basics/nachhaltigkeit',
          },
          {
            from: ['/docs/basics/notebook', '/docs/ueber-den-gruenerator/notebook'],
            to: '/docs/sonstiges/notebook',
          },
          { from: '/docs/ueber-den-gruenerator/open-source', to: '/docs/basics/open-source' },
          {
            from: '/docs/ueber-den-gruenerator/barrierefreiheit',
            to: '/docs/basics/barrierefreiheit',
          },
          {
            from: '/docs/ueber-den-gruenerator/wie-diese-doku-entsteht',
            to: '/docs/sonstiges/wie-diese-doku-entsteht',
          },
          {
            from: '/docs/grundlagen/wie-llms-funktionieren',
            to: '/docs/sonstiges/wie-llms-funktionieren',
          },
          {
            from: '/docs/grundlagen/risiken-und-gefahren-von-llms',
            to: '/docs/sonstiges/risiken-und-gefahren-von-llms',
          },
          {
            from: '/docs/grundlagen/Kennzeichnungs-Guide',
            to: '/docs/sonstiges/Kennzeichnungs-Guide',
          },
          // llm-basics → basics/*
          //
          // The two pages that merely changed case (/docs/Grundlagen/* →
          // /docs/grundlagen/*) get NO redirect on purpose: macOS' filesystem
          // can't hold both spellings, so the plugin would try to overwrite the
          // real page and every local build would fail. Those two URLs are
          // low-traffic concept pages; a build that only works on Linux costs
          // more than the two dead links.
          //
          // finetuning and welches-ki-tool-wofuer are temporarily out of the
          // docs (see docs.exclude above) — their old addresses land on the
          // Basics intro until the pages come back.
          { from: '/docs/llm-basics/finetuning', to: section('basics').intro },
          { from: '/docs/grundlagen/finetuning', to: section('basics').intro },
          { from: '/docs/grundlagen/welches-ki-tool-wofuer', to: section('basics').intro },
          {
            from: '/docs/llm-sonstiges/risiken-und-gefahren-von-llms',
            to: '/docs/sonstiges/risiken-und-gefahren-von-llms',
          },
          {
            from: '/docs/llm-sonstiges/wie-llms-funktionieren',
            to: '/docs/sonstiges/wie-llms-funktionieren',
          },
          // The top-level /docs/category/… index pages disappeared with the
          // per-area sidebars (a category page only exists while a category
          // node sits in a sidebar). Their slugs came from the old labels —
          // umlauts and all — so they are spelled out here, not computed.
          // newsletter/ and signal-nachrichten/ keep their category pages
          // inside the archive below Sonstiges and need no rule.
          {
            from: '/docs/category/über-den-grünerator',
            to: section('basics').intro,
          },
          { from: '/docs/category/chat', to: '/docs/guides/chat' },
          { from: '/docs/category/wissen', to: '/docs/guides/projekte/projekt-erstellen' },
          { from: '/docs/category/grüneratoren', to: '/docs/guides/marktplatz/marktplatz-nutzen' },
          {
            from: '/docs/category/konto--projekte',
            to: '/docs/guides/projekte/projekt-erstellen',
          },
          {
            from: '/docs/category/integrationen',
            to: '/docs/guides/verbinden/konnektoren-einrichten',
          },
          { from: '/docs/category/grundlagen', to: section('basics').intro },
        ],
        // Keep both generations of archive URLs working after moving the
        // archive below Sonstiges.
        createRedirects(existingPath: string) {
          if (existingPath.startsWith('/docs/sonstiges/archiv/newsletter/')) {
            return [
              existingPath.replace(
                '/docs/sonstiges/archiv/newsletter/',
                '/docs/archiv/newsletter/'
              ),
              existingPath.replace('/docs/sonstiges/archiv/newsletter/', '/docs/newsletter/'),
            ];
          }
          if (existingPath.startsWith('/docs/sonstiges/archiv/signal-nachrichten/')) {
            return [
              existingPath.replace(
                '/docs/sonstiges/archiv/signal-nachrichten/',
                '/docs/archiv/signal-nachrichten/'
              ),
              existingPath.replace(
                '/docs/sonstiges/archiv/signal-nachrichten/',
                '/docs/signal-nachrichten/'
              ),
            ];
          }
          return undefined;
        },
      },
    ],
  ],

  themeConfig: {
    // The navbar toggle is replaced by a three-way (hell/dunkel/system)
    // switcher in the footer — see src/theme/Footer/index.tsx. The navbar
    // button itself is emptied via src/theme/Navbar/ColorModeToggle;
    // disableSwitch must stay off, it would wipe the persisted choice on
    // every page load (theme-common calls ColorModeStorage.del() then).
    colorMode: {
      defaultMode: 'light',
      respectPrefersColorScheme: true,
    },
    // Replace with your project's social card
    image: 'img/social-card.png',
    // algolia: {
    //   // The application ID provided by Algolia
    //   appId: '5ZTA63GYWV',

    //   // Public API key: it is safe to commit it
    //   apiKey: '***REMOVED***',

    //   indexName: 'Gruenerator Dokumentation',

    //   // Optional: see doc section below
    //   contextualSearch: true,

    //   // Optional: Specify domains where the navigation should occur through window.location instead on history.push. Useful when our Algolia config crawls multiple documentation sites and we want to navigate with window.location.href to them.
    //   // externalUrlRegex: 'external\\.com|domain\\.com',

    //   // Optional: Replace parts of the item URLs from Algolia. Useful when using the same search index for multiple deployments using a different baseUrl. You can use regexp or string in the `from` param. For example: localhost:3000 vs myCompany.com/docs
    //   // replaceSearchResultPathname: {
    //   //   from: '/docs/', // or as RegExp: /\/docs\//
    //   //   to: '/',
    //   // },

    //   // Optional: Algolia search parameters
    //   searchParameters: {},

    //   // Optional: path for search page that enabled by default (`false` to disable it)
    //   searchPagePath: 'search',

    //   // Optional: whether the insights feature is enabled or not on Docsearch (`false` by default)
    //   insights: false,
    // },
    // Only the page's main sections: an h3 level doubled long guides' TOC
    // to a dozen entries.
    tableOfContents: {
      minHeadingLevel: 2,
      maxHeadingLevel: 2,
    },
    navbar: {
      logo: {
        alt: 'Grünerator',
        src: 'img/gruenerator_logo_gruen.svg',
        srcDark: 'img/gruenerator_logo_weiss.svg',
      },
      items: [
        // One docSidebar entry per area: it highlights the active area and
        // swaps the sidebar to it. `navbarOrder` pulls single entries to the
        // front; the rest keep the order they have in sections.ts, which is
        // also the startpage's.
        ...SECTIONS.slice()
          .sort((a, b) => (a.navbarOrder ?? Infinity) - (b.navbarOrder ?? Infinity))
          .map((s) => ({
            type: 'docSidebar' as const,
            sidebarId: s.sidebarId,
            label: s.label,
            position: 'left' as const,
          })),
        {
          to: EXTRA_LINKS.webinare.to,
          label: EXTRA_LINKS.webinare.label,
          position: 'left',
        },
        {
          href: 'https://gruenerator.eu',
          label: 'Zum Grünerator',
          position: 'right',
          className: 'navbar-cta',
        },
      ],
    },
    footer: {
      style: 'light',
      links: [
        {
          title: 'Bereiche',
          items: SECTIONS.map((s) => ({ label: s.label, to: s.intro })),
        },
        {
          title: 'Verstehen',
          items: section('basics').topPages ?? [],
        },
        {
          title: 'Mehr',
          items: [
            EXTRA_LINKS.webinare,
            { label: 'Newsletter-Archiv', to: EXTRA_LINKS.archiv.to },
            EXTRA_LINKS.bildnachweise,
            {
              label: 'Newsletter abonnieren',
              href: 'https://fax.gruenerator.de',
            },
          ],
        },
        {
          title: 'Links',
          items: [
            {
              label: 'Zum Grünerator',
              href: 'https://gruenerator.eu',
            },
            {
              label: 'GitHub',
              href: 'https://github.com/netzbegruenung/Gruenerator/tree/master/documentation',
            },
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Grünerator Doku. Built with Docusaurus.`,
    },
    prism: {
      theme: prismThemes.github,
      darkTheme: prismThemes.dracula,
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
