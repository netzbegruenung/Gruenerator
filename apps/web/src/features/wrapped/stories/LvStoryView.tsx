import { type ReactNode } from 'react';

import { ScrollContainer } from '../engine/ScrollContainer';
import { SlideSection } from '../engine/SlideSection';
import { useQuizGate } from '../engine/useQuizGate';
import { dayLabel, formatCount, formatPercent, monthLabel } from '../format';
import { Bars } from '../slides/Bars';
import { Cover } from '../slides/Cover';
import { MonthChart } from '../slides/MonthChart';
import { Outro, type OutroLink } from '../slides/Outro';
import { Display, Eyebrow, Figures, Lead, Note } from '../slides/parts';
import { People } from '../slides/People';
import { QuizSlide } from '../slides/QuizSlide';
import { ShareSlide } from '../slides/ShareSlide';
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
            title={lv.name}
            subtitle="Euer Jahr 2026: was ihr veröffentlicht habt, worüber ihr am meisten geschrieben habt und wer dabei vorkam."
          />
        );
      case 'reveal-dokumente':
        return (
          <>
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <Figures
              items={[{ value: formatCount(lv.totals.documents), label: 'Veröffentlichungen' }]}
            />
            <Lead>{`${formatCount(lv.totals.party)} von der Partei, ${formatCount(lv.totals.fraktion)} aus der Fraktion.`}</Lead>
          </>
        );
      case 'quiz-monat':
        return quiz(
          id,
          lv.quizzes.month,
          'In welchem Monat habt ihr am meisten veröffentlicht?',
          monthOption
        );
      case 'reveal-verlauf':
        return (
          <>
            <Display>Euer Jahr im Verlauf</Display>
            <MonthChart monthly={lv.monthly} strongest={lv.strongestMonth?.month ?? null} />
            {lv.strongestMonth && (
              <Lead>{`Stärkster Monat: ${monthLabel(lv.strongestMonth.month)} mit ${formatCount(lv.strongestMonth.count)} Veröffentlichungen.`}</Lead>
            )}
            {lv.busiestDay && (
              <Lead>{`Aktivster Tag: ${dayLabel(lv.busiestDay.day)} mit ${formatCount(lv.busiestDay.count)} ${lv.busiestDay.count === 1 ? 'Veröffentlichung' : 'Veröffentlichungen'}.`}</Lead>
            )}
          </>
        );
      case 'quiz-thema':
        return quiz(
          id,
          lv.quizzes.topic,
          'Über welches Thema habt ihr am meisten geschrieben?',
          topicOption
        );
      case 'reveal-themen':
        return (
          <>
            <Display>Eure Top-Themen</Display>
            <Bars
              label="Häufigste Themen"
              items={lv.topics.slice(0, 5).map((t) => ({
                label: topicName(t.topic),
                value: t.count,
                display: `${formatCount(t.count)} · ${formatPercent(t.share)}`,
              }))}
            />
          </>
        );
      case 'info-besonders':
        return (
          lv.standout && (
            <>
              <Eyebrow>Das fällt auf</Eyebrow>
              <Display>{`Bei euch geht es öfter um ${topicName(lv.standout.topic)}`}</Display>
              <Lead>{`${formatPercent(lv.standout.share)} eurer Veröffentlichungen – im Schnitt aller Landesverbände sind es ${formatPercent(lv.standout.baselineShare)}.`}</Lead>
            </>
          )
        );
      case 'quiz-begriff':
        return quiz(id, lv.quizzes.term, 'Welches Wort ist typisch für euch?', wordOption);
      case 'reveal-begriffe':
        return (
          <>
            <Display>Eure Wörter</Display>
            <Words words={lv.terms.slice(0, 10)} />
            <Note>Diese Wörter kamen bei euch viel öfter vor als anderswo.</Note>
          </>
        );
      case 'reveal-koepfe':
        return (
          <>
            <Display>Eure Köpfe</Display>
            <People people={lv.persons.slice(0, 5)} />
            <Note>Wer bei euch am häufigsten vorkam.</Note>
          </>
        );
      case 'share':
        return (
          <ShareSlide
            cards={[
              { card: lvShareCard(lv), filename: `wrapped-2026-${lv.lvId}.png`, label: lv.name },
            ]}
          />
        );
      case 'outro':
        return <Outro title="Das war euer Jahr" lead="Weiter geht es hier:" links={links} />;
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
