import { useUserProfileStore } from '@gruenerator/chat/stores';
import { WRAPPED_EDITION, type WrappedMe } from '@gruenerator/contracts';
import { landesverbandIdsForRoles } from '@gruenerator/shared/agents';
import { type ReactNode } from 'react';

import { FEATURE_LABELS, formatEnergy, formatGrams } from '../../../utils/usageFormat';
import { ScrollContainer } from '../engine/ScrollContainer';
import { SlideSection } from '../engine/SlideSection';
import { useQuizGate } from '../engine/useQuizGate';
import {
  carTrip,
  dayLabel,
  dayRhythm,
  daysBetween,
  formatCount,
  formatPercent,
  KIND_LABELS,
  NOT_A_WORK,
  SINCE,
  USER_WORK_LABELS,
} from '../format';
import { Bars } from '../slides/Bars';
import { Cover } from '../slides/Cover';
import { Outro, type OutroLink } from '../slides/Outro';
import { Display, Eyebrow, Figures, Lead, Note, SinceNote, WorksNote } from '../slides/parts';
import { QuizSlide } from '../slides/QuizSlide';
import { ShareSlide } from '../slides/ShareSlide';
import { Teaser } from '../slides/Teaser';

import {
  energyOption,
  featureOption,
  type GeneralData,
  generalPlan,
  generalShareCard,
  hasPersonalData,
  personalShareCard,
  toQuizModel,
} from './generalStory';

const HIDDEN_KINDS = new Set(['active_users', 'signups']);
const USAGE_DAYS = daysBetween(WRAPPED_EDITION.usageFrom, WRAPPED_EDITION.to);

/** Messages and words are not works; they get one sentence under the bars. */
function conversation(works: WrappedMe['works']): string | null {
  const parts = [
    works.user_messages > 0 && `${formatCount(works.user_messages)} Nachrichten von dir`,
    works.assistant_words > 0 && `${formatCount(works.assistant_words)} Wörter vom Grünerator`,
  ].filter(Boolean);
  return parts.length > 0 ? `Dazu ${parts.join(' und ')}.` : null;
}

export function GeneralStory({ data }: { data: GeneralData }) {
  const gate = useQuizGate();
  const roles = useUserProfileStore((s) => s.roles);
  const locale = useUserProfileStore((s) => s.locale);
  const { platform, me, index } = data;
  const usage = platform.usage;
  const messages = platform.works.find((w) => w.kind === 'chat_messages')?.count ?? 0;
  const named = (text: string) => (me?.firstName ? `${text}, ${me.firstName}` : text);

  const ownLv = landesverbandIdsForRoles(roles, locale);
  const links: OutroLink[] = [...index.stories]
    .sort((a, b) => Number(ownLv.includes(b.lvId)) - Number(ownLv.includes(a.lvId)))
    .map((story) => ({ to: `/wrapped/${story.lvId}`, label: `Wrapped ${story.name}` }));

  const quiz = (
    id: string,
    q: Parameters<typeof toQuizModel>[0] | null | undefined,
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

  const slide = (id: string): ReactNode => {
    switch (id) {
      case 'intro':
        return (
          <Cover
            slideId={id}
            eyebrow="Grünerator Wrapped 2026"
            title={named('Mach dich bereit')}
            subtitle="Erst siehst du, was alle zusammen geschafft haben. Dann bist du dran."
          />
        );
      case 'intro-werke':
        return <Teaser title="Im Grünerator war 2026 ganz schön was los" lead="Halt dich fest." />;
      case 'reveal-werke':
        return (
          <>
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <Display>Das ist 2026 im Grünerator entstanden</Display>
            <Bars
              label="Erstellte Inhalte"
              items={[...platform.works]
                .filter((w) => !HIDDEN_KINDS.has(w.kind) && !NOT_A_WORK.has(w.kind))
                .sort((a, b) => b.count - a.count)
                .slice(0, 5)
                .map((w) => ({
                  label: KIND_LABELS[w.kind],
                  value: w.count,
                  display: formatCount(w.count),
                }))}
            />
            {messages > 0 && <Lead>{`Dazu ${formatCount(messages)} Chat-Nachrichten.`}</Lead>}
            <WorksNote />
          </>
        );
      case 'quiz-funktion':
        return quiz(
          id,
          platform.quizzes.feature,
          `Was wurde ${SINCE} am häufigsten genutzt?`,
          featureOption
        );
      case 'intro-funktionen':
        return (
          <Teaser title="Ein Werkzeug war beliebter als alle anderen" lead="Rate mal, welches." />
        );
      case 'reveal-funktionen':
        return (
          <>
            <Display>
              {usage?.byFeature[0]
                ? `Ganz vorn: ${FEATURE_LABELS[usage.byFeature[0].feature]}`
                : 'Die beliebtesten Funktionen'}
            </Display>
            <Bars
              label="Anfragen je Funktion"
              items={(usage?.byFeature ?? []).slice(0, 5).map((f) => ({
                label: FEATURE_LABELS[f.feature],
                value: f.requests,
                display: formatCount(f.requests),
              }))}
            />
            <SinceNote />
          </>
        );
      case 'intro-anfragen':
        return (
          <Teaser title="Seit Juli wurde ganz schön viel gefragt" lead="Rate mal, wie viel." />
        );
      case 'reveal-anfragen':
        return (
          usage && (
            <>
              <Eyebrow>Wow</Eyebrow>
              <Figures
                items={[
                  { value: formatCount(usage.requests), label: 'Anfragen' },
                  { value: formatCount(usage.images), label: 'Bilder' },
                  { value: formatCount(usage.transcriptions), label: 'Transkriptionen' },
                  { value: formatCount(usage.searches), label: 'Recherchen' },
                ]}
              />
              <Lead>
                {`Von ${formatCount(usage.activeUsers)} Menschen.${me?.usage ? ' Du warst eine davon.' : ''}`}
              </Lead>
              <SinceNote />
            </>
          )
        );
      case 'quiz-strom':
        return quiz(
          id,
          platform.quizzes.energy,
          `Wie viel Strom haben alle Anfragen ${SINCE} gebraucht?`,
          energyOption
        );
      case 'intro-fussabdruck':
        return (
          <Teaser
            title="Jede Anfrage braucht ein bisschen Strom"
            lead="Was ist da zusammengekommen?"
          />
        );
      case 'info-fussabdruck':
        return (
          usage && (
            <>
              <Display>Und das hat es gekostet</Display>
              <Figures
                items={[
                  { value: formatEnergy(usage.energyWh), label: 'Strom' },
                  { value: formatGrams(usage.emissionsG), label: 'CO₂' },
                ]}
              />
              <Lead>{`So viel CO₂ wie ${carTrip(usage.emissionsG)} Autofahrt.`}</Lead>
              <Note>{`${formatPercent(usage.measuredShare)} des Stroms wurden gemessen, der Rest ist geschätzt.`}</Note>
              <SinceNote />
            </>
          )
        );
      case 'intro-du':
        return (
          <Teaser title={named('Jetzt bist du dran')} lead="Mal sehen, was du so gemacht hast." />
        );
      case 'intro-du-nutzung':
        return (
          <Teaser title="Wie oft warst du eigentlich hier?" lead="Der Grünerator hat mitgezählt." />
        );
      case 'intro-du-fussabdruck':
        return (
          <Teaser title="Auch deine Anfragen brauchten Strom" lead="Wie viel war es bei dir?" />
        );
      case 'reveal-du-werke':
        return (
          me && (
            <>
              <Display>Das hast du geschaffen</Display>
              <Bars
                label="Deine Werke"
                items={Object.entries(me.works)
                  .filter(([key, count]) => count > 0 && !NOT_A_WORK.has(key))
                  .sort(([, a], [, b]) => b - a)
                  .slice(0, 5)
                  .map(([key, count]) => ({
                    label: USER_WORK_LABELS[key as keyof typeof USER_WORK_LABELS],
                    value: count,
                    display: formatCount(count),
                  }))}
              />
              {conversation(me.works) && <Lead>{conversation(me.works)}</Lead>}
              <WorksNote />
            </>
          )
        );
      case 'quiz-du-werkzeug':
        return quiz(
          id,
          me?.quiz,
          `Welches Werkzeug hast du ${SINCE} am häufigsten genutzt?`,
          featureOption
        );
      case 'reveal-du-nutzung': {
        const mine = me?.usage;
        if (!mine) return null;
        const top = mine.byFeature[0];
        return (
          <>
            <Figures
              items={[
                ...(top
                  ? [{ value: FEATURE_LABELS[top.feature], label: 'dein Lieblingswerkzeug' }]
                  : []),
                { value: formatCount(mine.activeDays), label: 'aktive Tage' },
                { value: formatCount(mine.requests), label: 'Anfragen' },
              ]}
            />
            {dayRhythm(mine.activeDays, USAGE_DAYS) && (
              <Lead>{dayRhythm(mine.activeDays, USAGE_DAYS)}</Lead>
            )}
            {mine.busiestDay && (
              <Lead>{`Dein stärkster Tag war der ${dayLabel(mine.busiestDay.day)} mit ${formatCount(mine.busiestDay.requests)} Anfragen.`}</Lead>
            )}
            <SinceNote />
          </>
        );
      }
      case 'reveal-du-fussabdruck':
        return (
          me?.usage && (
            <>
              <Display>Und so viel Strom hat das gebraucht</Display>
              <Figures
                items={[
                  { value: formatEnergy(me.usage.energyWh), label: 'Strom' },
                  { value: formatGrams(me.usage.emissionsG), label: 'CO₂' },
                ]}
              />
              <Lead>{`So viel CO₂ wie ${carTrip(me.usage.emissionsG)} Autofahrt.`}</Lead>
              <SinceNote />
            </>
          )
        );
      case 'info-du-leer':
        return (
          <>
            <Display>Bei dir ist es noch ruhig</Display>
            <Lead>
              Für dich gibt es noch nichts zu zählen. Probier den Grünerator aus, dann steht hier
              bald dein Jahr.
            </Lead>
          </>
        );
      case 'share':
        return (
          <ShareSlide
            title="Teil dein Jahr"
            cards={[
              {
                card: generalShareCard(data),
                filename: 'gruenerator-wrapped-2026.png',
                label: 'Alle zusammen',
              },
              ...(me && hasPersonalData(data)
                ? [
                    {
                      card: personalShareCard(me),
                      filename: 'mein-gruenerator-wrapped-2026.png',
                      label: 'Dein Jahr',
                    },
                  ]
                : []),
            ]}
          />
        );
      case 'outro':
        return (
          <Outro
            title="Das war dein Jahr im Grünerator"
            lead={
              links.length > 0
                ? 'Danke, dass du dabei warst. Schau dir an, was in den Landesverbänden los war.'
                : 'Danke, dass du dabei warst.'
            }
            links={links}
          />
        );
      default:
        return null;
    }
  };

  return (
    <ScrollContainer>
      {generalPlan(data).map((id) => (
        <SlideSection key={id} id={id} forwardBlocked={gate.isOpen(id)}>
          {slide(id)}
        </SlideSection>
      ))}
    </ScrollContainer>
  );
}
