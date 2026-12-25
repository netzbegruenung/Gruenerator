import { runTour } from './runTour';

interface Stop {
  target: string;
  title: string;
  description: string;
}

const COMPOSER: Stop = {
  target: '[data-tour="project-composer"]',
  title: 'Im Projekt chatten',
  description:
    'Schreib einfach los. Der Chat kennt die Anweisungen und Dateien des Projekts. Mit „Im Projekt teilen“ sehen ihn auch die anderen Mitglieder.',
};

const WIDGETS: Stop[] = [
  {
    target: '[data-tour="project-widget-workplace"]',
    title: 'Workplace',
    description:
      'Hier liegen alle Dokumente, Tabellen, Präsentationen, Boards und Sharepics des Projekts an einem Ort.',
  },
  {
    target: '[data-tour="project-widget-projektwissen"]',
    title: 'Mitglieder und Wissen',
    description:
      'Hier siehst du, wer dabei ist, und legst fest, was der Grünerator über euer Projekt wissen soll: Anweisungen, Dateien und Rezepte.',
  },
  {
    target: '[data-tour="project-widget-aufgaben"]',
    title: 'Aufgaben',
    description: 'Behalte im Blick, was ansteht. Ein Klick öffnet das ganze Board.',
  },
];

const CUSTOMIZE: Stop = {
  target: '[data-tour="project-customize"]',
  title: 'Deine Anordnung',
  description:
    'Verschiebe Widgets, blende sie aus oder füge neue hinzu. Das ändert nur deine Ansicht.',
};

const hasBox = (el: Element) => el.getClientRects().length > 0;

/** The visible box of an anchor; `display: contents` wrappers have none, something inside does. */
function boxOf(selector: string): Element | null {
  const el = document.querySelector(selector);
  if (!el || hasBox(el)) return el;
  return [...el.querySelectorAll('*')].find(hasBox) ?? null;
}

/** Only stops this project and this person's layout actually show. */
function locate(stops: Stop[]) {
  return stops.flatMap(({ target, title, description }) => {
    const element = boxOf(target);
    return element ? [{ element, popover: { title, description } }] : [];
  });
}

export function startProjekteTour(): void {
  // People arrange their widgets themselves: walk them in page order.
  const widgets = locate(WIDGETS).sort((a, b) =>
    a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1
  );
  runTour('projekte', [
    {
      popover: {
        title: 'Projekte sind neu',
        description:
          'Chats, Inhalte, Aufgaben und Mitglieder stehen jetzt auf einer Seite. Wir zeigen dir kurz, wo was ist.',
      },
    },
    ...locate([COMPOSER]),
    ...widgets,
    ...locate([CUSTOMIZE]),
  ]);
}
