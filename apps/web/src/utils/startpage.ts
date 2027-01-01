import { type StartPage } from '@gruenerator/contracts';

import { CURRENT_PRODUCT } from '../config/product';

import { isDesktopApp } from './platform';

/**
 * Chat und Arbeiten sind zwei Tabs derselben Seite. Jeder Tab hat einen Pfad,
 * damit Zurück, Neuladen und Lesezeichen ihn behalten; das nackte `/start` ist
 * der Tab aus der Startseiten-Einstellung (siehe `startTabPath`). Die Pfade stehen hier (und nicht in der
 * Umschaltleiste), damit Routing, Sidebar und Rücksprünge dieselbe Quelle lesen,
 * ohne die Komponente samt Animationsbibliothek zu importieren.
 */
export const START_PATH = '/start';

/** Die Desktop-App öffnet auf dem Workplace, auch in jedem neuen Tab. */
export const DESKTOP_HOME_PATH = '/workplace';

/** Wohin `/` und ein Login ohne Ziel führen. */
export const homePath = (): string =>
  isDesktopApp() ? DESKTOP_HOME_PATH : CURRENT_PRODUCT.homePath;

/**
 * Öffnet `/start` auf einem bestimmten Tab, unabhängig von der Einstellung. Ein
 * Produkt ohne `/start` hat keine Tabs, dort ist es immer seine Startseite.
 */
export const startTabLink = (tab: StartPage): string =>
  CURRENT_PRODUCT.homePath === START_PATH ? `${START_PATH}/${tab}` : CURRENT_PRODUCT.homePath;

/**
 * Die Adresse eines Tabs für eine Person: ihr Standard-Tab ist das nackte
 * `/start`, nur der andere trägt ein Segment. So hat jede Ansicht genau eine
 * Adresse, und der Haupteinstieg bleibt ohne Zusatz.
 */
export const startTabPath = (tab: StartPage, home: StartPage): string =>
  tab === home ? START_PATH : startTabLink(tab);

/**
 * Beide Tabs teilen sich die Glas-Optik: Sidebar und Sidebar-Toggle schalten
 * dort in die durchsichtigere Variante. Kein `startsWith(START_PATH)`, weil
 * `/startseite` ebenfalls mit `/start` beginnt.
 */
export const isWorkplaceSurface = (pathname: string): boolean =>
  pathname === START_PATH || pathname.startsWith(`${START_PATH}/`);
