import { useUserProfileStore } from '@gruenerator/chat/stores';
import { WRAPPED_EDITION, type WrappedFormat, type WrappedMe } from '@gruenerator/contracts';
import { landesverbandIdsForRoles } from '@gruenerator/shared/agents';
import { type ReactNode } from 'react';

import { FEATURE_LABELS, formatEnergy, formatGrams } from '../../../utils/usageFormat';
import { ScrollContainer } from '../engine/ScrollContainer';
import { SlideSection } from '../engine/SlideSection';
import { useQuizGate } from '../engine/useQuizGate';
import {
  CHAT_TOOL_LABELS,
  carTrip,
  chatToolTimes,
  dateLabel,
  dayLabel,
  dayRhythm,
  daysBetween,
  formatCount,
  FORMAT_LABELS,
  formatPercent,
  KIND_LABELS,
  monthLabel,
  NOT_A_WORK,
  SINCE,
  USER_WORK_LABELS,
} from '../format';
import { Bars } from '../slides/Bars';
import { Cover } from '../slides/Cover';
import { MonthChart } from '../slides/MonthChart';
import { Outro } from '../slides/Outro';
import {
  Display,
  Eyebrow,
  Figures,
  Lead,
  Note,
  SinceNote,
  ToolsNote,
  WorksNote,
  YearNote,
} from '../slides/parts';
import { QuizSlide } from '../slides/QuizSlide';
import { ShareSlide } from '../slides/ShareSlide';
import { Teaser } from '../slides/Teaser';

import {
  energyOption,
  featureOption,
  formatOption,
  type GeneralData,
  generalPlan,
  generalShareCard,
  hasPersonalData,
  myTier,
  persona,
  personalShareCard,
  rhythm,
  toQuizModel,
} from './generalStory';

const HIDDEN_KINDS = new Set(['active_users', 'signups']);
/** Chat kinds are a place requests went through, generator formats are what they were. */
const THROUGH: Partial<Record<WrappedFormat, string>> = {
  chat: 'liefen über den Chat',
  notebook: 'liefen über Notebooks',
  search: 'liefen über die Recherche',
  eigener: 'liefen über deinen eigenen Chat',
};
const formatShareSentence = (format: WrappedFormat): string =>
  THROUGH[format] ?? `waren ${FORMAT_LABELS[format]}`;

/** "Im Januar … Generatoren, im November … Chat": the year's shift in one sentence. */
function shift(monthly: NonNullable<GeneralData['platform']['year']>['monthly']): string | null {
  const first = monthly[0];
  const last = monthly[monthly.length - 1];
  if (!first || !last || first.generators === 0 || last.chat === 0) return null;
  return `Im ${monthLabel(first.month)} liefen ${formatCount(first.generators)} Anfragen über die Generatoren, im ${monthLabel(last.month)} ${formatCount(last.chat)} über den Chat.`;
}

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
  const stories = [...index.stories].sort(
    (a, b) => Number(ownLv.includes(b.lvId)) - Number(ownLv.includes(a.lvId))
  );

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
      case 'intro-jahr':
        return (
          <Teaser title="2026 wurde im Grünerator viel geschrieben" lead="Rate mal, wie viel." />
        );
      case 'reveal-jahr': {
        const y = platform.year;
        if (!y) return null;
        const months = y.monthly.map((m) => ({ month: m.month, count: m.chat + m.generators }));
        const strongest = months.reduce<(typeof months)[number] | null>(
          (best, m) => (!best || m.count > best.count ? m : best),
          null
        );
        return (
          <>
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <Figures
              items={[
                { value: formatCount(y.requests), label: 'Anfragen' },
                { value: formatCount(y.activeUsers), label: 'Menschen' },
              ]}
            />
            <MonthChart
              monthly={months}
              strongest={strongest?.month ?? null}
              label="Anfragen pro Monat"
            />
            {shift(y.monthly) && <Lead>{shift(y.monthly)}</Lead>}
            <YearNote />
          </>
        );
      }
      case 'quiz-format':
        return quiz(
          id,
          platform.quizzes.format,
          'Wofür wurde der Grünerator 2026 am häufigsten genutzt?',
          formatOption
        );
      case 'intro-formate':
        return (
          <Teaser title="Eine Sache war beliebter als alle anderen" lead="Rate mal, welche." />
        );
      case 'reveal-formate': {
        const formats = platform.year?.formats ?? [];
        const top = formats[0];
        return (
          <>
            <Display>{top ? `Ganz vorn: ${FORMAT_LABELS[top.format]}` : 'Wofür 2026'}</Display>
            <Bars
              label="Anfragen nach Art"
              items={formats.slice(0, 5).map((f) => ({
                label: FORMAT_LABELS[f.format],
                value: f.count,
                display: formatCount(f.count),
              }))}
            />
            <Lead>
              Bis Juni liefen Social Media, Anträge und Reden über eigene Generatoren. Seitdem macht
              der Chat das alles.
            </Lead>
            <YearNote />
          </>
        );
      }
      case 'info-werkzeuge': {
        const tools = platform.year?.tools ?? [];
        const top = tools[0];
        if (!top) return null;
        return (
          <>
            <Display>{`Ganz vorn im Chat: ${CHAT_TOOL_LABELS[top.tool]}`}</Display>
            <Bars
              label="Chat-Antworten nach Art"
              items={tools.slice(0, 5).map((t) => ({
                label: CHAT_TOOL_LABELS[t.tool],
                value: t.count,
                display: formatCount(t.count),
              }))}
            />
            <Lead>{`Der Chat hat ${chatToolTimes(top.tool, top.count)}.`}</Lead>
            <ToolsNote />
          </>
        );
      }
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
          <Teaser title="Seit August wurde ganz schön viel gefragt" lead="Rate mal, wie viel." />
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
      case 'quiz-du-format':
        return quiz(id, me?.quiz, 'Was hast du 2026 am häufigsten gemacht?', formatOption);
      case 'intro-du-typ':
        return <Teaser title="Was für ein Typ bist du?" lead="Wir haben nachgezählt." />;
      case 'reveal-du-typ': {
        const formats = me?.year?.formats ?? [];
        const who = persona(formats);
        if (!who) return null;
        return (
          <>
            <Eyebrow>Dein Typ</Eyebrow>
            <Display>{who.title}</Display>
            <Bars
              label="Deine Anfragen nach Art"
              items={formats.slice(0, 4).map((f) => ({
                label: FORMAT_LABELS[f.format],
                value: f.count,
                display: formatCount(f.count),
              }))}
            />
            <Lead>
              {who.format
                ? `${formatPercent(who.share)} deiner Anfragen ${formatShareSentence(who.format)}.`
                : `Bei dir ist alles dabei: ${formats
                    .slice(0, 3)
                    .map((f) => FORMAT_LABELS[f.format])
                    .join(', ')}.`}
            </Lead>
            <YearNote />
          </>
        );
      }
      case 'info-du-werkzeuge': {
        const tools = me?.year?.tools ?? [];
        const top = tools[0];
        if (!top) return null;
        return (
          <>
            <Eyebrow>Das hat der Chat für dich getan</Eyebrow>
            <Display>{chatToolTimes(top.tool, top.count)}</Display>
            <Bars
              label="Deine Chat-Antworten nach Art"
              items={tools.slice(0, 4).map((t) => ({
                label: CHAT_TOOL_LABELS[t.tool],
                value: t.count,
                display: formatCount(t.count),
              }))}
            />
            <ToolsNote />
          </>
        );
      }
      case 'info-du-serie': {
        const y = me?.year;
        if (!y) return null;
        const streak = y.longestStreak;
        // Someone who joined in June was not absent from January to May.
        const start =
          y.memberSince && y.memberSince > WRAPPED_EDITION.from
            ? y.memberSince
            : WRAPPED_EDITION.from;
        const windowDays = daysBetween(start, WRAPPED_EDITION.to);
        return (
          <>
            {y.memberSince && <Eyebrow>{`Dabei seit ${dateLabel(y.memberSince)}`}</Eyebrow>}
            <Display>So oft warst du da</Display>
            <Figures
              items={[
                { value: formatCount(y.activeDays), label: 'aktive Tage' },
                ...(y.strongestMonth
                  ? [{ value: monthLabel(y.strongestMonth.month), label: 'dein stärkster Monat' }]
                  : []),
                ...(streak && streak.days >= 2
                  ? [{ value: `${streak.days} Tage`, label: 'am Stück' }]
                  : []),
              ]}
            />
            {dayRhythm(y.activeDays, windowDays) && (
              <Lead>{dayRhythm(y.activeDays, windowDays)}</Lead>
            )}
            {streak && streak.days >= 2 && (
              <Lead>{`Deine längste Serie lief vom ${dayLabel(streak.start)} bis zum ${dayLabel(streak.end)}.`}</Lead>
            )}
          </>
        );
      }
      case 'intro-du-rhythmus':
        return (
          <Teaser title="Und wann arbeitest du eigentlich?" lead="Die Uhrzeit verrät einiges." />
        );
      case 'reveal-du-rhythmus': {
        const y = me?.year;
        if (!y) return null;
        const r = rhythm(y.hours, y.weekdays);
        return (
          <>
            <Display>{r.title}</Display>
            <Figures
              items={[
                r.habit
                  ? { value: formatPercent(r.habit.share), label: r.habit.label }
                  : { value: `${r.peakHour} Uhr`, label: 'deine Lieblingsstunde' },
                { value: r.peakDay, label: 'dein Lieblingstag' },
              ]}
            />
            <Lead>{r.lead}</Lead>
          </>
        );
      }
      case 'intro-du-einordnung':
        return (
          <Teaser
            title="Wie aktiv warst du im Vergleich?"
            lead="Ohne Namen und ohne Rangliste, nur für dich."
          />
        );
      case 'reveal-du-einordnung': {
        const tier = myTier(data);
        if (tier === null || !me?.year) return null;
        return (
          <>
            <Display>
              {tier >= 50
                ? 'Du gehörst zur aktiveren Hälfte'
                : `Du gehörst zu den aktivsten ${tier} %`}
            </Display>
            <Lead>{`Mit ${formatCount(me.year.requests)} Anfragen im Jahr 2026.`}</Lead>
            <YearNote />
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
                      card: personalShareCard(me, myTier(data)),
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
              stories.length > 0
                ? 'Danke, dass du dabei warst. Schau dir an, was in den Landesverbänden los war.'
                : 'Danke, dass du dabei warst.'
            }
            links={[]}
            stories={stories}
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
