import { type ReactNode } from 'react';

import { ScrollContainer } from '../engine/ScrollContainer';
import { SlideSection } from '../engine/SlideSection';
import { useQuizGate } from '../engine/useQuizGate';
import { dayLabel, formatCount, formatPercent, monthLabel } from '../format';
import { Bars } from '../slides/Bars';
import { Cover } from '../slides/Cover';
import { MonthChart } from '../slides/MonthChart';
import { Outro, type OutroLink } from '../slides/Outro';
import { BigNumber, Display, Eyebrow, Lead, Note } from '../slides/parts';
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
            subtitle="Das Jahr in den Dokumenten: was erschienen ist, welche Themen vorn lagen und wer genannt wurde."
          />
        );
      case 'reveal-dokumente':
        return (
          <>
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <BigNumber value={formatCount(lv.totals.documents)} label="Dokumente" />
            <Lead>{`${formatCount(lv.totals.party)} von der Partei, ${formatCount(lv.totals.fraktion)} aus der Fraktion.`}</Lead>
          </>
        );
      case 'quiz-monat':
        return quiz(
          id,
          lv.quizzes.month,
          'In welchem Monat erschienen die meisten Dokumente?',
          monthOption
        );
      case 'reveal-verlauf':
        return (
          <>
            <Display>Das Jahr im Verlauf</Display>
            <MonthChart monthly={lv.monthly} strongest={lv.strongestMonth?.month ?? null} />
            {lv.strongestMonth && (
              <Lead>{`Stärkster Monat: ${monthLabel(lv.strongestMonth.month)} mit ${formatCount(lv.strongestMonth.count)} Dokumenten.`}</Lead>
            )}
            {lv.busiestDay && (
              <Lead>{`Aktivster Tag: ${dayLabel(lv.busiestDay.day)} mit ${formatCount(lv.busiestDay.count)} ${lv.busiestDay.count === 1 ? 'Dokument' : 'Dokumenten'}.`}</Lead>
            )}
            <Note>{`Zeitangaben beruhen auf ${formatCount(lv.totals.dated)} Dokumenten mit tagesgenauem Datum.`}</Note>
          </>
        );
      case 'quiz-thema':
        return quiz(
          id,
          lv.quizzes.topic,
          `Welches Thema kam bei ${lv.name} am häufigsten vor?`,
          topicOption
        );
      case 'reveal-themen':
        return (
          <>
            <Display>Die Top-Themen</Display>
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
              <Display>{`Hier geht es öfter um ${topicName(lv.standout.topic)}`}</Display>
              <Lead>{`${formatPercent(lv.standout.share)} der Dokumente – im Schnitt aller Landesverbände sind es ${formatPercent(lv.standout.baselineShare)}.`}</Lead>
            </>
          )
        );
      case 'quiz-begriff':
        return quiz(id, lv.quizzes.term, `Welches Wort ist typisch für ${lv.name}?`, wordOption);
      case 'reveal-begriffe':
        return (
          <>
            <Display>Typische Begriffe</Display>
            <Words words={lv.terms.slice(0, 10)} />
            <Note>
              Wörter, die hier deutlich öfter vorkommen als in den anderen Landesverbänden. Die Zahl
              sagt, in wie vielen Dokumenten.
            </Note>
          </>
        );
      case 'reveal-koepfe':
        return (
          <>
            <Display>Die Köpfe</Display>
            <People people={lv.persons.slice(0, 5)} />
            <Note>Am häufigsten genannt. Die Zahl sagt, in wie vielen Dokumenten.</Note>
          </>
        );
      case 'reveal-formate':
        return (
          <>
            <Display>Die Formate</Display>
            <Bars
              label="Häufigste Formate"
              items={lv.formats.slice(0, 5).map((f) => ({
                label: f.label,
                value: f.count,
                display: formatCount(f.count),
              }))}
            />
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
        return <Outro title="Das war das Jahr" lead="Weiter geht es hier:" links={links} />;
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
