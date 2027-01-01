import { hasLandesverbandContentIn } from '@gruenerator/shared/agents';
import { isToolOfferedIn } from '@gruenerator/shared/instances';
import { type ComponentType, lazy } from 'react';
import { type IconType } from 'react-icons';
import {
  FiActivity,
  FiBarChart2,
  FiBookOpen,
  FiCpu,
  FiFilm,
  FiFlag,
  FiGift,
  FiGlobe,
  FiGrid,
  FiImage,
  FiInbox,
  FiKey,
  FiLayers,
  FiLink,
  FiLifeBuoy,
  FiMap,
  FiMic,
  FiRefreshCw,
  FiServer,
  FiSmartphone,
  FiStar,
  FiUserCheck,
  FiUserX,
  FiUsers,
  FiZap,
} from 'react-icons/fi';

import { type CURRENT_INSTANCE } from '../../config/instance';

import { ReportsNavBadge, SupportNavBadge, VorlagenNavBadge } from './components/AdminNavBadges';

type InstanceId = typeof CURRENT_INSTANCE;

/**
 * Der Administrationsbereich als Registry: jede Unterseite ein Eintrag, ihre
 * Id ist zugleich der Pfad (`/admin/<id>`). Die Ids sind URLs und damit F0 —
 * umbenennen heißt weiterleiten.
 *
 * **Der Satz wird abgeleitet, nicht aufgezählt.** Eine Instanz, die die
 * Vorlagen ausblendet, soll keine Vorlagen prüfen; eine ohne Landesverbände hat
 * niemanden zu verwalten. Beides steht in der Instanz-Registry
 * (`hide.toolIds`, `hide.notebookCategories`) — `available` liest es nur. Kein
 * `if (instanceId === 'bgst')`.
 */
export const ADMIN_GROUPS = [
  { id: 'moderation', label: 'Moderation' },
  { id: 'menschen', label: 'Menschen' },
  { id: 'katalog', label: 'Katalog' },
  { id: 'daten', label: 'Daten' },
  { id: 'werkzeuge', label: 'Werkzeuge' },
] as const;

export type AdminGroupId = (typeof ADMIN_GROUPS)[number]['id'];

export interface AdminSection {
  id: string;
  group: AdminGroupId;
  label: string;
  icon: IconType;
  title: string;
  description?: string;
  /** Zähler neben dem Eintrag in der Navigation, z. B. offene Meldungen. */
  badge?: ComponentType;
  /** Die Seite liest einen zweiten Pfadteil (`/admin/<id>/<detail>`). */
  hasDetail?: boolean;
  /** Ohne Seitenkopf über die ganze Höhe, z. B. ein Chat; die Seite trägt ihre Überschrift selbst. */
  fullHeight?: boolean;
  available?: (instanceId: InstanceId) => boolean;
  Component: ComponentType;
  /** Lädt das Code-Chunk vorab, ohne die Seite zu zeigen. */
  preload: () => void;
}

function lazySection(load: () => Promise<{ default: ComponentType }>) {
  return { Component: lazy(load), preload: () => void load() };
}

const hasLandesverbaende = (instanceId: InstanceId) => hasLandesverbandContentIn(instanceId);

export const ADMIN_SECTIONS = [
  {
    id: 'meldungen',
    group: 'moderation',
    label: 'Meldungen',
    icon: FiFlag,
    title: 'Meldungen',
    description:
      'Gemeldete Inhalte prüfen, entfernen oder die Meldung verwerfen. Ab drei Meldenden ist ein Inhalt automatisch ausgeblendet.',
    badge: ReportsNavBadge,
    ...lazySection(() => import('./tabs/ReportsTab')),
  },
  {
    id: 'support',
    group: 'moderation',
    label: 'Support',
    icon: FiLifeBuoy,
    title: 'Support',
    description:
      'Anliegen an den Support beantworten und erledigen. Unbeantwortete stehen oben; die Person bekommt deine Antwort als Benachrichtigung und per E-Mail.',
    badge: SupportNavBadge,
    hasDetail: true,
    fullHeight: true,
    ...lazySection(() => import('./tabs/SupportTab')),
  },
  {
    id: 'vorlagen',
    group: 'moderation',
    label: 'Vorlagen',
    icon: FiInbox,
    title: 'Vorlagen prüfen',
    description: 'Eingereichte Vorlagen prüfen und für den Marktplatz freigeben.',
    badge: VorlagenNavBadge,
    available: (instanceId) => isToolOfferedIn('vorlagen', instanceId),
    ...lazySection(() => import('./tabs/VorlagenTab')),
  },
  {
    id: 'nutzer',
    group: 'menschen',
    label: 'Nutzer:innen',
    icon: FiUsers,
    title: 'Nutzer:innen',
    description:
      'Wer auf dieser Instanz ein Konto hat. Hier vergibst du Admin-Rechte und schaltest Panda und Sites frei.',
    ...lazySection(() => import('./tabs/UsersTab')),
  },
  {
    id: 'next',
    group: 'menschen',
    label: 'Next',
    icon: FiStar,
    title: 'Next',
    description:
      'Wer eine Funktion nutzen darf: nur Admins, Freigeschaltete in „Next“ oder alle, je Land. Wer freigeschaltet wird, bekommt eine Benachrichtigung und eine E-Mail.',
    ...lazySection(() => import('./tabs/NextTab')),
  },
  {
    id: 'rollen',
    group: 'menschen',
    label: 'Rollen',
    icon: FiUserCheck,
    title: 'Rollen',
    description: 'Welche Rolle sich die Nutzenden selbst gegeben haben.',
    ...lazySection(() => import('./tabs/RolesTab')),
  },
  {
    id: 'landesverbaende',
    group: 'menschen',
    label: 'Landesverbände',
    icon: FiMap,
    title: 'Landesverbände',
    description: 'Verwalte Profilrollen und Adminrechte für die Landesverbände.',
    available: hasLandesverbaende,
    ...lazySection(() => import('./landesverband-assignment/LandesverbandAssignmentTab')),
  },
  {
    id: 'offboarding',
    group: 'menschen',
    label: 'Offboarding',
    icon: FiUserX,
    title: 'Offboarding',
    description:
      'Konten von Personen löschen, die das Grüne Netz verlassen haben. Die Grüne-API meldet sie, du prüfst die Vorschau und startest den Lauf.',
    ...lazySection(() => import('./tabs/OffboardingTab')),
  },
  {
    id: 'rezepte',
    group: 'katalog',
    label: 'Rezepte',
    icon: FiBookOpen,
    title: 'Rezepte',
    description:
      'Welche Rezepte diese Instanz im Katalog anbietet. Ausgeblendete Rezepte bleiben über einen bestehenden Link oder eine explizite @-Erwähnung weiter erreichbar.',
    ...lazySection(() => import('./tabs/SkillsTab')),
  },
  {
    id: 'agents',
    group: 'katalog',
    label: 'Agents',
    icon: FiCpu,
    title: 'Agents',
    description:
      'Welche Agents diese Instanz im Katalog anbietet. Ausgeblendete Agents bleiben über einen bestehenden Link erreichbar. Die Landesverbands-Agents stehen nicht einzeln hier — sie fallen mit ihrem Landesverband.',
    ...lazySection(() => import('./tabs/AgentsTab')),
  },
  {
    id: 'glossar',
    group: 'katalog',
    label: 'Glossar',
    icon: FiGlobe,
    title: 'Übersetzungs-Glossar',
    description:
      'Feste Begriffe für den DeepL-Übersetzer, je Sprachpaar. Greift automatisch auf der Übersetzer-Seite und im Chat.',
    ...lazySection(() => import('./tabs/GlossarTab')),
  },
  {
    id: 'parteitage',
    group: 'katalog',
    label: 'Parteitage',
    icon: FiMic,
    title: 'Parteitage',
    description:
      'Parteitage importieren, Status und Passwort setzen, Reden ausblenden oder endgültig löschen.',
    ...lazySection(() => import('./tabs/ParteitageTab')),
  },
  {
    id: 'statistik',
    group: 'daten',
    label: 'Statistik',
    icon: FiBarChart2,
    title: 'Statistik',
    description:
      'Was auf dieser Instanz entstanden ist, über die Zeit. Nur Summen, keine Personen. Ein Klick auf eine Zeile zeigt Verlauf und Untertypen.',
    ...lazySection(() => import('./tabs/StatisticsTab')),
  },
  {
    id: 'energie',
    group: 'daten',
    label: 'Energie je Turn',
    icon: FiZap,
    title: 'Energie je Turn',
    description:
      'Was eine Chat-Frage an Strom und CO₂ kostet, wie viele Modellaufrufe sie auslöst und wie viel vom Prompt aus dem Cache kommt. Nur Summen, keine Personen.',
    ...lazySection(() => import('./tabs/EnergyTab')),
  },
  {
    // The id is the URL and stays from the time it listed sharepics only.
    id: 'sharepic-qualitaet',
    group: 'daten',
    label: 'Friends-Community',
    icon: FiImage,
    title: 'Friends-Community',
    description:
      'Sharepics und Social-Media-Texte, die Personen geteilt haben. Ohne Angabe, von wem sie stammen, höchstens 90 Tage.',
    ...lazySection(() => import('./tabs/FriendsCommunityTab')),
  },
  {
    id: 'friends',
    group: 'daten',
    label: 'Friends',
    icon: FiUsers,
    title: 'Friends',
    description:
      'Wie oft auf Vorschläge des Social-Friends reagiert wird, nach Art und Thema. Nur Summen ab 5 Personen.',
    ...lazySection(() => import('./tabs/FriendsInsightsTab')),
  },
  {
    id: 'app-updates',
    group: 'daten',
    label: 'App-Updates',
    icon: FiSmartphone,
    title: 'App-Updates',
    description:
      'Welche Stände der Handy-App in den letzten 30 Tagen liefen: der Store-Build oder ein Update aus der Luft, mit der Zahl der angemeldeten Personen (geschätzt).',
    ...lazySection(() => import('./tabs/AppUpdatesTab')),
  },
  {
    id: 'sherpa-id',
    group: 'daten',
    label: 'Sherpa-ID',
    icon: FiKey,
    title: 'Sherpa-ID',
    description:
      'Wie viele Personen aus dem Grünen Netz schon ihre Sherpa-ID mitgebracht haben. Sie wird bei jedem Login gesammelt und ist die Grundlage für die Umstellung des Logins.',
    ...lazySection(() => import('./tabs/SherpaIdTab')),
  },
  {
    id: 'content-sync',
    group: 'daten',
    label: 'Content-Sync',
    icon: FiRefreshCw,
    title: 'Content-Sync',
    description:
      'Was beim Einlesen der Quellen gerade schiefläuft: abgebrochene Läufe, Fehler, Quellen, die nichts mehr finden oder nichts Neues mehr speichern. Darunter der Verlauf aller Läufe der letzten 90 Tage.',
    // Der Sync läuft dort, wo Landesverbands-Inhalte geführt werden; die
    // stündlichen Läufe sind Landesverbands-Läufe.
    available: hasLandesverbaende,
    ...lazySection(() => import('./tabs/ContentSyncTab')),
  },
  {
    id: 'speicher',
    group: 'daten',
    label: 'Speicher',
    icon: FiActivity,
    title: 'Arbeitsspeicher der API',
    description:
      'Wie viel Arbeitsspeicher jeder API-Worker belegt, minütlich gemessen und 14 Tage aufgehoben. Content-Syncs und Neustarts sind markiert.',
    ...lazySection(() => import('./tabs/ServerMemoryTab')),
  },
  {
    id: 'wrapped',
    group: 'daten',
    label: 'Wrapped',
    icon: FiGift,
    title: 'Grünerator Wrapped',
    description:
      'Die Stories der Ausgabe prüfen, rechnen und veröffentlichen: Plattform und je Landesverband. „Dein Jahr“ rechnet live und erscheint hier nicht.',
    available: (instanceId) => isToolOfferedIn('wrapped', instanceId),
    ...lazySection(() => import('./tabs/WrappedTab')),
  },
  {
    id: 'chunks',
    group: 'werkzeuge',
    label: 'Chunk-Inspektor',
    icon: FiLayers,
    hasDetail: true,
    title: 'Chunk-Inspektor',
    description:
      'Was der Abruf zu einem Dokument gespeichert hat — die Chunks in ihrer Reihenfolge, mit den Feldern, die im Punkt liegen. Leere Felder sind nicht berechnet worden, sondern nicht gespeichert.',
    ...lazySection(() => import('./chunk-inspector/ChunkInspectorSection')),
  },
  {
    id: 'tabellen',
    group: 'werkzeuge',
    label: 'Tabellen-Reparatur',
    icon: FiGrid,
    title: 'Tabellen-Reparatur',
    description:
      'Quellen finden, deren Tabellen ein neuer Lauf besser lesen würde, und sie neu indexieren. Ohne Titel und Dateinamen — eine einzelne Quelle öffnet der Chunk-Inspektor.',
    ...lazySection(() => import('./table-repair/TableRepairView')),
  },
  {
    id: 'konnektoren',
    group: 'werkzeuge',
    label: 'Konnektor-Test',
    icon: FiLink,
    title: 'Konnektor-Test',
    description:
      'Google Workspace und Microsoft 365 verbinden, Token prüfen und eine Datei über denselben Abruf lesen, den @connect im Chat nutzt. Geprüft wird immer deine eigene Verbindung.',
    ...lazySection(() =>
      import('./connector-test/ConnectorTestView').then((m) => ({ default: m.ConnectorTestView }))
    ),
  },
  {
    id: 'gruene-api',
    group: 'werkzeuge',
    label: 'Grüne-API-Test',
    icon: FiServer,
    title: 'Grüne-API-Test',
    description: 'Die Anbindung an die Grüne-API von Hand ausprobieren.',
    ...lazySection(() => import('./gruene-api/GrueneApiTestView')),
  },
  {
    id: 'render-benchmark',
    group: 'werkzeuge',
    label: 'Render-Benchmark',
    icon: FiFilm,
    title: 'Render-Benchmark',
    description:
      'Misst, wie lange der Server für ein animiertes Reel braucht – mit einer festen Test-Komposition, ohne echte Videos.',
    ...lazySection(() => import('./render-benchmark/RenderBenchmarkView')),
  },
] as const satisfies readonly AdminSection[];

export type AdminSectionId = (typeof ADMIN_SECTIONS)[number]['id'];

export function adminSectionsFor(instanceId: InstanceId): readonly AdminSection[] {
  return ADMIN_SECTIONS.filter(
    (section: AdminSection) => !section.available || section.available(instanceId)
  );
}
