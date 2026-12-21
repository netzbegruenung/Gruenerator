import { useUserProfileStore } from '@gruenerator/chat/stores';
import { WRAPPED_EDITION, type WrappedMe } from '@gruenerator/contracts';
import { landesverbandIdsForRoles } from '@gruenerator/shared/agents';
import { type ReactNode } from 'react';

import { FEATURE_LABELS, formatEnergy, formatGrams } from '../../../utils/usageFormat';
import { ScrollContainer } from '../engine/ScrollContainer';
import { SlideSection } from '../engine/SlideSection';
import { useQuizGate } from '../engine/useQuizGate';
import {
  CHAT_TOOL_ICONS,
  CHAT_TOOL_LABELS,
  carTrip,
  dateLabel,
  dayLabel,
  dayRhythm,
  daysBetween,
  formatCount,
  FORMAT_LABELS,
  formatPercent,
  KIND_LABELS,
  lookupSentence,
  monthLabel,
  NOT_A_WORK,
  SINCE,
  USER_WORK_LABELS,
} from '../format';
import { Bundestag } from '../slides/Bundestag';
import { Cover } from '../slides/Cover';
import { MonthChart } from '../slides/MonthChart';
import { Outro } from '../slides/Outro';
import {
  Callout,
  Display,
  Eyebrow,
  Figures,
  Lead,
  Note,
  MadeNote,
  SinceNote,
  Stage,
  WorksNote,
  YearNote,
} from '../slides/parts';
import {
  Bars,
  Clock,
  countItems,
  DotGrid,
  Panel,
  Receipt,
  Tiles,
  TypeCard,
} from '../slides/pieces';
import { QuizSlide } from '../slides/QuizSlide';
import { ShareSlide } from '../slides/ShareSlide';
import { Teaser } from '../slides/Teaser';

import {
  creations,
  energyOption,
  featureOption,
  type GeneralData,
  generalPlan,
  generalShareCard,
  hasPersonalData,
  myTier,
  persona,
  type Persona,
  personalShareCard,
  rhythm,
  toolOption,
  toQuizModel,
} from './generalStory';

const HIDDEN_KINDS = new Set(['active_users', 'signups']);
/** What the chat made, as cards with their icons. */
const madeItems = (made: ReturnType<typeof creations>, limit: number) =>
  countItems(
    made.map((t) => ({
      label: CHAT_TOOL_LABELS[t.tool],
      value: t.count,
      icon: CHAT_TOOL_ICONS[t.tool],
    })),
    limit
  );

/** One sentence under "Dein Typ", from what the type was read from. */
function typeLead(who: Persona): string {
  if (who.basis === 'made') {
    return who.top
      ? `Am häufigsten hast du dir ${CHAT_TOOL_LABELS[who.top]} erstellen lassen.`
      : `Bei dir ist alles dabei: ${who.made
          .slice(0, 3)
          .map((t) => CHAT_TOOL_LABELS[t.tool])
          .join(', ')}.`;
  }
  if (who.basis === 'generator') {
    return `Am häufigsten hast du ${FORMAT_LABELS[who.format]} mit den Generatoren geschrieben.`;
  }
  return 'Du hast den Chat vor allem zum Schreiben genutzt.';
}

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
          <Stage
            art={
              <Tiles
                label="Erstellte Inhalte"
                items={countItems(
                  platform.works
                    .filter((w) => !HIDDEN_KINDS.has(w.kind) && !NOT_A_WORK.has(w.kind))
                    .map((w) => ({ label: KIND_LABELS[w.kind], value: w.count })),
                  5
                )}
              />
            }
          >
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <Display>Das ist 2026 im Grünerator entstanden</Display>
            {messages > 0 && <Lead>{`Dazu ${formatCount(messages)} Chat-Nachrichten.`}</Lead>}
            <WorksNote />
          </Stage>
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
          <Stage
            art={
              <>
                <MonthChart
                  monthly={months}
                  strongest={strongest?.month ?? null}
                  label="Anfragen pro Monat"
                />
                {strongest && <Callout>{`${monthLabel(strongest.month)}!`}</Callout>}
              </>
            }
          >
            <Eyebrow>Januar bis November 2026</Eyebrow>
            <Figures
              items={[
                { value: formatCount(y.requests), label: 'Anfragen' },
                { value: formatCount(y.activeUsers), label: 'Menschen' },
              ]}
            />
            {shift(y.monthly) && <Lead>{shift(y.monthly)}</Lead>}
            <YearNote />
          </Stage>
        );
      }
      case 'quiz-erstellt':
        return quiz(
          id,
          platform.quizzes.tool,
          'Was hat der Chat 2026 neben Texten am häufigsten erstellt?',
          toolOption
        );
      case 'intro-erstellt':
        return (
          <Teaser
            title="Neben Texten entstand noch viel mehr"
            lead="Rate mal, was am häufigsten."
          />
        );
      case 'reveal-erstellt': {
        const tools = platform.year?.tools ?? [];
        const made = creations(tools);
        const top = made[0];
        if (!top) return null;
        return (
          <Stage
            art={
              <Panel title="Im Chat erstellt">
                <Bars label="Im Chat erstellt oder bearbeitet" items={madeItems(made, 4)} />
              </Panel>
            }
          >
            <Display>{`Neben Texten am häufigsten: ${CHAT_TOOL_LABELS[top.tool]}`}</Display>
            <MadeNote />
          </Stage>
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
          <Stage
            art={
              <Tiles
                label="Anfragen je Funktion"
                items={countItems(
                  (usage?.byFeature ?? []).map((f) => ({
                    label: FEATURE_LABELS[f.feature],
                    value: f.requests,
                  })),
                  5
                )}
              />
            }
          >
            <Display>
              {usage?.byFeature[0]
                ? `Ganz vorn: ${FEATURE_LABELS[usage.byFeature[0].feature]}`
                : 'Die beliebtesten Funktionen'}
            </Display>
            <SinceNote />
          </Stage>
        );
      case 'intro-anfragen':
        return (
          <Teaser title="Seit August wurde ganz schön viel gefragt" lead="Rate mal, wie viel." />
        );
      case 'reveal-anfragen':
        return (
          usage && (
            <Stage
              art={
                <Tiles
                  label="Seit August"
                  items={countItems([
                    { label: 'Bilder', value: usage.images },
                    { label: 'Transkriptionen', value: usage.transcriptions },
                    { label: 'Recherchen', value: usage.searches },
                  ])}
                />
              }
            >
              <Eyebrow>Wow</Eyebrow>
              <Figures items={[{ value: formatCount(usage.requests), label: 'Anfragen' }]} />
              <Lead>
                {`Von ${formatCount(usage.activeUsers)} Menschen.${me?.usage ? ' Du warst eine davon.' : ''}`}
              </Lead>
              <SinceNote />
            </Stage>
          )
        );
      case 'quiz-strom':
        return quiz(
          id,
          platform.quizzes.energy,
          platform.year?.footprint
            ? 'Wie viel Strom hat der Grünerator 2026 ungefähr gebraucht?'
            : `Wie viel Strom haben alle Anfragen ${SINCE} gebraucht?`,
          energyOption
        );
      case 'intro-fussabdruck':
        return (
          <Teaser
            title="Jede Anfrage braucht ein bisschen Strom"
            lead="Was ist da zusammengekommen?"
          />
        );
      case 'info-fussabdruck': {
        const yearFootprint = platform.year?.footprint;
        if (yearFootprint) {
          return (
            <Stage
              art={
                <>
                  <Receipt
                    title="Grünerator, Januar bis November"
                    rows={
                      platform.year
                        ? [{ label: 'Anfragen', value: formatCount(platform.year.requests) }]
                        : []
                    }
                    totals={[
                      { value: `ca. ${formatEnergy(yearFootprint.energyWh)}`, label: 'Strom' },
                      { value: `ca. ${formatGrams(yearFootprint.emissionsG)}`, label: 'CO₂' },
                    ]}
                  >
                    <p>{`So viel CO₂ wie rund ${carTrip(yearFootprint.emissionsG, true)} Autofahrt.`}</p>
                  </Receipt>
                  <Callout>eher zu hoch</Callout>
                </>
              }
            >
              <Display>Und das hat es gekostet</Display>
              <Note>
                Hochgerechnet aus den Messungen seit 11. August. Im Frühjahr hat der Chat pro
                Anfrage weniger gerechnet.
              </Note>
            </Stage>
          );
        }
        return (
          usage && (
            <Stage
              art={
                <Receipt
                  title={`Grünerator, ${SINCE}`}
                  rows={[{ label: 'Anfragen', value: formatCount(usage.requests) }]}
                  totals={[
                    { value: formatEnergy(usage.energyWh), label: 'Strom' },
                    { value: formatGrams(usage.emissionsG), label: 'CO₂' },
                  ]}
                >
                  <p>{`So viel CO₂ wie ${carTrip(usage.emissionsG)} Autofahrt.`}</p>
                </Receipt>
              }
            >
              <Display>Und das hat es gekostet</Display>
              <Note>{`${formatPercent(usage.measuredShare)} des Stroms melden die Anbieter selbst, den Rest rechnen wir hoch. Beides sind Schätzungen.`}</Note>
              <SinceNote />
            </Stage>
          )
        );
      }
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
            <Stage
              art={
                <Tiles
                  label="Deine Werke"
                  items={countItems(
                    Object.entries(me.works)
                      .filter(([key, count]) => count > 0 && !NOT_A_WORK.has(key))
                      .map(([key, count]) => ({
                        label: USER_WORK_LABELS[key as keyof typeof USER_WORK_LABELS],
                        value: count,
                      })),
                    5
                  )}
                />
              }
            >
              <Display>Das hast du geschaffen</Display>
              {conversation(me.works) && <Lead>{conversation(me.works)}</Lead>}
              <WorksNote />
            </Stage>
          )
        );
      case 'quiz-du-erstellt':
        return quiz(
          id,
          me?.toolQuiz,
          'Was hast du dir 2026 im Chat am häufigsten erstellen lassen?',
          toolOption
        );
      case 'intro-du-typ':
        return <Teaser title="Was für ein Typ bist du?" lead="Wir haben nachgezählt." />;
      case 'reveal-du-typ': {
        const y = me?.year;
        if (!y) return null;
        const who = persona(y);
        const lookups = lookupSentence(y.tools, true);
        return (
          <Stage
            art={
              <>
                <TypeCard
                  title={who.title}
                  items={who.basis === 'made' ? madeItems(who.made, 4) : []}
                />
                <Callout>Das bist du</Callout>
              </>
            }
          >
            <Eyebrow>Dein Typ</Eyebrow>
            <Display>
              Du bist <em>{who.title}</em>.
            </Display>
            <Lead>{lookups ? `${typeLead(who)} ${lookups}` : typeLead(who)}</Lead>
            {who.basis === 'made' ? <MadeNote /> : <YearNote />}
          </Stage>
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
          <Stage
            art={
              <Tiles
                label="Deine Bestwerte"
                items={[
                  { label: 'aktive Tage', value: y.activeDays, display: formatCount(y.activeDays) },
                  ...(y.strongestMonth
                    ? [
                        {
                          label: 'dein stärkster Monat',
                          value: 0,
                          display: monthLabel(y.strongestMonth.month),
                        },
                      ]
                    : []),
                  ...(streak && streak.days >= 2
                    ? [{ label: 'am Stück', value: streak.days, display: `${streak.days} Tage` }]
                    : []),
                ]}
              />
            }
          >
            {y.memberSince && <Eyebrow>{`Dabei seit ${dateLabel(y.memberSince)}`}</Eyebrow>}
            <Display>So oft warst du da</Display>
            {dayRhythm(y.activeDays, windowDays) && (
              <Lead>{dayRhythm(y.activeDays, windowDays)}</Lead>
            )}
            {streak && streak.days >= 2 && (
              <Lead>{`Deine längste Serie lief vom ${dayLabel(streak.start)} bis zum ${dayLabel(streak.end)}.`}</Lead>
            )}
          </Stage>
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
          <Stage
            art={
              <>
                <Clock
                  hours={y.hours}
                  marked={new Set(r.habit?.hours.length ? r.habit.hours : [r.peakHour])}
                  label={`Anfragen nach Uhrzeit, am meisten gegen ${r.peakHour} Uhr`}
                />
                <Callout>
                  {r.habit
                    ? `${formatPercent(r.habit.share)} ${r.habit.label}`
                    : `am liebsten gegen ${r.peakHour} Uhr`}
                </Callout>
              </>
            }
          >
            <Display>{r.title}</Display>
            <Figures items={[{ value: r.peakDay, label: 'dein Lieblingstag' }]} />
          </Stage>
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
          <Stage
            art={
              <>
                <DotGrid share={tier} />
                <Callout>Das bist du</Callout>
              </>
            }
          >
            <Eyebrow>Grünerator 2026</Eyebrow>
            <Display>
              {tier >= 50 ? (
                'Du gehörst zur aktiveren Hälfte'
              ) : (
                <>
                  Du gehörst zu den aktivsten <em>{`${tier} %`}</em>
                </>
              )}
            </Display>
            <Lead>{`Mit ${formatCount(me.year.requests)} Anfragen im Jahr 2026.`}</Lead>
            <YearNote />
          </Stage>
        );
      }
      case 'reveal-du-fussabdruck':
        return (
          me?.usage && (
            <Stage
              art={
                <Receipt
                  title={`Deine Quittung, ${SINCE}`}
                  totals={[
                    { value: formatEnergy(me.usage.energyWh), label: 'Strom' },
                    { value: formatGrams(me.usage.emissionsG), label: 'CO₂' },
                  ]}
                >
                  <p>{`So viel CO₂ wie ${carTrip(me.usage.emissionsG)} Autofahrt.`}</p>
                </Receipt>
              }
            >
              <Display>Und so viel Strom hat das gebraucht</Display>
              <SinceNote />
            </Stage>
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
      case 'bundestag':
        return <Bundestag />;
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
