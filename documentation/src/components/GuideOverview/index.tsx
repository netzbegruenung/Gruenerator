import type { ReactNode } from 'react';
import Link from '@docusaurus/Link';
import Heading from '@theme/Heading';
import { VideoRow, type Video } from '@site/src/components/VideoLibrary';
import * as Drawings from './drawings';
import styles from './styles.module.css';

/**
 * The parts of the introduction page: three guides to try first and the explainer videos. Both
 * lists are kept by hand on purpose; the full list of guides is the sidebar.
 */

const FIRST_STEPS: { to: string; title: string; text: string; Drawing: () => ReactNode }[] = [
  {
    to: '/docs/guides/chat/texte-im-chat-schreiben',
    title: 'Texte im Chat schreiben',
    text: 'Beschreib, was du brauchst, und überarbeite den Entwurf im selben Chat.',
    Drawing: Drawings.KachelTexteImChat,
  },
  {
    to: '/docs/guides/einrichten/gruenerator-personalisieren',
    title: 'Grünerator personalisieren',
    text: 'Einmal festlegen, wie er für dich schreibt.',
    Drawing: Drawings.KachelPersonalisieren,
  },
  {
    to: '/docs/guides/bilder-videos/ki-bilder-erstellen',
    title: 'KI-Bilder erstellen',
    text: 'Motiv beschreiben, Bild herunterladen.',
    Drawing: Drawings.KachelKiBilder,
  },
];

const VIDEOS: Video[] = [
  {
    title: 'Sharepics erstellen',
    duration: '2:40',
    src: '/videos/sharepic-erstellen.mp4',
    poster: '/img/guides/videos/sharepic-erstellen.webp',
    to: '/docs/guides/bilder-videos/sharepic-erstellen',
    Drawing: Drawings.VideoSharepics,
  },
  {
    title: 'Dokument bearbeiten',
    duration: '1:20',
    src: '/videos/dokument-bearbeiten.mp4',
    poster: '/img/guides/videos/dokument-bearbeiten.webp',
    to: '/docs/guides/texte-dokumente/dokument-bearbeiten',
    Drawing: Drawings.VideoDokument,
  },
  {
    title: 'Notebooks nutzen',
    duration: '1:34',
    src: '/videos/notebooks-im-gruenerator.mp4',
    to: '/docs/guides/notebooks/eigenes-notebook-erstellen',
    Drawing: Drawings.VideoNotebooks,
  },
  {
    title: 'Projekte starten',
    duration: '1:18',
    src: '/videos/projekte-im-gruenerator.mp4',
    poster: '/img/guides/videos/projekte.webp',
    to: '/docs/guides/projekte/projekt-erstellen',
    Drawing: Drawings.VideoProjekte,
  },
  {
    title: 'Aufgaben im Board planen',
    duration: '1:34',
    src: '/videos/board-aufgaben.mp4',
    poster: '/img/guides/videos/board-aufgaben.webp',
    to: '/docs/guides/texte-dokumente/board-fuer-aufgaben-nutzen',
    Drawing: Drawings.VideoBoard,
  },
  {
    title: 'Texte im Chat schreiben',
    duration: '1:27',
    src: '/videos/texte-im-chat-schreiben.mp4',
    poster: '/img/guides/videos/texte-im-chat.webp',
    to: '/docs/guides/chat/texte-im-chat-schreiben',
    Drawing: Drawings.VideoTexteImChat,
  },
  {
    title: 'Termin finden',
    duration: '1:15',
    src: '/videos/terminumfragen.mp4',
    poster: '/img/guides/videos/terminumfragen.webp',
    to: '/docs/guides/meetings-termine/terminumfrage-erstellen',
    Drawing: Drawings.VideoTerminumfrage,
  },
  {
    title: 'Meetings auswerten',
    duration: '1:35',
    src: '/videos/meetings.mp4',
    poster: '/img/guides/videos/meetings.webp',
    to: '/docs/guides/meetings-termine/meeting-aufnehmen',
    Drawing: Drawings.VideoMeetings,
  },
  {
    title: 'Kalender nutzen',
    duration: '1:52',
    src: '/videos/kalender.mp4',
    poster: '/img/guides/videos/kalender.webp',
    to: '/docs/guides/meetings-termine/kalender-nutzen',
    Drawing: Drawings.VideoKalender,
  },
];

/** The children stand between the tiles and the videos. */
export default function GuideOverview({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className={styles.overview}>
      <Heading as="h2" id="ausprobieren" className={styles.heading}>
        Ausprobieren
      </Heading>
      <div className={styles.tiles}>
        {FIRST_STEPS.map(({ to, title, text, Drawing }) => (
          <Link key={to} to={to} className={styles.tile}>
            <span className={styles.stage}>
              <Drawing />
            </span>
            <span className={styles.words}>
              <strong className={styles.title}>{title}</strong>
              <span className={styles.text}>{text}</span>
            </span>
          </Link>
        ))}
      </div>
      {children}
      <VideoRow
        videos={VIDEOS}
        heading={
          <Heading as="h2" id="videos" className={styles.heading}>
            Videos
          </Heading>
        }
        headingId="videos"
      />
    </div>
  );
}

export function Lead({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.lead}>{children}</div>;
}

/** Plain text blocks; the words stay in the MDX, so search and chat find them. */
export function Texts({ children }: { children: ReactNode }): ReactNode {
  return <div className={styles.texts}>{children}</div>;
}
