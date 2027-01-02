import { isChannelVisibleIn, type InstanceChannel } from '@gruenerator/shared/instances';
import { isAllowed } from '@gruenerator/shared/products';
import {
  lazy,
  type ComponentType,
  type LazyExoticComponent,
  type FC,
  type ReactNode,
  createElement,
} from 'react';
import { Navigate, useLocation, useParams } from 'react-router-dom';

import { loadCollabDocRoute } from '../features/docs/officeEditors';
import { CanvasEditorRouteSkeleton } from '../features/image-studio/CanvasEditorRouteSkeleton';
import { loadCanvasStudioPage } from '../features/image-studio/routeChunks';
import { CalendarPageSkeleton } from '../features/meetings/kalender/CalendarPageSkeleton';
import { type BriefingCardId } from '../features/monitor/briefing/BriefingCard';
import { BriefingSkeleton } from '../features/monitor/briefing/BriefingSkeleton';
import { loadNotebookOverview, loadNotebookPage } from '../features/notebook/routeChunks';
import { isDesktopApp, isInlineEmbed } from '../utils/platform';
import { startTabLink } from '../utils/startpage';

import { withAdminToolGate } from './adminToolsGate';
import { SHOW_AGENT_CREATOR } from './featureFlags';
import { CURRENT_INSTANCE } from './instance';
import { CURRENT_PRODUCT, IS_GRUENERATOR } from './product';
import { withSitesGate } from './sitesGate';

/**
 * Route configuration interface
 */
/**
 * `rail`: like `sidebarOnly` (icon rail on desktop, no app header), but without
 * the floating menu toggle — the page draws its own menu button on phones.
 */
export type LayoutMode =
  'default' | 'fullscreen' | 'immersive' | 'noChrome' | 'sidebarOnly' | 'rail';

export interface RouteConfig {
  path: string;
  /** German page title for WCAG 2.4.2; the app appends ` – Grünerator`. Omit where the page sets its own via useDocumentTitle. */
  title?: string;
  component: LazyExoticComponent<ComponentType<Record<string, unknown>>>;
  withForm?: boolean;
  layoutMode?: LayoutMode;
  // Auth model: every route requires login by default. Set `public: true` to
  // opt out. The list of public routes is intentionally small — marketing
  // startpage, legal pages, login UI, public shares. New routes are
  // auth-required unless this flag is explicitly set.
  public?: boolean;
  /** Maturity gate — omitted means `stable`. See config/instance.ts. */
  channel?: InstanceChannel;
  /** Suspense fallback while the route chunk loads; default is an empty div. */
  fallback?: ReactNode;
}

/**
 * Redirect components for deprecated routes. Preserves the current search
 * string so links like `/image-studio?template=…` survive the hop to `/studio`.
 */
const createRedirect = (to: string): FC<Record<string, unknown>> => {
  return () => {
    const { search } = useLocation();
    return createElement(Navigate, { to: { pathname: to, search }, replace: true });
  };
};

// Redirects for /image-studio/* routes to /studio/*
const ImageStudioRedirect = lazy(() => Promise.resolve({ default: createRedirect('/workplace') }));

// /transfer wurde entfernt (Wolke ist nur noch lesend); alte Links landen auf
// der Startseite. Verschickte Download-Links (/share/:token) sind nicht betroffen.
const TransferRedirect = lazy(() => Promise.resolve({ default: createRedirect('/') }));

// Der Beta-Untertitel-Editor (/reel/beta, /reel/studio) ist entfernt. Alte Links,
// auch die `/reel/studio?project=…`-Links aus dem Chat, öffnen das Projekt im
// Reel-Studio — `?project=` kommt über createRedirect mit.
const LegacyReelRedirect = lazy(() =>
  Promise.resolve({ default: createRedirect('/studio/video') })
);

// Redirect /notebook/:id → /notebooks/:id preserving the param. Search, hash
// and state come along: an old link to a notebook conversation carries the
// thread id in `?thread=`, and dropping it here opened the notebook's start
// page instead of the conversation.
export const LegacyNotebookIdRedirectComponent: FC<Record<string, unknown>> = () => {
  const { id } = useParams();
  const location = useLocation();
  return createElement(Navigate, {
    to: { pathname: `/notebooks/${id ?? ''}`, search: location.search, hash: location.hash },
    state: location.state as unknown,
    replace: true,
  });
};
const LegacyNotebookIdRedirect = lazy(() =>
  Promise.resolve({ default: LegacyNotebookIdRedirectComponent })
);

// „Meine Vorlagen" ist ein Reiter auf /vorlagen geworden; der alte Pfad öffnet
// ihn für immer (URL-Sonderrecht, CLAUDE.md).
export const VorlagenMeineRedirectComponent: FC<Record<string, unknown>> = () => {
  const location = useLocation();
  const search = new URLSearchParams(location.search);
  search.set('cat', 'meine');
  return createElement(Navigate, {
    to: { pathname: '/vorlagen', search: `?${search.toString()}`, hash: location.hash },
    replace: true,
  });
};
const VorlagenMeineRedirect = lazy(() =>
  Promise.resolve({ default: VorlagenMeineRedirectComponent })
);

// Redirect legacy /agentura/skill/:mention → /agentura/rezept/:mention. Das
// Produkt heißt „Rezept"; „skill" stand nur noch in der URL. Der alte Pfad
// bleibt für immer — Rezeptlinks werden geteilt (URL-Sonderrecht, CLAUDE.md).
const LegacySkillMentionRedirectComponent: FC<Record<string, unknown>> = () => {
  const { mention } = useParams();
  return createElement(Navigate, { to: `/agentura/rezept/${mention ?? ''}`, replace: true });
};
const LegacySkillMentionRedirect = lazy(() =>
  Promise.resolve({ default: LegacySkillMentionRedirectComponent })
);

// Anlegen und Bearbeiten eines Rezepts liegen seit 11/2026 unter /projekte/rezept/…
// (Rezepte gehören zu den Projekten). Die alten /agentura-Pfade leiten für immer
// weiter — samt `?projekt=` und `location.state`, über den „Als Rezept speichern"
// die Chat-Antwort mitgibt. Das Backend nennt in Werkzeug-Antworten weiter die
// alten Pfade: ausgelieferte Apps öffnen sie im Web-Viewer, einen neuen
// /projekte/<x>-Pfad hielten sie für ein Projekt.
export const LegacyRecipeEditorRedirectComponent: FC<Record<string, unknown>> = () => {
  const { mention } = useParams();
  const location = useLocation();
  const pathname = mention
    ? `/projekte/rezept/${encodeURIComponent(mention)}/bearbeiten`
    : '/projekte/rezept/neu';
  return createElement(Navigate, {
    to: { pathname, search: location.search },
    state: location.state as unknown,
    replace: true,
  });
};
const LegacyRecipeEditorRedirect = lazy(() =>
  Promise.resolve({ default: LegacyRecipeEditorRedirectComponent })
);

// Redirect legacy /gruppen/:idOrSlug → /projekte/:idOrSlug preserving param and query (`?beitrag=`).
const LegacyGruppenIdRedirectComponent: FC<Record<string, unknown>> = () => {
  const { idOrSlug } = useParams();
  const { search } = useLocation();
  return createElement(Navigate, {
    to: { pathname: `/projekte/${idOrSlug ?? ''}`, search },
    replace: true,
  });
};
const LegacyGruppenIdRedirect = lazy(() =>
  Promise.resolve({ default: LegacyGruppenIdRedirectComponent })
);

// Redirect singular /agent/:slug → canonical plural /agents/:slug
const LegacyAgentSlugRedirectComponent: FC<Record<string, unknown>> = () => {
  const { slug } = useParams();
  return createElement(Navigate, { to: `/agents/${slug ?? ''}`, replace: true });
};
const LegacyAgentSlugRedirect = lazy(() =>
  Promise.resolve({ default: LegacyAgentSlugRedirectComponent })
);
// Legacy /monitor/themen/:topic and /experiments/monitor/themen/:topic → the
// canonical /themen/:topic (preserve the topic param). The monitor pages now sit
// at the top level; both old prefixes keep redirecting for old links.
const LegacyMonitorTopicRedirectComponent: FC<Record<string, unknown>> = () => {
  const { topic } = useParams();
  return createElement(Navigate, {
    to: `/themen/${topic ?? ''}`,
    replace: true,
  });
};
const LegacyMonitorTopicRedirect = lazy(() =>
  Promise.resolve({ default: LegacyMonitorTopicRedirectComponent })
);

// Alte Monitor-Pfade → /friends mit der Karte, die die alte Seite ersetzt.
// Die übrige Query (?locale=at) bleibt erhalten.
const briefingRedirect = (card: BriefingCardId) =>
  lazy(() =>
    Promise.resolve({
      default: (() => {
        const params = new URLSearchParams(useLocation().search);
        params.set('karte', card);
        return createElement(Navigate, {
          to: { pathname: '/friends', search: `?${params}` },
          replace: true,
        });
      }) as FC<Record<string, unknown>>,
    })
  );
const BriefingRedirect = {
  themen: briefingRedirect('themen'),
  trends: briefingRedirect('trends'),
  gruene: briefingRedirect('gruene'),
  landesverbaende: briefingRedirect('landesverbaende'),
};
// Legacy custom-generator links: /gruenerator/:slug → the converted agent's
// chat at /agents/cg-:slug (custom generators are now `cg-<slug>` user agents).
const LegacyGeneratorSlugRedirectComponent: FC<Record<string, unknown>> = () => {
  const { slug } = useParams();
  return createElement(Navigate, { to: `/agents/cg-${slug ?? ''}`, replace: true });
};
const LegacyGeneratorSlugRedirect = lazy(() =>
  Promise.resolve({ default: LegacyGeneratorSlugRedirectComponent })
);
const DocumentToOfficeRedirectComponent: FC<Record<string, unknown>> = () => {
  const { id } = useParams();
  const { search, hash } = useLocation();
  return createElement(Navigate, {
    to: { pathname: `/office/${id || ''}`, search, hash },
    replace: true,
  });
};
const DocumentToOfficeRedirect = lazy(() =>
  Promise.resolve({ default: DocumentToOfficeRedirectComponent })
);
const ImageStudioCategoryRedirectComponent: FC<Record<string, unknown>> = () => {
  const { category } = useParams();
  return createElement(Navigate, { to: `/studio/${category || ''}`, replace: true });
};
const ImageStudioCategoryRedirect = lazy(() =>
  Promise.resolve({ default: ImageStudioCategoryRedirectComponent })
);
const ImageStudioCategoryTypeRedirectComponent: FC<Record<string, unknown>> = () => {
  const { category, type } = useParams();
  return createElement(Navigate, {
    to: `/studio/${category || ''}/${type || ''}`,
    replace: true,
  });
};
const ImageStudioCategoryTypeRedirect = lazy(() =>
  Promise.resolve({ default: ImageStudioCategoryTypeRedirectComponent })
);

// The template wizard behind /studio/:category[/:type] is retired: its types
// live on as Grünerator-Vorlagen. Old links keep working through this redirect.
export const RetiredStudioCategoryRedirectComponent: FC<Record<string, unknown>> = () => {
  const { category } = useParams();
  if (category !== 'templates') return createElement(Navigate, { to: '/workplace', replace: true });
  return createElement(Navigate, { to: '/vorlagen', replace: true });
};
const RetiredStudioCategoryRedirect = lazy(() =>
  Promise.resolve({ default: RetiredStudioCategoryRedirectComponent })
);
const ProfilbildRedirect = lazy(() =>
  Promise.resolve({ default: createRedirect('/studio/profilbild') })
);
const ProfilbildPage = lazy(() => import('../features/studio-tools/pages/ProfilbildPage'));
const StudioAssetsPage = lazy(() => import('../features/studio-assets/StudioAssetsPage'));
// „Entdecken" ist im Marktplatz aufgegangen; der Redirect liegt in einer
// eigenen Datei, damit der Marktplatz-Code nicht im Entry landet (#5891).
const StickerDiscoverRedirect = lazy(() => import('./StickerDiscoverRedirect'));
const StickerCreatorPage = lazy(
  () => import('../features/studio-assets/creator/StickerCreatorPage')
);
const StickerCanvasPage = lazy(() => import('../features/studio-assets/creator/StickerCanvasPage'));

// Legacy KI routes (/studio/ki, /imagine, /bild-editor) lead to the Studio.
const ImageStudioKiRedirect = lazy(() =>
  Promise.resolve({
    default: createRedirect('/workplace'),
  })
);
const ImageStudioKiTypeRedirect = ImageStudioKiRedirect;

// Sharepics and KI-Bilder are made in the chat. The former creator pages
// (/studio/freitext, /studio/bild) lead there. „Hintergrund entfernen" and
// „Erweitern" are part of the canvas editor (their pages /studio/freistellen
// and /studio/erweitern lead to the Studio).
const ToChatRedirect = lazy(() => Promise.resolve({ default: createRedirect('/chat') }));
const ReisekostenListPage = lazy(() => import('../features/reisekosten/ReisekostenListPage'));
const ReisekostenEventPage = lazy(() => import('../features/reisekosten/EventPage'));
const ReisekostenAbrechnungPage = lazy(() => import('../features/reisekosten/AbrechnungPage'));

// Statische Importe in dynamische umwandeln
// Die Text-Grüneratoren sind im Chat aufgegangen, nicht in der Arbeiten-Fläche
// — alte /texte-Links landen deshalb auf dem Chat-Einstieg.
const TexteRedirectToChatComponent: FC<Record<string, unknown>> = () =>
  createElement(Navigate, { to: '/start', replace: true });
const TexteRedirectToChat = lazy(() => Promise.resolve({ default: TexteRedirectToChatComponent }));
const VorlagenGallery = lazy(() => import('../components/common/Gallery'));
const GeteilteVorlagePage = lazy(() => import('../features/vorlagen/GeteilteVorlagePage'));
const AdminPage = lazy(() => import('../features/admin/AdminPage'));
const LandesverbandAdminPage = lazy(
  () => import('../features/landesverband-admin/LandesverbandAdminPage')
);
const IconAnimationTestPage = lazy(() => import('../features/playground/IconAnimationTestPage'));
const KugelVoiceTestPage = lazy(() => import('../features/playground/KugelVoiceTestPage'));
const BundestagQaPage = lazy(() => import('../features/bundestag/BundestagQaPage'));
// Auth-Komponenten importieren (only components still used after Authentic integration)
const LoginPage = lazy(() => import('../features/auth/pages/LoginPage'));
const OAuthConsentPage = lazy(() => import('../features/auth/pages/OAuthConsentPage'));
const SettingsRedirect = lazy(() => import('../features/settings/SettingsRedirect'));
const RegistrationPage = lazy(() => import('../features/auth/pages/RegistrationPage'));

// Gruppen-Komponente importieren
const JoinGroupPage = lazy(() => import('../features/groups/pages/JoinGroupPage'));

// Lazy loading für statische Seiten
const Startseite = lazy(() =>
  IS_GRUENERATOR
    ? import('../components/pages/Startseite')
    : import('../features/greendesk/GreendeskStartPage')
);
const Datenschutz = lazy(() =>
  IS_GRUENERATOR
    ? import('../components/pages/Impressum_Datenschutz_Terms/Datenschutz')
    : import('../components/pages/greendesk/Datenschutz')
);
const Impressum = lazy(() =>
  IS_GRUENERATOR
    ? import('../components/pages/Impressum_Datenschutz_Terms/Impressum')
    : import('../components/pages/greendesk/Impressum')
);
const Support = lazy(() =>
  IS_GRUENERATOR
    ? import('../components/pages/Impressum_Datenschutz_Terms/Support')
    : import('../components/pages/greendesk/Support')
);
const Nutzungsbedingungen = lazy(() =>
  IS_GRUENERATOR
    ? import('../components/pages/Impressum_Datenschutz_Terms/Nutzungsbedingungen')
    : import('../components/pages/greendesk/Nutzungsbedingungen')
);
const KITransparenz = lazy(() =>
  IS_GRUENERATOR
    ? import('../components/pages/Impressum_Datenschutz_Terms/KITransparenz')
    : import('../components/pages/greendesk/KITransparenz')
);
const NotFound = lazy(() => import('../components/pages/NotFound'));
const Search = lazy(() => import('../features/search/components/SearchPage'));
const OparlPage = lazy(() => import('../features/oparl/pages/OparlPage'));
const NotebookResolverPage = lazy(() =>
  loadNotebookPage().then((m) => ({
    default: m.NotebookResolver,
  }))
);
const NotebookOverviewPage = lazy(loadNotebookOverview);
const NotebookCreatePage = lazy(() =>
  import('../features/notebook/components/NotebookHubPage').then((m) => ({
    default: m.NotebookCreatePage,
  }))
);
const NotebookEditPage = lazy(() =>
  import('../features/notebook/components/NotebookHubPage').then((m) => ({
    default: m.NotebookEditPage,
  }))
);
const DocumentViewPage = lazy(() => import('../features/documents/DocumentViewPage'));
const Reel = lazy(() => import('../features/subtitler/components/SubtitlerPage'));
const VideoEditorPage = lazy(() => import('../features/videoeditor/VideoEditorPage'));
// KI-Schnitt, Parteitage and Meetings are not open to everybody yet — see adminToolsGate.
const VideoStartPage = lazy(() => import('../features/video/VideoStartPage'));
const KiSchnittNewPage = lazy(async () => {
  const { default: Page } = await import('../features/video-ai/KiSchnittNewPage');
  return { default: withAdminToolGate(Page, 'studio-ki-schnitt') };
});
const KiSchnittProjectPage = lazy(async () => {
  const { default: Page } = await import('../features/video-ai/KiSchnittProjectPage');
  return { default: withAdminToolGate(Page, 'studio-ki-schnitt') };
});
const ParteitageListPage = lazy(async () => {
  const { default: Page } = await import('../features/parteitage/ParteitageListPage');
  return { default: withAdminToolGate(Page, 'parteitage') };
});
const ParteitagPage = lazy(async () => {
  const { default: Page } = await import('../features/parteitage/ParteitagPage');
  return { default: withAdminToolGate(Page, 'parteitage') };
});
const MailInboxPage = lazy(async () => {
  const { default: Page } = await import('../features/mail-inbox/MailInboxPage');
  return { default: withAdminToolGate(Page, 'mail-eingang') };
});
const MailMessagePage = lazy(async () => {
  const { default: Page } = await import('../features/mail-inbox/MailMessagePage');
  return { default: withAdminToolGate(Page, 'mail-eingang') };
});
// One page for all tabs of „Termine“; it hides the tabs of a tool the person lacks.
const MeetingsPage = lazy(async () => {
  const { default: Page } = await import('../features/meetings/MeetingsPage');
  return { default: withAdminToolGate(Page, 'meetings', 'kalender', 'terminumfragen') };
});
// FullCalendar comes only with this page.
const CalendarPage = lazy(async () => {
  const { default: Page } = await import('../features/meetings/kalender/CalendarPage');
  return { default: withAdminToolGate(Page, 'kalender') };
});
const RecordingPage = lazy(async () => {
  const { default: Page } = await import('../features/meetings/RecordingPage');
  return { default: withAdminToolGate(Page, 'meetings') };
});
const EvaluationPage = lazy(async () => {
  const { default: Page } = await import('../features/meetings/EvaluationPage');
  return { default: withAdminToolGate(Page, 'meetings') };
});
const MeetingReviewPage = lazy(async () => {
  const { default: Page } = await import('../features/meetings/MeetingReviewPage');
  return { default: withAdminToolGate(Page, 'meetings') };
});
const MeetingPage = lazy(async () => {
  const { default: Page } = await import('../features/meetings/MeetingPage');
  return { default: withAdminToolGate(Page, 'meetings') };
});
// Terminumfragen: listing and editing sits behind the gate, answering does not.
const NewPollPage = lazy(async () => {
  const { default: Page } = await import('../features/meetings/termine/NewPollPage');
  return { default: withAdminToolGate(Page, 'terminumfragen') };
});
const EditPollPage = lazy(async () => {
  const { default: Page } = await import('../features/meetings/termine/EditPollPage');
  return { default: withAdminToolGate(Page, 'terminumfragen') };
});
const NextPage = lazy(() => import('../features/next/NextPage'));
const PollPage = lazy(() => import('../features/meetings/termine/PollPage'));
const SharedVideoPage = lazy(() => import('../features/subtitler/components/SharedVideoPage'));
const SharedMediaPage = lazy(() => import('../features/shared-media/SharedMediaPage'));
const SharedChatPage = lazy(() => import('../features/chat/SharedChatPage'));
const AppsPage = lazy(() => import('../features/apps/AppsPage'));
const AppDownloadRedirect = lazy(() => import('../features/apps/AppDownloadRedirect'));

// Chat page (uses @gruenerator/chat shared package)
const ChatPage = lazy(() => import('../features/chat/ChatPage'));

// Voice agent (immersive voice conversation)
const VoiceAgentPage = lazy(() => import('../features/voice-agent/VoiceAgentPage'));
const VoiceAgentTestPage = lazy(() => import('../features/voice-agent-test/VoiceAgentTestPage'));
const MobileVoiceAgentPage = lazy(
  () => import('../features/voice-agent-test/MobileVoiceAgentPage')
);

const MobileEditorPage = lazy(() => import('../pages/MobileEditorPage'));
const MobileRenderPage = lazy(() => import('../pages/MobileRenderPage'));
const RenderHostPage = lazy(() => import('../pages/RenderHostPage'));

const ScannerPage = lazy(() => import('../features/scanner/ScannerPage'));
const ZeichenzaehlerPage = lazy(() => import('../features/zeichenzaehler/ZeichenzaehlerPage'));
const UebersetzerPage = lazy(() => import('../features/uebersetzer/UebersetzerPage'));
const VertonenPage = lazy(() => import('../features/vertonen/VertonenPage'));
const VoiceRedirect = lazy(() =>
  import('../features/vertonen/legacyRedirects').then((m) => ({ default: m.VoiceRedirect }))
);
const TranskriptionRedirect = lazy(() =>
  import('../features/vertonen/legacyRedirects').then((m) => ({ default: m.TranskriptionRedirect }))
);
const RecurringTasksPage = lazy(() => import('../features/recurring-tasks/RecurringTasksPage'));
const RecurringTaskBuilderPage = lazy(
  () => import('../features/recurring-tasks/RecurringTaskBuilderPage')
);
const TrashPage = lazy(() => import('../features/trash/TrashPage'));
// /start shows Arbeiten first (one-page layout) or mounts it on idle (tabs): fetch its
// chunk alongside the page instead of after it, which cost a full round trip on phones.
const StartPage = lazy(() => {
  void import('../features/workplace/tabs/ArbeitenTab');
  return import('../features/workplace/StartPage');
});
const ProjektePage = lazy(() => import('../features/groups/pages/ProjektePage'));
const RolePage = lazy(() => import('../features/roles/RolePage'));
// Studio and Office are one page, the Workplace. Their old addresses lead there
// with their `?typ=`, and the former per-type office overviews open it filtered.
const ToWorkplace = lazy(() => Promise.resolve({ default: createRedirect('/workplace') }));
const workplaceOfType = (typ: 'doc' | 'sheet' | 'pres' | 'board' | 'site') =>
  lazy(() =>
    Promise.resolve({
      default: () =>
        createElement(Navigate, {
          to: { pathname: '/workplace', search: `?typ=${typ}` },
          replace: true,
        }),
    })
  );
// A product without the Workplace has its own document overview.
const DocsIndex = IS_GRUENERATOR
  ? workplaceOfType('doc')
  : lazy(() => import('../features/greendesk/GreendeskDocsPage'));
const SheetsToWorkplace = workplaceOfType('sheet');
const PresentationsToWorkplace = workplaceOfType('pres');
const BoardsToWorkplace = workplaceOfType('board');
const WorkplacePage = lazy(() => import('../features/studio/WorkplacePage'));
const NewSharepicPage = lazy(() => import('../features/studio/NewSharepicPage'));
const PrintVorlageInstantiatePage = lazy(
  () => import('../features/vorlagen/PrintVorlageInstantiatePage')
);
const SharepicVorlageInstantiatePage = lazy(
  () => import('../features/vorlagen/SharepicVorlageInstantiatePage')
);
// Legacy /canvas landing now lives at /studio — keep /canvas as a redirect.
const CanvasToStudioRedirect = lazy(() =>
  Promise.resolve({ default: createRedirect('/workplace') })
);
// Deprecated /imagine and /bild-editor routes → Studio.
const ImagineRedirect = lazy(() => Promise.resolve({ default: createRedirect('/workplace') }));
// Die Seite /wissen gibt es nicht mehr: Notebooks findet man im Marktplatz.
// Ihre alten Pfade (auch /workplace/wissen und /notebooks) leiten dorthin.
const NotebooksMarketplaceRedirect = lazy(() =>
  Promise.resolve({
    default: () => createElement(Navigate, { to: '/marktplatz?art=notebooks', replace: true }),
  })
);
// A product without the Marktplatz has its own notebook list.
const NotebooksIndex = IS_GRUENERATOR
  ? NotebooksMarketplaceRedirect
  : lazy(() => import('../features/greendesk/GreendeskNotebooksPage'));
// Arbeiten ist ein Tab von /start; die früheren Arbeiten-URLs (/workplace/arbeiten,
// /desk) bleiben als Weiterleitung auf diesen Tab bestehen. /workplace selbst ist
// seit 12/2026 der Workplace (früher Studio und Office).
const ToArbeitenTab: FC<Record<string, unknown>> = () =>
  createElement(Navigate, {
    to: { pathname: startTabLink('arbeiten'), search: useLocation().search },
    replace: true,
  });
const ArbeitenRedirect = lazy(() => Promise.resolve({ default: ToArbeitenTab }));
// The Mediathek is the Workplace now; its old paths keep `?typ=` on the way.
const MediathekRedirect = lazy(() => Promise.resolve({ default: createRedirect('/workplace') }));
const BoardPage = lazy(() => import('../features/boards/BoardPage'));
const PublicBoardPage = lazy(() => import('../features/boards/PublicBoardPage'));
const ExplainablePage = lazy(() => import('../features/explainables/ExplainablePage'));
const PublicExplainablePage = lazy(() => import('../features/explainables/PublicExplainablePage'));
const PodcastPage = lazy(() => import('../features/podcasts/PodcastPage'));
const CollabCanvasStudioPage = lazy(loadCanvasStudioPage);
const GruenOMatDemoPage = lazy(() => import('../features/gruen-o-mat/GruenOMatDemoPage'));
const TestsommerPage = lazy(() => import('../features/testsommer/TestsommerPage'));
const DokuPage = lazy(() => import('../features/desktop/pages/DokuPage'));
const WrappedPage = lazy(() => import('../features/wrapped/WrappedPage'));
const LvWrappedPage = lazy(() => import('../features/wrapped/LvWrappedPage'));
const MonitorBriefingPage = lazy(() => import('../features/monitor/pages/MonitorBriefingPage'));
const MonitorTopicPage = lazy(() => import('../features/monitor/pages/MonitorTopicPage'));
const MonitorUmfragenPage = lazy(() => import('../features/monitor/pages/MonitorUmfragenPage'));
const MonitorTransparenzPage = lazy(
  () => import('../features/monitor/pages/MonitorTransparenzPage')
);
const ExperimentsIndexPage = lazy(() => import('../features/experiments/ExperimentsIndexPage'));
const CollabDocRoute = lazy(loadCollabDocRoute);
const SitesEditPage = lazy(async () => {
  const { default: Page } = await import('../features/sites/SitesEditPage');
  return { default: withSitesGate(Page) };
});
// The overview of the websites is the Workplace, filtered.
const SitesToWorkplace = lazy(() =>
  Promise.resolve({ default: withSitesGate(workplaceOfType('site')) })
);
const SitesLegacyRedirect = lazy(() => Promise.resolve({ default: createRedirect('/sites') }));
const AgentBuilderPage = lazy(() => import('../features/agents/AgentBuilderPage'));
const AgentCreatorPage = lazy(() => import('../features/agents/AgentCreatorPage'));
const AgentSettingsPage = lazy(() => import('../features/agents/AgentSettingsPage'));
const AgenturaPage = lazy(() => import('../features/agentura/AgenturaPage'));
const GrueneratorenPage = lazy(() => import('../features/agentura/GrueneratorenPage'));
const MarketplacePage = lazy(() => import('../features/marketplace/MarketplacePage'));
const MarketplaceLandesverbandPage = lazy(
  () => import('../features/marketplace/MarketplaceLandesverbandPage')
);
const AgentDetailPage = lazy(() => import('../features/agentura/AgentDetailPage'));
const RecipeDetailPage = lazy(() => import('../features/agentura/RecipeDetailPage'));
const RecipeEditorPage = lazy(() => import('../features/agentura/recipes/RecipeEditorPage'));
const RecipeCreatorPage = lazy(() => import('../features/agentura/recipes/RecipeCreatorPage'));

/**
 * Lazy loading für Grüneratoren Bundle
 */
export const GrueneratorenBundle = {
  Texte: TexteRedirectToChat,
  Search: Search,
  Oparl: OparlPage,
  NotebookResolver: NotebookResolverPage,
  DocumentView: DocumentViewPage,
  VorlagenListe: VorlagenGallery,
  Reel: Reel,
  Chat: ChatPage,
  MobileEditor: MobileEditorPage,
  MobileRender: MobileRenderPage,
  RenderHost: RenderHostPage,
  Scanner: ScannerPage,
} as const;

// Route Konfigurationen
const standardRoutes: RouteConfig[] = [
  // The desktop app has no marketing page: it opens on the Workplace, which asks
  // guests to log in. On the web, HomeRedirect sends auth'd users to /start.
  isDesktopApp()
    ? { path: '/', component: ToWorkplace }
    : {
        path: '/',
        component: Startseite,
        public: true,
        layoutMode: 'noChrome' as const,
      },
  {
    path: '/startseite',
    title: 'Startseite',
    component: Startseite,
    public: true,
    layoutMode: 'noChrome' as const,
  },
  {
    path: '/testsommer',
    title: 'Testsommer',
    component: TestsommerPage,
    public: true,
    layoutMode: 'noChrome' as const,
  },
  { path: '/wrapped', title: 'Wrapped', component: WrappedPage, layoutMode: 'noChrome' as const },
  { path: '/wrapped/:lvId', component: LvWrappedPage, layoutMode: 'noChrome' as const },
  // Unified Text Generator route (wildcard for path-based tab navigation)
  { path: '/texte/*', title: 'Texte', component: GrueneratorenBundle.Texte, withForm: true },
  { path: '/workplace/wissen', component: NotebooksMarketplaceRedirect },
  { path: '/wissen', component: NotebooksMarketplaceRedirect },
  // Chat und Arbeiten sind zwei Tabs einer Seite: ein Route-Eintrag mit
  // optionalem Tab-Segment, damit der Wechsel nichts neu mountet und trotzdem
  // in der History steht. sidebarOnly hält die Leiste an ihrem Platz.
  { path: '/start/:tab?', title: 'Start', component: StartPage, layoutMode: 'sidebarOnly' },
  { path: '/next', title: 'Next', component: NextPage, layoutMode: 'sidebarOnly' },
  // URLs sind F0: die alten Arbeiten-Pfade leiten dauerhaft auf den Tab.
  { path: '/workplace', title: 'Workplace', component: WorkplacePage, layoutMode: 'sidebarOnly' },
  { path: '/workplace/arbeiten', title: 'Arbeiten', component: ArbeitenRedirect },
  // Guided agent creator (default entry: AI brief → pre-filled wizard) + form
  // editor. Available to everyone via SHOW_AGENT_CREATOR; `/agents/:slug` below
  // stays available so existing agents remain usable.
  ...(SHOW_AGENT_CREATOR
    ? ([
        { path: '/agents/new', component: AgentCreatorPage },
        { path: '/agents/new/manual', component: AgentBuilderPage },
        { path: '/agents/:identifier/edit', component: AgentSettingsPage },
        // Volle Höhe: Formular und Leiste stehen mittig, langer Inhalt scrollt für sich.
        { path: '/projekte/rezept/neu', component: RecipeCreatorPage, layoutMode: 'sidebarOnly' },
        {
          path: '/projekte/rezept/:mention/bearbeiten',
          component: RecipeEditorPage,
          layoutMode: 'sidebarOnly',
        },
        { path: '/agentura/rezept/neu', component: LegacyRecipeEditorRedirect },
        { path: '/agentura/rezept/:mention/bearbeiten', component: LegacyRecipeEditorRedirect },
      ] satisfies RouteConfig[])
    : []),
  // EXPERIMENTAL — recurring agent tasks management.
  { path: '/wiederkehrend', title: 'Wiederkehrende Aufgaben', component: RecurringTasksPage },
  { path: '/wiederkehrend/neu', component: RecurringTaskBuilderPage },
  { path: '/wiederkehrend/:id/bearbeiten', component: RecurringTaskBuilderPage },
  { path: '/papierkorb', title: 'Papierkorb', component: TrashPage },
  {
    path: '/mail-eingang',
    title: 'Mail-Eingang',
    component: MailInboxPage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/mail-eingang/:ref',
    title: 'Mail-Eingang',
    component: MailMessagePage,
    layoutMode: 'sidebarOnly',
  },
  // /grueneratoren is the overview of what a person works with (own, shared,
  // starred). /marktplatz is the shop for official, Landesverband and public
  // agents, recipes, Vorlagen, stickers and backgrounds; the product pages of
  // agents and recipes stay under /agentura/agent/<slug> and
  // /agentura/rezept/<mention>. /agentura itself redirects: old overview links
  // (/agentura?cat=meine, /agents) land on /grueneratoren, shop links and the
  // old catalogue link (/skills) on /marktplatz.
  { path: '/agentura/agent/:slug', component: AgentDetailPage },
  { path: '/agentura/rezept/:mention', component: RecipeDetailPage },
  { path: '/agentura/skill/:mention', component: LegacySkillMentionRedirect },
  { path: '/agentura', title: 'Marktplatz', component: AgenturaPage },
  { path: '/grueneratoren', title: 'Grüneratoren', component: GrueneratorenPage },
  { path: '/marktplatz', title: 'Marktplatz', component: MarketplacePage },
  // A Landesverband's page in the Marktplatz; the slug is the hub slug of `/agents/<slug>`.
  { path: '/marktplatz/landesverband/:slug', component: MarketplaceLandesverbandPage },
  {
    path: '/agents',
    component: lazy(() => Promise.resolve({ default: createRedirect('/grueneratoren') })),
  },
  // Chat with a specific system agent at /agents/<slug>. Slug is the agent
  // identifier with the `gruenerator-` prefix stripped (see `getAgentSlug`
  // in @gruenerator/shared/agents). ChatPage handles both this path-based
  // form and the legacy `/chat?agent=<slug>` query form.
  { path: '/agents/:slug', component: ChatPage, layoutMode: 'sidebarOnly' },
  { path: '/desk', component: ArbeitenRedirect },
  // Former /recherche page removed; /notebooks is the canonical entry point. Keep route as redirect for old links.
  {
    path: '/recherche',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks') })),
  },
  {
    path: '/skills',
    component: lazy(() => Promise.resolve({ default: createRedirect('/marktplatz') })),
  },
  { path: '/projekte', title: 'Projekte', component: ProjektePage, layoutMode: 'sidebarOnly' },
  // Kein App-Kopf: die Seite bringt ihre eigene Kopfleiste mit (samt Menüknopf auf dem Handy).
  { path: '/projekte/:idOrSlug', component: ProjektePage, layoutMode: 'rail' },
  // Die Seite einer Rolle (Landesverband, Grüne Jugend …), früher ein Menü der Seitenleiste.
  { path: '/rolle/:key', component: RolePage, layoutMode: 'sidebarOnly' },
  // Legacy /gruppen* → /projekte* (Spaces/Gruppen renamed to Projekte). Keep
  // redirects so pinned favourites and shared links still resolve.
  {
    path: '/gruppen',
    component: lazy(() => Promise.resolve({ default: createRedirect('/projekte') })),
  },
  { path: '/gruppen/:idOrSlug', component: LegacyGruppenIdRedirect },
  { path: '/gruen-o-mat', title: 'Grün-O-Mat', component: GruenOMatDemoPage },
  // ResearchPage removed; /notebooks is the canonical entry point. Keep route as redirect for old links.
  {
    path: '/research',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks') })),
  },
  // Experimental features live under /experiments so the URL signals their
  // status.
  { path: '/experiments', component: ExperimentsIndexPage },
  {
    path: '/experiments/reisekosten',
    component: lazy(() => Promise.resolve({ default: createRedirect('/reisekosten') })),
  },
  { path: '/reisekosten', title: 'Reisekosten', component: ReisekostenListPage },
  // Before the slug route: the first matching entry wins.
  { path: '/reisekosten/neu', component: ReisekostenEventPage },
  { path: '/reisekosten/:slug', component: ReisekostenAbrechnungPage },
  // Feed, Watcher und Themen & Trends sind seit 07.11.2026 eine Seite: erst
  // /briefing, seit 01/2027 /friends.
  // Ihre Pfade (und die älteren /monitor*- und /experiments/monitor*-Pfade)
  // leiten für immer dorthin weiter und öffnen die Karte, die sie ersetzt.
  {
    path: '/briefing',
    component: lazy(() => Promise.resolve({ default: createRedirect('/friends') })),
  },
  {
    path: '/friends',
    title: 'Friends',
    component: MonitorBriefingPage,
    layoutMode: 'sidebarOnly',
    fallback: createElement(BriefingSkeleton),
  },
  { path: '/themen/:topic', component: MonitorTopicPage },
  {
    path: '/umfragen',
    title: 'Umfragen',
    component: MonitorUmfragenPage,
    layoutMode: 'sidebarOnly',
  },
  { path: '/umfragen/:land', component: MonitorUmfragenPage, layoutMode: 'sidebarOnly' },
  {
    path: '/transparenz',
    title: 'Transparenz',
    component: MonitorTransparenzPage,
    layoutMode: 'sidebarOnly',
  },
  ...(
    [
      ['/themen', 'themen'],
      ['/trends', 'trends'],
      ['/watcher', 'gruene'],
      ['/feed', 'landesverbaende'],
      ['/monitor', 'themen'],
      ['/monitor/themen', 'themen'],
      ['/monitor/watcher', 'gruene'],
      ['/monitor/feed', 'landesverbaende'],
      ['/experiments/monitor', 'themen'],
      ['/experiments/monitor/themen', 'themen'],
      ['/experiments/monitor/watcher', 'gruene'],
      ['/experiments/monitor/feed', 'landesverbaende'],
    ] as const
  ).map(([path, card]) => ({ path, component: BriefingRedirect[card] })),
  { path: '/monitor/themen/:topic', component: LegacyMonitorTopicRedirect },
  { path: '/experiments/monitor/themen/:topic', component: LegacyMonitorTopicRedirect },
  {
    path: '/monitor/umfragen',
    component: lazy(() => Promise.resolve({ default: createRedirect('/umfragen') })),
  },
  {
    path: '/experiments/monitor/umfragen',
    component: lazy(() => Promise.resolve({ default: createRedirect('/umfragen') })),
  },
  // Der Administrationsbereich: Überblick unter /admin, jede Unterseite unter
  // /admin/<id> (Registry `features/admin/adminSections.tsx`). Statische Pfade
  // wie /admin/bgst ranken vor `:section`. Auth ist die Vorgabe; das
  // Admin-Gatter sitzt in der Seite (RequireAdmin) und, verbindlich, in jedem
  // Backend-Handler.
  // EINE Route für alles: getrennte Einträge (`/admin`, `/admin/:section`)
  // wären für React Router verschiedene Elemente, und jeder Wechsel zwischen
  // ihnen baute Hülle und Navigation neu auf. `:documentId` trägt nur der
  // Chunk-Inspektor (#3123, der Chat verlinkt `/admin/chunks/:documentId`).
  { path: '/admin/:section?/:documentId?', title: 'Administration', component: AdminPage },
  // Ältere Einstiege leiten für immer weiter (URL-Sonderrecht, CLAUDE.md).
  {
    path: '/admin/skills',
    component: lazy(() => Promise.resolve({ default: createRedirect('/admin/rezepte') })),
  },
  {
    path: '/admin/bgst',
    component: lazy(() => Promise.resolve({ default: createRedirect('/admin') })),
  },
  {
    path: '/admin/landesverband/:lvId',
    component: LandesverbandAdminPage,
  },
  {
    path: '/admin/landesverband/:lvId/:tab',
    component: LandesverbandAdminPage,
  },
  { path: '/icon-test', component: IconAnimationTestPage, channel: 'internal' },
  { path: '/kugel-test', component: KugelVoiceTestPage, channel: 'internal' },
  { path: '/labor/bundestag', component: BundestagQaPage, channel: 'internal' },
  // Admin-only on every instance: the gate sits in the page (RequireAdmin).
  { path: '/voice-agent-test', component: VoiceAgentTestPage },
  {
    path: '/voice-agent-test/mobil',
    component: MobileVoiceAgentPage,
    layoutMode: 'noChrome',
    channel: 'internal',
  },
  { path: '/vorlagen', title: 'Vorlagen', component: GrueneratorenBundle.VorlagenListe },
  { path: '/vorlagen/meine', title: 'Meine Vorlagen', component: VorlagenMeineRedirect },
  // Link-shared Vorlage. `public` because the öffentlich mode has to open
  // without an account; the page itself asks for a login when the link is
  // the login-gated kind.
  { path: '/vorlagen/v/:id', component: GeteilteVorlagePage, public: true },
  {
    path: '/datenbank/vorlagen',
    component: lazy(() => Promise.resolve({ default: createRedirect('/vorlagen') })),
  },
  { path: '/suche', title: 'Suche', component: GrueneratorenBundle.Search, withForm: true },
  { path: '/kommunal', title: 'Kommunal', component: GrueneratorenBundle.Oparl },
  // Notebook overview now lives in the workplace "Wissen" tab; detail routes
  // below keep their canonical /notebooks/:idOrSlug URLs.
  { path: '/notebooks', title: 'Notebooks', component: NotebooksIndex },
  // Explicit routes must come BEFORE the catch-all /notebooks/:idOrSlug so they
  // win the match — react-router resolves by listed order for path-level conflicts.
  {
    path: '/notebooks/neu',
    component: NotebookCreatePage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/notebooks/:id/bearbeiten',
    component: NotebookEditPage,
    layoutMode: 'sidebarOnly',
  },
  // Legacy /notebooks/meine paths → fold to the new single-page surface.
  {
    path: '/notebooks/meine',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks') })),
  },
  {
    path: '/notebooks/meine/neu',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/neu') })),
  },
  {
    path: '/notebooks/:idOrSlug/uebersicht',
    component: NotebookOverviewPage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/notebooks/:idOrSlug',
    component: GrueneratorenBundle.NotebookResolver,
    withForm: true,
    layoutMode: 'sidebarOnly',
  },
  // Legacy notebook redirects → /notebooks/<slug>
  {
    path: '/gruene-notebook',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/grundsatz') })),
  },
  {
    path: '/gruene-bundestag',
    component: lazy(() =>
      Promise.resolve({ default: createRedirect('/notebooks/bundestagsfraktion') })
    ),
  },
  {
    path: '/gruenerator-notebook',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks') })),
  },
  {
    path: '/gruene-oesterreich',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/oesterreich') })),
  },
  {
    path: '/gruene-hamburg',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/hamburg') })),
  },
  {
    path: '/gruene-schleswig-holstein',
    component: lazy(() =>
      Promise.resolve({ default: createRedirect('/notebooks/schleswig-holstein') })
    ),
  },
  {
    path: '/gruene-thueringen',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/thueringen') })),
  },
  {
    path: '/gruene-bayern',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/bayern') })),
  },
  {
    path: '/gruene-berlin',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/berlin') })),
  },
  {
    path: '/gruene-mecklenburg-vorpommern',
    component: lazy(() =>
      Promise.resolve({ default: createRedirect('/notebooks/mecklenburg-vorpommern') })
    ),
  },
  {
    path: '/gruene-brandenburg',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/brandenburg') })),
  },
  {
    path: '/gruene-sachsen-anhalt',
    component: lazy(() =>
      Promise.resolve({ default: createRedirect('/notebooks/sachsen-anhalt') })
    ),
  },
  {
    path: '/gruene-sachsen',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/sachsen') })),
  },
  {
    path: '/gruene-hessen',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/hessen') })),
  },
  {
    path: '/gruene-saarland',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/saarland') })),
  },
  {
    path: '/gruene-nrw',
    component: lazy(() =>
      Promise.resolve({ default: createRedirect('/notebooks/nordrhein-westfalen') })
    ),
  },
  {
    path: '/kommunalwiki',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/kommunalwiki') })),
  },
  {
    path: '/boell-stiftung',
    component: lazy(() =>
      Promise.resolve({ default: createRedirect('/notebooks/boell-stiftung') })
    ),
  },
  {
    path: '/gruenblog',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks/gruenblog') })),
  },
  {
    path: '/notebook',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks') })),
  },
  { path: '/notebook/:id', component: LegacyNotebookIdRedirect },
  { path: '/document/:id', component: DocumentToOfficeRedirect },
  { path: '/documents/:documentId', component: GrueneratorenBundle.DocumentView },
  { path: '/reel', title: 'Simple Reel', component: GrueneratorenBundle.Reel },
  { path: '/reel/beta', component: LegacyReelRedirect },
  { path: '/reel/studio', component: LegacyReelRedirect },
  { path: '/scanner', title: 'Scanner', component: GrueneratorenBundle.Scanner },
  { path: '/zeichenzaehler', title: 'Zeichenzähler', component: ZeichenzaehlerPage },
  { path: '/uebersetzer', title: 'Übersetzer', component: UebersetzerPage },
  { path: '/vertonen', title: 'Grünerator Voice', component: VertonenPage },
  { path: '/voice', title: 'Grünerator Voice', component: VoiceRedirect },
  { path: '/transfer', component: TransferRedirect, channel: 'internal' },
  { path: '/transkription', title: 'Transkription', component: TranskriptionRedirect },
  {
    path: '/subtitler/share/:shareToken',
    component: SharedVideoPage,
    layoutMode: 'noChrome',
    public: true,
  },
  { path: '/share/:shareToken', component: SharedMediaPage, layoutMode: 'noChrome', public: true },
  {
    path: '/erklaert/:slug',
    component: ExplainablePage,
    // Docked in the chat panel (?embedded=true): bare content, no app header.
    layoutMode: isInlineEmbed() ? 'noChrome' : 'default',
  },
  { path: '/e/:token', component: PublicExplainablePage, layoutMode: 'noChrome', public: true },
  { path: '/podcast/:slug', component: PodcastPage },
  // Custom generators are removed — prompts were auto-converted to agents.
  // Keep old links working: create page → recipe creator (new agents are
  // closed); generator → its agent.
  {
    path: '/gruenerator/erstellen',
    component: lazy(() => Promise.resolve({ default: createRedirect('/projekte/rezept/neu') })),
  },
  { path: '/gruenerator/:slug', component: LegacyGeneratorSlugRedirect },
  // Redirects for removed pages
  // Legacy singular `/agent/:slug` URLs now route to the canonical plural
  // `/agents/:slug` so old bookmarks open the agent's chat instead of
  // bouncing to /workplace.
  { path: '/agent/:slug', component: LegacyAgentSlugRedirect },
  {
    path: '/prompt/:slug',
    component: lazy(() => Promise.resolve({ default: createRedirect('/start') })),
  },
  {
    path: '/ask',
    component: lazy(() => Promise.resolve({ default: createRedirect('/notebooks') })),
  },
  { path: '/datenschutz', title: 'Datenschutz', component: Datenschutz, public: true },
  { path: '/impressum', title: 'Impressum', component: Impressum, public: true },
  { path: '/support', title: 'Support', component: Support, public: true },
  {
    path: '/nutzungsbedingungen',
    title: 'Nutzungsbedingungen',
    component: Nutzungsbedingungen,
    public: true,
  },
  { path: '/ki-transparenz', title: 'KI-Transparenz', component: KITransparenz, public: true },
  // Auth-Routen (only components still used after Authentic integration)
  // noChrome so /login can be the same full-bleed hero as the start page —
  // required-mode LoginPage (shown as an overlay on other routes) is
  // unaffected, since it isn't reached via this path. The page brings its own
  // window controls for the frameless desktop window on Windows.
  { path: '/login', component: LoginPage, public: true, layoutMode: 'noChrome' as const },
  // OAuth consent for the MCP authorization server (authorize guarantees a session)
  { path: '/oauth/consent', component: OAuthConsentPage, layoutMode: 'noChrome' },
  { path: '/register', title: 'Registrierung', component: RegistrationPage, public: true },
  // Settings live in a global dialog; these routes only open it (deep links).
  // /profile/* are legacy aliases — old links keep resolving via the same stub.
  { path: '/settings', title: 'Einstellungen', component: SettingsRedirect },
  { path: '/settings/:tab', component: SettingsRedirect },
  { path: '/profile', title: 'Profil', component: SettingsRedirect },
  { path: '/profile/:tab', component: SettingsRedirect },
  { path: '/profile/:tab/*', component: SettingsRedirect },
  // Gruppen-Route
  { path: '/join-group/:joinToken', component: JoinGroupPage },
  {
    // "Rollen einrichten" (chat PlusMenu) → the roles tab.
    path: '/dein-gruenerator',
    component: lazy(() => Promise.resolve({ default: createRedirect('/settings/rollen') })),
  },
  {
    path: '/chat/settings',
    component: lazy(() => Promise.resolve({ default: createRedirect('/settings') })),
  },
  // Thread deep links (Notion-style slug, suffix is the stable key) share one
  // route with bare /chat. Two entries meant RouteComponent's `key={path}`
  // changed on the /chat ↔ /chat/<slug> hop, tearing down AppProviders,
  // PageLayout, the sidebar and its thread-list portal on the very first thread
  // a user opens. React Router ranks the static /chat/settings above this
  // dynamic segment.
  // Geteilte (nur-lesen) Chat-Ansicht. Own entry on purpose — it renders a
  // different page, so the one-entry remount rule of /chat below does not
  // apply; React Router ranks the static `geteilt` segment above the dynamic
  // :threadSlug. Login required (no `public: true`) — link shares are
  // authenticated-only by design.
  {
    path: '/chat/geteilt/:threadSlug',
    component: SharedChatPage,
    layoutMode: 'noChrome',
  },
  {
    path: '/chat/:threadSlug?',
    component: GrueneratorenBundle.Chat,
    layoutMode: 'sidebarOnly',
  },
  { path: '/voice-agent', component: VoiceAgentPage, layoutMode: 'noChrome' },
  // Apps page (mobile apps)
  { path: '/apps', title: 'Apps', component: AppsPage },
  // Public target of the app-download QR codes: phones go to their store, others to /apps.
  { path: '/app', component: AppDownloadRedirect, public: true, layoutMode: 'noChrome' as const },
  // Media Library Route
  { path: '/media-library', title: 'Mediathek', component: MediathekRedirect },
  // Legacy /image-studio/* redirects to /studio/* (dev-only — target is sharepics)
  { path: '/image-studio', component: ImageStudioRedirect, channel: 'internal' },
  { path: '/image-studio/:category', component: ImageStudioCategoryRedirect, channel: 'internal' },
  {
    path: '/image-studio/:category/:type',
    component: ImageStudioCategoryTypeRedirect,
    channel: 'internal',
  },
  // The Bild-Editor is no page of its own any more. The old addresses lead to the Studio.
  { path: '/bild-editor', component: ImagineRedirect },
  { path: '/imagine', component: ImagineRedirect },
  { path: '/imagine/:type', component: ImagineRedirect },
  // "/studio" was the Studio; it is the Workplace now. The literal /studio/* routes
  // below (editors and tools) stay and must stay ahead of /studio/:category, which
  // only redirects links into the retired template wizard. /canvas redirects too.
  { path: '/studio', component: ToWorkplace },
  { path: '/canvas', component: CanvasToStudioRedirect },
  { path: '/studio/bild', component: ToChatRedirect },
  {
    path: '/studio/profilbild',
    component: ProfilbildPage,
    layoutMode: 'sidebarOnly',
  },
  { path: '/studio/erweitern', component: CanvasToStudioRedirect },
  { path: '/studio/freistellen', component: CanvasToStudioRedirect },
  { path: '/studio/mediathek', title: 'Mediathek', component: MediathekRedirect },
  {
    path: '/studio/sticker',
    component: StudioAssetsPage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/studio/sticker/entdecken',
    component: StickerDiscoverRedirect,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/studio/sticker/neu',
    component: StickerCreatorPage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/studio/sticker/gestalten',
    component: StickerCanvasPage,
    layoutMode: 'immersive',
  },
  { path: '/studio/templates/profilbild', component: ProfilbildRedirect },
  { path: '/studio/ki', component: ImageStudioKiRedirect },
  { path: '/studio/ki/:type', component: ImageStudioKiTypeRedirect },
  { path: '/studio/video', title: 'Simple Reel', component: GrueneratorenBundle.Reel },
  // One start page for Untertitel, KI-Schnitt and the Video Editor.
  { path: '/video', title: 'Simple Reel', component: VideoStartPage },
  {
    path: '/studio/videoeditor',
    component: VideoEditorPage,
    layoutMode: 'immersive',
  },
  {
    path: '/studio/videoeditor/:slug',
    component: VideoEditorPage,
    layoutMode: 'immersive',
  },
  // KI-Schnitt: before /studio/:category, like every literal studio path.
  { path: '/studio/ki-schnitt', component: KiSchnittNewPage, layoutMode: 'rail' },
  { path: '/studio/ki-schnitt/:slug', component: KiSchnittProjectPage, layoutMode: 'rail' },
  { path: '/studio/ki-schnitt/:slug/:step', component: KiSchnittProjectPage, layoutMode: 'rail' },
  {
    path: '/parteitage',
    component: ParteitageListPage,
    layoutMode: 'default',
  },
  {
    path: '/parteitage/:slug',
    component: ParteitagPage,
    layoutMode: 'default',
  },
  { path: '/meetings', title: 'Termine', component: MeetingsPage, layoutMode: 'sidebarOnly' },
  // Literal segments before /meetings/:slug; a slug always ends in its suffix.
  {
    path: '/meetings/kalender',
    title: 'Kalender',
    component: MeetingsPage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/meetings/kalender/mein',
    title: 'Mein Kalender',
    component: CalendarPage,
    fallback: createElement(CalendarPageSkeleton),
    layoutMode: 'rail',
  },
  {
    path: '/meetings/kalender/:projekt',
    title: 'Kalender',
    component: CalendarPage,
    fallback: createElement(CalendarPageSkeleton),
    layoutMode: 'rail',
  },
  {
    path: '/meetings/aufnahmen',
    title: 'Aufnahmen',
    component: MeetingsPage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/meetings/aufnahme',
    title: 'Meeting aufnehmen',
    component: RecordingPage,
    layoutMode: 'rail',
  },
  {
    path: '/meetings/auswertung/:recordingId',
    title: 'Auswertung',
    component: EvaluationPage,
    layoutMode: 'rail',
  },
  {
    path: '/meetings/termine',
    title: 'Terminumfragen',
    component: MeetingsPage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/meetings/reisekosten',
    title: 'Reisekosten',
    component: MeetingsPage,
    layoutMode: 'sidebarOnly',
  },
  {
    path: '/meetings/termine/neu',
    title: 'Neue Terminumfrage',
    component: NewPollPage,
    layoutMode: 'sidebarOnly',
  },
  // The link that is sent around. The API answers 401 unless guests may answer.
  {
    path: '/termine/:token',
    title: 'Terminumfrage',
    component: PollPage,
    public: true,
    layoutMode: 'noChrome',
  },
  {
    path: '/termine/:token/bearbeiten',
    title: 'Terminumfrage bearbeiten',
    component: EditPollPage,
    layoutMode: 'sidebarOnly',
  },
  { path: '/meetings/:slug/pruefen', component: MeetingReviewPage, layoutMode: 'rail' },
  { path: '/meetings/:slug', component: MeetingPage, layoutMode: 'rail' },
  { path: '/studio/gallery', title: 'Galerie', component: MediathekRedirect },
  // Collaborative canvas — must come before /studio/:category so the literal
  // "canvas" segment matches first instead of being interpreted as a category.
  {
    path: '/studio/canvas/:id',
    component: CollabCanvasStudioPage,
    layoutMode: 'immersive',
    fallback: createElement(CanvasEditorRouteSkeleton),
  },
  // „Neues Sharepic" in the Studio: a blank canvas, opened on its Vorlagen tab.
  {
    path: '/studio/sharepic/neu',
    component: NewSharepicPage,
    layoutMode: 'immersive',
    fallback: createElement(CanvasEditorRouteSkeleton),
  },
  // The former free-text creator — literal path, before /studio/:category.
  { path: '/studio/freitext', component: ToChatRedirect },
  // Copies a Grünerator-Vorlage into a new canvas — also opened by the mobile web viewer.
  {
    path: '/studio/vorlage/:id',
    component: SharepicVorlageInstantiatePage,
    layoutMode: 'immersive',
    fallback: createElement(CanvasEditorRouteSkeleton),
  },
  // Copies a print Vorlage into a new canvas — the collection launchpad links here.
  {
    path: '/studio/druck/:id',
    component: PrintVorlageInstantiatePage,
    layoutMode: 'immersive',
    fallback: createElement(CanvasEditorRouteSkeleton),
  },
  { path: '/studio/:category', component: RetiredStudioCategoryRedirect },
  { path: '/studio/:category/:type', component: RetiredStudioCategoryRedirect },
  // Pages Feature Routes
  // The Office start page is part of the Workplace now; its editors stay here.
  { path: '/office', component: ToWorkplace },
  // Dispatches to the BlockNote or Univer editor by document_subtype. Public so
  // a shared link reaches guests: the backend and the editors gate access.
  { path: '/office/:id', component: CollabDocRoute, layoutMode: 'rail', public: true },
  // Former type-scoped overviews open the Workplace filtered to their type. Static
  // paths precede their `:id` siblings so the redirect wins over the editor route.
  { path: '/docs', component: DocsIndex },
  { path: '/docs/:id', component: DocumentToOfficeRedirect, public: true },
  { path: '/sheets', component: SheetsToWorkplace },
  { path: '/presentations', component: PresentationsToWorkplace },
  { path: '/boards', component: BoardsToWorkplace },
  { path: '/boards/public/:id', component: PublicBoardPage, layoutMode: 'noChrome', public: true },
  { path: '/boards/:id', component: BoardPage, layoutMode: 'sidebarOnly' },
  // Sites Feature Routes — embedded candidate site builder
  { path: '/sites', component: SitesToWorkplace, layoutMode: 'sidebarOnly' },
  // The creator keeps the sidebar; only the editor goes full screen.
  { path: '/sites/erstellen', component: SitesEditPage, layoutMode: 'sidebarOnly' },
  // Link pages and business cards, with a design to choose.
  { path: '/sites/erstellen/formate', component: SitesEditPage, layoutMode: 'sidebarOnly' },
  // `chatbots` is a reserved site handle: the Chatbot editor, before `/sites/:handle/*`.
  // It has its own back button where the floating sidebar toggle would lie.
  { path: '/sites/chatbots/:slug', component: SitesEditPage, layoutMode: 'rail' },
  // One route for the site and its blog (`blog`): switching between them keeps
  // the editor mounted, so its draft session and open panel survive the move.
  { path: '/sites/:handle/*', component: SitesEditPage, layoutMode: 'immersive' },
  { path: '/sites/login', component: SitesLegacyRedirect, layoutMode: 'immersive', public: true },
  { path: '/sites/demo', component: SitesLegacyRedirect, layoutMode: 'sidebarOnly' },
  { path: '/sites/edit', component: SitesLegacyRedirect, layoutMode: 'sidebarOnly' },
  {
    path: '*',
    component: NotFound,
    public: true,
    // The default layout carries the Grünerator sidebar.
    ...(CURRENT_PRODUCT.id === 'greendesk' && { layoutMode: 'noChrome' as const }),
  },
];

// The docs as a tab of the desktop app; on the web their links open a browser tab.
if (isDesktopApp()) {
  standardRoutes.push({ path: '/doku/*', component: DokuPage, public: true });
}

// Mobile editor is noChrome — added as standard route
standardRoutes.push({
  path: '/mobile-editor',
  component: GrueneratorenBundle.MobileEditor,
  layoutMode: 'noChrome',
});

// The server's sharepic renderer (services/canvas-render drives it headless).
// Public: the page loads nothing of its own; the images of a job load with the
// rights of the person it renders for, via the token the service attaches.
standardRoutes.push({
  path: '/render-host',
  component: GrueneratorenBundle.RenderHost,
  layoutMode: 'noChrome',
  public: true,
});

// Offscreen sharepic renderer for the app's hidden WebView. Deliberately NOT
// `public`: a rendered sharepic can reference stock images behind `requireAuth`,
// so the page needs the session the handoff cookie carries. Nobody navigates
// here by hand — the app opens it through `/api/auth/v2/web-handoff`.
standardRoutes.push({
  path: '/mobile-render',
  component: GrueneratorenBundle.MobileRender,
  layoutMode: 'noChrome',
});

// Flat list of the routes this instance serves. Auth is enforced at mount time
// by `RequireAuth`, not by bucketing routes here. A route opts out of the
// auth gate by setting `public: true`.
export const routes: RouteConfig[] = standardRoutes.filter(
  (r) =>
    isChannelVisibleIn(r.channel, CURRENT_INSTANCE) && isAllowed(CURRENT_PRODUCT.webPaths, r.path)
);

export default routes;
