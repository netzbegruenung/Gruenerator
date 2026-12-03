import { useUserProfileStore } from '@gruenerator/chat/stores';
import { landesverbandIdsForRoles } from '@gruenerator/shared/agents';
import { type ReactNode } from 'react';

import { FEATURE_LABELS, formatEnergy, formatGrams } from '../../../utils/usageFormat';
import { ScrollContainer } from '../engine/ScrollContainer';
import { SlideSection } from '../engine/SlideSection';
import { useQuizGate } from '../engine/useQuizGate';
import {
  dayLabel,
  formatCount,
  formatPercent,
  KIND_LABELS,
  SINCE,
  USER_WORK_LABELS,
} from '../format';
import { Bars } from '../slides/Bars';
import { Cover } from '../slides/Cover';
import { Outro, type OutroLink } from '../slides/Outro';
import { BigNumber, Display, Eyebrow, Lead, SinceNote, WorksNote } from '../slides/parts';
import { QuizSlide } from '../slides/QuizSlide';
import { ShareSlide } from '../slides/ShareSlide';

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

export function GeneralStory({ data }: { data: GeneralData }) {
  const gate = useQuizGate();
  const roles = useUserProfileStore((s) => s.roles);
  const locale = useUserProfileStore((s) => s.locale);
  const { platform, me, index } = data;
  const usage = platform.usage;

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
            title="Unser Jahr im Grünerator"
            subtitle="Was wir 2026 gemeinsam geschaffen haben – und wie viel Strom das gekostet hat."
          />
        );
      case 'reveal-werke':
        return (
          <>
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <Display>Das haben wir gemeinsam gemacht</Display>
            <Bars
              label="Erstellte Inhalte"
              items={[...platform.works]
                .filter((w) => !HIDDEN_KINDS.has(w.kind))
                .sort((a, b) => b.count - a.count)
                .slice(0, 6)
                .map((w) => ({
                  label: KIND_LABELS[w.kind],
                  value: w.count,
                  display: formatCount(w.count),
                }))}
            />
            <WorksNote />
          </>
        );
      case 'quiz-funktion':
        return quiz(
          id,
          platform.quizzes.feature,
          `Welche Funktion wurde ${SINCE} am häufigsten genutzt?`,
          featureOption
        );
      case 'reveal-funktionen':
        return (
          <>
            <Display>Die beliebtesten Funktionen</Display>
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
      case 'reveal-anfragen':
        return (
          usage && (
            <>
              <Eyebrow>{`Aktivität ${SINCE}`}</Eyebrow>
              <BigNumber value={formatCount(usage.requests)} label="Anfragen" />
              <BigNumber value={formatCount(usage.images)} label="Bilder" />
              <BigNumber value={formatCount(usage.transcriptions)} label="Transkriptionen" />
              <BigNumber value={formatCount(usage.searches)} label="Recherchen" />
              <Lead>{`Von ${formatCount(usage.activeUsers)} aktiven Personen.`}</Lead>
              <SinceNote />
            </>
          )
        );
      case 'quiz-strom':
        return quiz(
          id,
          platform.quizzes.energy,
          `Wie viel Strom haben alle Anfragen ${SINCE} verbraucht?`,
          energyOption
        );
      case 'info-fussabdruck':
        return (
          usage && (
            <>
              <Display>Der Fußabdruck</Display>
              <BigNumber value={formatEnergy(usage.energyWh)} label="Strom" />
              <BigNumber value={formatGrams(usage.emissionsG)} label="CO₂" />
              <Lead>{`${formatPercent(usage.measuredShare)} des Stroms wurden gemessen, der Rest ist geschätzt.`}</Lead>
              <SinceNote />
            </>
          )
        );
      case 'intro-du':
        return (
          <>
            <Eyebrow>Jetzt wird’s persönlich</Eyebrow>
            <Display>Dein Jahr</Display>
            <Lead>Was du 2026 im Grünerator gemacht hast.</Lead>
          </>
        );
      case 'reveal-du-werke':
        return (
          me && (
            <>
              <Display>Das hast du geschaffen</Display>
              <Bars
                label="Deine Werke"
                items={Object.entries(me.works)
                  .filter(([, count]) => count > 0)
                  .sort(([, a], [, b]) => b - a)
                  .slice(0, 6)
                  .map(([key, count]) => ({
                    label: USER_WORK_LABELS[key as keyof typeof USER_WORK_LABELS],
                    value: count,
                    display: formatCount(count),
                  }))}
              />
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
            <Eyebrow>{`Deine Nutzung ${SINCE}`}</Eyebrow>
            {top && (
              <BigNumber value={FEATURE_LABELS[top.feature]} label="dein Lieblingswerkzeug" />
            )}
            <BigNumber value={formatCount(mine.activeDays)} label="aktive Tage" />
            <BigNumber value={formatCount(mine.requests)} label="Anfragen" />
            {mine.busiestDay && (
              <Lead>{`Dein stärkster Tag: ${dayLabel(mine.busiestDay.day)} mit ${formatCount(mine.busiestDay.requests)} Anfragen.`}</Lead>
            )}
            <SinceNote />
          </>
        );
      }
      case 'reveal-du-fussabdruck':
        return (
          me?.usage && (
            <>
              <Display>Dein Fußabdruck</Display>
              <BigNumber value={formatEnergy(me.usage.energyWh)} label="Strom" />
              <BigNumber value={formatGrams(me.usage.emissionsG)} label="CO₂" />
              <SinceNote />
            </>
          )
        );
      case 'info-du-leer':
        return (
          <>
            <Display>Bei dir ist es noch ruhig</Display>
            <Lead>
              Für dich haben wir noch nichts gezählt. Probier den Grünerator aus, dann steht hier
              bald dein Jahr.
            </Lead>
          </>
        );
      case 'share':
        return (
          <ShareSlide
            cards={[
              { card: generalShareCard(data), filename: 'gruenerator-wrapped-2026.png' },
              ...(me && hasPersonalData(data)
                ? [{ card: personalShareCard(me), filename: 'mein-gruenerator-wrapped-2026.png' }]
                : []),
            ]}
          />
        );
      case 'outro':
        return (
          <Outro
            title="Das war unser Jahr"
            lead={
              links.length > 0
                ? 'Schau dir an, was in den Landesverbänden los war.'
                : 'Danke fürs Mitmachen.'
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
