import { WRAPPED_EDITION } from '@gruenerator/contracts';
import { motion } from 'motion/react';
import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';

import { ENTER } from '../engine/motion';
import { ScrollContainer } from '../engine/ScrollContainer';
import { SlideSection } from '../engine/SlideSection';
import { useQuizGate } from '../engine/useQuizGate';
import {
  dayLabel,
  daysBetween,
  formatCount,
  formatPercent,
  monthLabel,
  publishingPace,
} from '../format';
import { Bundestag } from '../slides/Bundestag';
import { Cover } from '../slides/Cover';
import { MatchPostcards, MatchSwipe } from '../slides/Match';
import { MonthChart } from '../slides/MonthChart';
import { Outro, type OutroLink } from '../slides/Outro';
import { Display, Eyebrow, Figures, Lead, Note, Stage } from '../slides/parts';
import { People } from '../slides/People';
import { countItems, Tiles } from '../slides/pieces';
import { QuizSlide } from '../slides/QuizSlide';
import { Ranking } from '../slides/Ranking';
import { ShareSlide } from '../slides/ShareSlide';
import { Teaser } from '../slides/Teaser';
import { Words } from '../slides/Words';

import { toQuizModel } from './generalStory';
import {
  type LvData,
  lvNotebookPath,
  lvPlan,
  KLUB_STORY_LV,
  lvShareCard,
  matchDeck,
  monthOption,
  topicName,
  topicOption,
  wordOption,
  lvOption,
  lvPlace,
} from './lvStory';

const AND_LIST = new Intl.ListFormat('de', { type: 'conjunction' });

const EDITION_DAYS = daysBetween(WRAPPED_EDITION.from, WRAPPED_EDITION.to);

export function LvStory({ data }: { data: LvData }) {
  const gate = useQuizGate();
  const { lv, stories } = data;

  const quiz = (
    id: string,
    q: Parameters<typeof toQuizModel>[0] | null,
    question: string,
    format: Parameters<typeof toQuizModel>[2]
  ) =>
    q ? (
      <QuizSlide
        slideId={id}
        quiz={toQuizModel(q, question, format)}
        onAnswer={(c) => gate.record(id, c)}
      />
    ) : null;

  const place = lvPlace(lv); // "in Berlin"
  // Österreich's story is mostly the Klub's motions in the Nationalrat (`klubDocs.ts`),
  // and its people are their movers, not people written about.
  const klub = lv.lvId === KLUB_STORY_LV;
  const documentsLabel = klub ? 'Anträge und Veröffentlichungen' : 'Veröffentlichungen';
  // Topics come only from the Klub's motions: gruene.at pages carry no topic.
  const topicNoun = klub ? 'Anträge' : 'Veröffentlichungen';
  // A busiest day needs at least two (`lvWrapped.ts`), so always plural.
  const dayNoun = klub ? 'Anträgen und Veröffentlichungen' : 'Veröffentlichungen';
  const greens = `die Grünen ${place}`;
  const Greens = `Die Grünen ${place}`;
  const notebook = lvNotebookPath(lv.lvId);
  const links: OutroLink[] = [
    ...(notebook ? [{ to: notebook, label: `Notebook ${lv.name}` }] : []),
    { to: '/wrapped', label: 'Wrapped für alle' },
  ];
  // The match first: the slide before just pointed there.
  const otherStories = stories
    .filter((story) => story.lvId !== lv.lvId)
    .sort((a, b) => Number(b.lvId === lv.match?.lvId) - Number(a.lvId === lv.match?.lvId));

  const slide = (id: string): ReactNode => {
    switch (id) {
      case 'intro':
        return (
          <Cover
            slideId={id}
            eyebrow="Grünerator Wrapped 2026"
            title={`Was hat ${greens} bewegt?`}
            subtitle="Finde es heraus."
          />
        );
      case 'intro-dokumente':
        return (
          <Teaser
            title={`${Greens} hatten 2026 einiges zu sagen`}
            lead="Der Grünerator hat mitgezählt."
          />
        );
      case 'reveal-dokumente':
        return (
          <Stage
            art={
              // Without a Fraktion source (or without party posts) the split would
              // show a 0 tile and repeat the total, so it only appears with both.
              lv.totals.party > 0 && lv.totals.fraktion > 0 ? (
                <Tiles
                  label="Veröffentlichungen nach Absender"
                  items={countItems([
                    { label: 'von der Partei', value: lv.totals.party },
                    {
                      label: klub ? 'Anträge des Klubs' : 'aus der Fraktion',
                      value: lv.totals.fraktion,
                    },
                  ])}
                />
              ) : null
            }
          >
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <Figures items={[{ value: formatCount(lv.totals.documents), label: documentsLabel }]} />
            {publishingPace(lv.totals.documents, EDITION_DAYS) && (
              <Lead>{publishingPace(lv.totals.documents, EDITION_DAYS)}</Lead>
            )}
          </Stage>
        );
      case 'quiz-monat':
        return quiz(
          id,
          lv.quizzes.month,
          `In welchem Monat war bei den Grünen ${place} am meisten los?`,
          monthOption
        );
      case 'intro-verlauf':
        return <Teaser title="Manche Monate waren voller als andere" lead="Welcher lag vorn?" />;
      case 'reveal-verlauf':
        return (
          <Stage
            art={<MonthChart monthly={lv.monthly} strongest={lv.strongestMonth?.month ?? null} />}
          >
            <Display>
              {lv.strongestMonth
                ? `Im ${monthLabel(lv.strongestMonth.month)} war am meisten los`
                : 'Das Jahr im Verlauf'}
            </Display>
            {lv.busiestDay && (
              <Lead>{`Der aktivste Tag war der ${dayLabel(lv.busiestDay.day)} mit ${formatCount(lv.busiestDay.count)} ${dayNoun}.`}</Lead>
            )}
          </Stage>
        );
      case 'quiz-thema':
        return quiz(
          id,
          lv.quizzes.topic,
          `Worüber haben ${greens} am meisten geschrieben?`,
          topicOption
        );
      case 'intro-themen':
        return (
          <Teaser
            title={`${Greens} haben über vieles geschrieben`}
            lead="Ein paar Themen kamen immer wieder."
          />
        );
      case 'reveal-themen':
        return (
          <Stage
            art={
              <Ranking
                label="Häufigste Themen"
                items={lv.topics.slice(0, 5).map((t) => ({
                  label: topicName(t.topic),
                  detail: `${formatCount(t.count)} ${topicNoun} · ${formatPercent(t.share)}`,
                }))}
              />
            }
          >
            <Display>{`Die Top-Themen der Grünen ${place}`}</Display>
          </Stage>
        );
      case 'info-besonders':
        return (
          lv.standout && (
            <>
              <Eyebrow>Im Vergleich</Eyebrow>
              <Display>{`${Greens} schreiben öfter über ${topicName(lv.standout.topic)}`}</Display>
              <Lead>{`${formatPercent(lv.standout.share)} statt ${formatPercent(lv.standout.baselineShare)} im Schnitt aller Landesverbände.`}</Lead>
            </>
          )
        );
      case 'quiz-begriff':
        return quiz(id, lv.quizzes.term, `Welches Wort ist typisch für ${greens}?`, wordOption);
      case 'intro-begriffe':
        return (
          <Teaser
            title="Manche Wörter fallen hier besonders oft"
            lead={`Welche sind typisch für ${greens}?`}
          />
        );
      case 'reveal-begriffe':
        return (
          <Stage art={<Words words={lv.terms.slice(0, 10)} />}>
            <Display>{`So schreiben ${greens}`}</Display>
            <Note>Diese Wörter kommen hier viel öfter vor als in anderen Landesverbänden.</Note>
          </Stage>
        );
      case 'intro-koepfe':
        return klub ? (
          <Teaser
            title="Ein paar Namen standen immer wieder darunter"
            lead="Wer hat die meisten Anträge eingebracht?"
          />
        ) : (
          <Teaser title="Ein paar Namen fielen immer wieder" lead="Über wen wurde geschrieben?" />
        );
      case 'reveal-koepfe':
        return (
          <Stage art={<People people={lv.persons.slice(0, 5)} />}>
            {klub ? (
              <>
                <Display>Diese Abgeordneten haben am meisten eingebracht</Display>
                <Note>
                  Die Zahl zeigt, auf wie vielen Anträgen des Grünen Klubs im Nationalrat sie
                  stehen. Quelle: Parlament Österreich, parlament.gv.at, CC BY 4.0.
                </Note>
              </>
            ) : (
              <>
                <Display>Über diese Menschen wurde am meisten geschrieben</Display>
                <Note>
                  Die Zahl zeigt, in wie vielen Veröffentlichungen sie vorkommen, auch politische
                  Gegner*innen.
                </Note>
              </>
            )}
          </Stage>
        );
      case 'quiz-match':
        return quiz(
          id,
          lv.quizzes.match,
          `Welcher Landesverband tickt am ehesten wie ${greens}?`,
          lvOption
        );
      case 'intro-match':
        return <Teaser title="Ein Landesverband tickt ganz ähnlich" lead="Weißt du, welcher?" />;
      case 'reveal-match': {
        const match = lv.match;
        if (!match) return null;
        const twin = `die Grünen ${lvPlace(match)}`;
        const hasStory = stories.some((story) => story.lvId === match.lvId);
        return (
          <MatchSwipe
            own={lv.lvId}
            deck={matchDeck(data, match.lvId)}
            question={`Wer tickt wie ${greens}?`}
          >
            <Display>It’s a Match!</Display>
            <Lead>{`${Greens} ticken wie ${twin}. Beide schreiben öfter als der Durchschnitt über:`}</Lead>
            <motion.ul variants={ENTER.rise} className="wr-pills">
              {match.shared.map((topic) => (
                <li key={topic}>{topicName(topic)}</li>
              ))}
            </motion.ul>
            {match.words.length > 0 && (
              <Note>{`Typische Wörter bei beiden: ${AND_LIST.format(match.words.map(wordOption))}.`}</Note>
            )}
            {hasStory && (
              <motion.p variants={ENTER.rise}>
                <Link to={`/wrapped/${match.lvId}`} className="wr-link">
                  {`Wrapped ${match.name} ansehen`}
                </Link>
              </motion.p>
            )}
          </MatchSwipe>
        );
      }
      case 'share':
        return (
          <ShareSlide
            title={`Teil das Jahr der Grünen ${place}`}
            cards={[
              { card: lvShareCard(lv), filename: `wrapped-2026-${lv.lvId}.png`, label: lv.name },
            ]}
          />
        );
      case 'bundestag':
        return <Bundestag />;
      case 'outro':
        return (
          <Outro
            title={`Das war das Jahr der Grünen ${place}`}
            lead={
              otherStories.length === 0
                ? 'Weiter geht es hier:'
                : klub
                  ? 'Und die Landesverbände in Deutschland?'
                  : 'Und die anderen Landesverbände?'
            }
            links={links}
            stories={otherStories}
            hero={lv.match && <MatchPostcards own={lv.lvId} match={lv.match.lvId} />}
            heroPhotos={lv.match ? [lv.lvId, lv.match.lvId] : []}
          />
        );
      default:
        return null;
    }
  };

  return (
    <ScrollContainer>
      {lvPlan(data).map((id) => (
        <SlideSection key={id} id={id} forwardBlocked={gate.isOpen(id)}>
          {slide(id)}
        </SlideSection>
      ))}
    </ScrollContainer>
  );
}
