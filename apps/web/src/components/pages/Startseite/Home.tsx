import { Skeleton } from '@gruenerator/ui';
import { useInView } from 'motion/react';
import { lazy, Suspense, useRef, type ReactNode } from 'react';
// import { Link } from 'react-router-dom';

import ReelMuster from '../../../assets/images/startseite/Reel_Muster.webp';
import { type IconCategory } from '../../../config/icons';
import Icon from '../../common/Icon';
import Footer from '../../layout/Footer/Footer';

import StartpageHero from './StartpageHero';

const MockGenerator = lazy(() => import('./MockGenerator'));
const DocumentsMock = lazy(() => import('./DocumentsMock'));
const ImageComparisonMock = lazy(() => import('./ImageComparisonMock'));
const NotebookMock = lazy(() => import('./NotebookMock'));

// Gate below-fold lazy chunks on viewport visibility. React.lazy only
// code-splits — the chunk still fetches as soon as Suspense mounts, which
// happens on first paint regardless of scroll position. Wrapping defers
// the fetch until the user scrolls close (200px margin so the chunk lands
// before the placeholder enters the viewport).
const LazyOnView = ({ children, fallback }: { children: ReactNode; fallback: ReactNode }) => {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, margin: '200px 0px' });
  return <div ref={ref}>{inView ? children : fallback}</div>;
};

const featureCardClass = [
  'flex flex-col min-[834px]:flex-row items-start min-[834px]:items-center',
  'min-[834px]:justify-between w-full',
  'gap-4 min-[480px]:gap-6 min-[834px]:gap-[30px] lg:gap-10 xl:gap-[60px] 4xl:gap-[70px]',
].join(' ');

const featureContentClass =
  'flex flex-col items-start gap-4 w-full min-[834px]:w-1/2 min-[834px]:flex-[1_1_50%]';

const featureVisualClass = [
  'w-full min-[834px]:w-1/2 min-[834px]:flex-[1_1_50%] relative',
  'min-h-[180px] min-[480px]:min-h-[250px] min-[834px]:min-h-[280px] lg:min-h-[400px]',
].join(' ');

const featureIconClass =
  'flex items-center justify-center w-14 h-14 bg-gradient-to-br from-secondary-600 to-secondary-900 rounded-2xl text-white shadow-md [&_svg]:text-[28px]';

const featureH3Class =
  'text-[1.4rem] min-[480px]:text-[1.6rem] min-[834px]:text-[1.7rem] lg:text-[1.8rem] xl:text-[2rem] font-bold text-foreground-heading mb-4 leading-[1.2]';

const featurePClass =
  'text-[0.95rem] min-[480px]:text-base lg:text-[1.05rem] xl:text-[1.125rem] leading-[1.7] text-foreground opacity-85 m-0';

const featureImageClass =
  'max-w-full max-h-full w-auto h-auto object-contain rounded-lg shadow-[0_8px_24px_rgba(0,0,0,0.12)]';

// const useCaseCardClass =
//   'text-center p-xl bg-background rounded-[var(--spacing-responsive-medium)] shadow-[0_2px_12px_rgba(0,0,0,0.06)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.2)]';

// const useCaseIconClass =
//   'flex items-center justify-center w-[60px] h-[60px] bg-secondary-500 rounded-2xl text-white mx-auto mb-md [&_svg]:text-[28px]';

const containerMaxWidth = 'max-w-[1200px] 3xl:max-w-[1500px] 4xl:max-w-[1600px] 5xl:max-w-[1900px]';

const suspenseFallback = (
  <div className="min-h-[350px] flex items-center justify-center">
    <Skeleton className="w-[90%] h-[250px] bg-background-alt rounded-lg" />
  </div>
);

const FeatureImage = ({ src, alt }: { src: string; alt: string }) => (
  <div className="w-full h-full flex items-center justify-center p-md">
    <img
      src={src}
      alt={alt}
      width={960}
      height={540}
      loading="lazy"
      className={featureImageClass}
    />
  </div>
);

interface FeatureData {
  icon: { category: IconCategory; name: string };
  title: string;
  description: string;
  visual: ReactNode;
}

const FEATURES: FeatureData[] = [
  {
    icon: { category: 'navigation', name: 'texte' },
    title: 'Erstelle Grüne Texte',
    description:
      'Im Chat mit der KI erstellst du Pressemitteilungen, Social Media Posts und mehr. Einfach beschreiben, was du brauchst — der Grünerator liefert.',
    visual: (
      <Suspense fallback={suspenseFallback}>
        <MockGenerator />
      </Suspense>
    ),
  },
  {
    icon: { category: 'navigation', name: 'docs' },
    title: 'Schreibe Dokumente gemeinsam',
    description:
      'Erstelle Anträge, Pressemitteilungen und Protokolle im kollaborativen Editor. Mit KI-Unterstützung und Echtzeit-Zusammenarbeit.',
    visual: (
      <Suspense fallback={suspenseFallback}>
        <DocumentsMock />
      </Suspense>
    ),
  },
  {
    icon: { category: 'navigation', name: 'imagine' },
    title: 'Verwandle Bilder mit KI-Power',
    description:
      'Optimiere deine Bilder mit Grünerator Imagine. Verbessere Qualität, entferne Hintergründe oder erstelle neue Varianten - alles KI-gestützt in Sekunden.',
    visual: (
      <LazyOnView fallback={suspenseFallback}>
        <Suspense fallback={suspenseFallback}>
          <ImageComparisonMock />
        </Suspense>
      </LazyOnView>
    ),
  },
  {
    icon: { category: 'navigation', name: 'notebooks' },
    title: 'Recherchiere in Grünen Quellen',
    description:
      'Stelle Fragen an Grundsatzprogramme, Bundestagsanträge und Kommunalwiki. Das Notebook liefert Antworten mit Quellenangaben.',
    visual: (
      <LazyOnView fallback={suspenseFallback}>
        <Suspense fallback={suspenseFallback}>
          <NotebookMock />
        </Suspense>
      </LazyOnView>
    ),
  },
  {
    icon: { category: 'ui', name: 'video' },
    title: 'Generiere Untertitel für Reels & TikToks',
    description:
      'Generiere automatisch ansprechende Untertitel für deine Videos. Perfekt für Social Media - macht deine Inhalte zugänglicher und erhöht die Reichweite.',
    visual: <FeatureImage src={ReelMuster} alt="Reel Muster - Grünerator generated content" />,
  },
];

// interface UseCaseData {
//   icon: { category: IconCategory; name: string };
//   title: string;
//   description: string;
//   link?: string;
//   label?: string;
// }

// const USE_CASES: UseCaseData[] = [
//   {
//     icon: { category: 'navigation', name: 'barrierefreiheit' },
//     title: 'Barrierefreiheit',
//     description: 'Barrierefreie Texte schneller erstellen – verständlich und inklusiv.',
//     link: '/texte?tab=barrierefreiheit',
//     label: 'Zum Barrierefreiheit Grünerator',
//   },
//   {
//     icon: { category: 'navigation', name: 'suche' },
//     title: 'Websuche',
//     description: 'Finde Vorlagen, Inhalte und Beispiele direkt im Web.',
//     link: '/suche',
//     label: 'Zur Websuche',
//   },
//   {
//     icon: { category: 'actions', name: 'lock' },
//     title: 'Sicherheit',
//     description:
//       'Deine Daten werden sicher in Europa verarbeitet und nicht für KI-Training verwendet.',
//   },
// ];

const Home = () => {
  const contentRef = useRef<HTMLDivElement>(null);
  const scrollToContent = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    contentRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  };

  // PageLayout setzt das einzige <main id="main-content"> — Ziel des Sprung-Links.
  // Ein zweites hier wäre eine doppelte Landmark.
  return (
    <div>
      <StartpageHero onScrollToContent={scrollToContent} />

      <div className="sp-content" ref={contentRef}>
        <section
          className="py-20 bg-gradient-to-b from-background to-background-alt dark:[background:none] relative overflow-hidden"
          aria-labelledby="ai-partner-title"
        >
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(70,215,0,0.03)_0%,transparent_70%)] pointer-events-none will-change-[opacity]" />

          <div className="max-w-[1280px] 3xl:max-w-[1500px] 4xl:max-w-[1600px] 5xl:max-w-[1900px] mx-auto px-5 md:px-10 4xl:px-[60px]">
            <h2
              id="ai-partner-title"
              className="text-[2em] md:text-5xl 4xl:text-[3.2rem] 5xl:text-[3.5rem] font-bold text-center mb-10 md:mb-20 4xl:mb-[90px] 5xl:mb-[100px] bg-gradient-to-br from-[var(--primary)] to-[var(--klee)] bg-clip-text text-transparent dark:[background:none] dark:[-webkit-text-fill-color:var(--white)] dark:text-white"
            >
              KI Speziell für Grüne
            </h2>

            <div className="flex flex-col gap-9 min-[480px]:gap-[50px] min-[834px]:gap-[70px] lg:gap-[90px] 4xl:gap-[140px] 5xl:gap-[160px]">
              {FEATURES.map((feature) => (
                <div key={feature.title} className={featureCardClass}>
                  <div className={featureContentClass}>
                    <div className={featureIconClass}>
                      <Icon category={feature.icon.category} name={feature.icon.name} />
                    </div>
                    <div>
                      <h3 className={featureH3Class}>{feature.title}</h3>
                      <p className={featurePClass}>{feature.description}</p>
                    </div>
                  </div>
                  <div className={featureVisualClass}>{feature.visual}</div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* <section className="py-2xl bg-background" aria-labelledby="use-cases-title">
          <div className={`${containerMaxWidth} mx-auto px-5 md:px-2xl`}>
            <h2
              id="use-cases-title"
              className="text-[2em] lg:text-[2.5em] font-semibold text-center text-foreground-heading mb-xl"
            >
              Und es gibt noch mehr
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-lg">
              {USE_CASES.map((useCase) => (
                <div key={useCase.title} className={useCaseCardClass}>
                  <div className={useCaseIconClass}>
                    <Icon category={useCase.icon.category} name={useCase.icon.name} />
                  </div>
                  <h3 className="text-[1.4em] font-semibold text-foreground-heading mb-md">
                    {useCase.link ? (
                      <Link to={useCase.link} aria-label={useCase.label}>
                        {useCase.title}
                      </Link>
                    ) : (
                      useCase.title
                    )}
                  </h3>
                  <p className="text-base leading-[1.6] text-foreground m-0">
                    {useCase.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section> */}

        <Footer />
      </div>
    </div>
  );
};

export default Home;
