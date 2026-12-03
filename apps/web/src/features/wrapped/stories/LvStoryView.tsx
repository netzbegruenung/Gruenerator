import { WRAPPED_EDITION } from '@gruenerator/contracts';
import { type ReactNode } from 'react';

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
import { Cover } from '../slides/Cover';
import { MonthChart } from '../slides/MonthChart';
import { Outro, type OutroLink } from '../slides/Outro';
import { Display, Eyebrow, Figures, Lead, Note } from '../slides/parts';
import { People } from '../slides/People';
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
  lvShareCard,
  monthOption,
  topicName,
  topicOption,
  wordOption,
} from './lvStory';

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

  const notebook = lvNotebookPath(lv.lvId);
  const links: OutroLink[] = [
    ...(notebook ? [{ to: notebook, label: `Notebook ${lv.name} ansehen` }] : []),
    { to: '/wrapped', label: 'Wrapped für alle' },
    ...stories
      .filter((story) => story.lvId !== lv.lvId)
      .map((story) => ({ to: `/wrapped/${story.lvId}`, label: `Wrapped ${story.name}` })),
  ];

  const slide = (id: string): ReactNode => {
    switch (id) {
      case 'intro':
        return (
          <Cover
            slideId={id}
            eyebrow="Grünerator Wrapped 2026"
            title={`Was hat ${lv.name} bewegt?`}
            subtitle="Finde es heraus."
          />
        );
      case 'intro-dokumente':
        return (
          <Teaser
            title={`${lv.name} hatte 2026 einiges zu sagen`}
            lead="Der Grünerator hat mitgezählt."
          />
        );
      case 'reveal-dokumente':
        return (
          <>
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <Figures
              items={[{ value: formatCount(lv.totals.documents), label: 'Veröffentlichungen' }]}
            />
            <Lead>
              {[
                `${formatCount(lv.totals.party)} von der Partei, ${formatCount(lv.totals.fraktion)} aus der Fraktion.`,
                publishingPace(lv.totals.documents, EDITION_DAYS),
              ]
                .filter(Boolean)
                .join(' ')}
            </Lead>
          </>
        );
      case 'quiz-monat':
        return quiz(
          id,
          lv.quizzes.month,
          `In welchem Monat war bei ${lv.name} am meisten los?`,
          monthOption
        );
      case 'intro-verlauf':
        return <Teaser title="Manche Monate waren voller als andere" lead="Welcher lag vorn?" />;
      case 'reveal-verlauf':
        return (
          <>
            <Display>
              {lv.strongestMonth
                ? `Im ${monthLabel(lv.strongestMonth.month)} war am meisten los`
                : 'Das Jahr im Verlauf'}
            </Display>
            <MonthChart monthly={lv.monthly} strongest={lv.strongestMonth?.month ?? null} />
            {lv.busiestDay && (
              <Lead>{`Der aktivste Tag war der ${dayLabel(lv.busiestDay.day)} mit ${formatCount(lv.busiestDay.count)} ${lv.busiestDay.count === 1 ? 'Veröffentlichung' : 'Veröffentlichungen'}.`}</Lead>
            )}
          </>
        );
      case 'quiz-thema':
        return quiz(
          id,
          lv.quizzes.topic,
          `Worüber hat ${lv.name} am meisten geschrieben?`,
          topicOption
        );
      case 'intro-themen':
        return (
          <Teaser
            title={`${lv.name} hat über vieles geschrieben`}
            lead="Ein paar Themen kamen immer wieder."
          />
        );
      case 'reveal-themen':
        return (
          <>
            <Display>{`Die Top-Themen von ${lv.name}`}</Display>
            <Ranking
              label="Häufigste Themen"
              items={lv.topics.slice(0, 5).map((t) => ({
                label: topicName(t.topic),
                detail: `${formatCount(t.count)} Veröffentlichungen · ${formatPercent(t.share)}`,
              }))}
            />
          </>
        );
      case 'intro-besonders':
        return (
          <Teaser
            title="Jeder Landesverband setzt eigene Schwerpunkte"
            lead={`Und wo liegt der von ${lv.name}?`}
          />
        );
      case 'info-besonders':
        return (
          lv.standout && (
            <>
              <Eyebrow>Das fällt auf</Eyebrow>
              <Display>{`${lv.name} schreibt öfter über ${topicName(lv.standout.topic)}`}</Display>
              <Lead>{`${formatPercent(lv.standout.share)} statt ${formatPercent(lv.standout.baselineShare)} im Schnitt aller Landesverbände.`}</Lead>
            </>
          )
        );
      case 'quiz-begriff':
        return quiz(id, lv.quizzes.term, `Welches Wort ist typisch für ${lv.name}?`, wordOption);
      case 'intro-begriffe':
        return (
          <Teaser
            title="Manche Wörter fallen hier besonders oft"
            lead={`Welche sind typisch für ${lv.name}?`}
          />
        );
      case 'reveal-begriffe':
        return (
          <>
            <Display>{`Typisch ${lv.name}`}</Display>
            <Words words={lv.terms.slice(0, 10)} />
            <Note>Diese Wörter kommen hier viel öfter vor als in anderen Landesverbänden.</Note>
          </>
        );
      case 'intro-koepfe':
        return (
          <Teaser title="Ein paar Namen fielen immer wieder" lead="Wer stand im Mittelpunkt?" />
        );
      case 'reveal-koepfe':
        return (
          <>
            <Display>Diese Köpfe kamen am häufigsten vor</Display>
            <People people={lv.persons.slice(0, 5)} />
            <Note>Die Zahl zeigt, in wie vielen Veröffentlichungen.</Note>
          </>
        );
      case 'share':
        return (
          <ShareSlide
            title={`Teil das Jahr von ${lv.name}`}
            cards={[
              { card: lvShareCard(lv), filename: `wrapped-2026-${lv.lvId}.png`, label: lv.name },
            ]}
          />
        );
      case 'outro':
        return (
          <Outro
            title={`Das war das Jahr von ${lv.name}`}
            lead="Weiter geht es hier:"
            links={links}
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
