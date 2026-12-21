import { type PublicSiteChatbotTurn, SITE_CHATBOT_LIMITS } from '@gruenerator/contracts';
import { announce, Button, Input, Label, useAnnouncement } from '@gruenerator/ui';
import { useEffect, useId, useRef, useState } from 'react';

import { ChatbotTrialError, streamChatbotTrial, type TrialSource } from './chatbotTrialStream';

const HINT = 'text-sm text-grey-600 dark:text-grey-400';

/** The notebook answer marks sources as `[cite:N]`; shown as `[N]` like the numbered list. */
const readable = (text: string) => text.replace(/\[cite:(\d+)\]/g, '[$1]');

interface Turn {
  question: string;
  answer: string;
  sources: TrialSource[];
}

/**
 * „Ausprobieren“: Fragen an den gespeicherten Chatbot, wie Besucher*innen sie stellen, auch vor
 * dem Veröffentlichen und Einschalten. Zählt nicht als Besucherfrage; jede Quelle nennt ihr
 * Notebook. Mit ungespeicherten Änderungen gesperrt, denn gefragt wird der gespeicherte Stand.
 */
export function ChatbotTrial({ chatbotId, dirty }: { chatbotId: string; dirty: boolean }) {
  const id = useId();
  const [question, setQuestion] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [status, setStatus] = useState('');
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // Through the central announcer (#6266): the status line while it searches, the error at once.
  useAnnouncement(status);
  useAnnouncement(error, 'assertive');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);

  const ask = async () => {
    const text = question.trim();
    if (!text || busy) return;
    const history: PublicSiteChatbotTurn[] = turns
      .slice(-SITE_CHATBOT_LIMITS.historyPairsMax)
      .map((t) => ({
        question: t.question.slice(0, SITE_CHATBOT_LIMITS.historyQuestionMaxChars),
        answer: t.answer.slice(0, SITE_CHATBOT_LIMITS.historyAnswerMaxChars),
      }));
    abort.current = new AbortController();
    setBusy(true);
    setError('');
    setDraft('');
    setStatus('');
    try {
      await streamChatbotTrial(
        chatbotId,
        text,
        history,
        (event) => {
          if (event.type === 'status') setStatus(event.message);
          else if (event.type === 'delta') setDraft((prev) => prev + event.text);
          else {
            setTurns((prev) => [
              ...prev,
              { question: text, answer: event.answer, sources: event.sources },
            ]);
            announce(readable(event.answer));
          }
        },
        abort.current.signal
      );
      setQuestion('');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setError(
        err instanceof ChatbotTrialError ? err.message : 'Der Probelauf ist fehlgeschlagen.'
      );
    } finally {
      setBusy(false);
      setDraft('');
      setStatus('');
    }
  };

  return (
    <section aria-labelledby={`${id}-heading`} className="grid gap-sm">
      <div className="flex items-center justify-between gap-sm">
        <h3 id={`${id}-heading`} className="m-0 text-base font-semibold text-foreground">
          Ausprobieren
        </h3>
        {turns.length > 0 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => setTurns([])}>
            Neu beginnen
          </Button>
        )}
      </div>
      <p className={`${HINT} m-0`}>
        Frag den Chatbot wie eine Besucherin, auch bevor er eingeschaltet ist. Probefragen zählen
        nicht zu seinem Tageslimit; bei jeder Quelle steht, aus welchem Notebook sie kommt.
      </p>

      {turns.map((turn, i) => (
        <div
          // Turns are only ever appended; the position is stable.
          // eslint-disable-next-line react/no-array-index-key
          key={i}
          className="grid gap-xs rounded-lg border border-grey-200 p-sm dark:border-grey-700"
        >
          <p className="m-0 font-semibold text-foreground">{turn.question}</p>
          <p className="m-0 whitespace-pre-wrap text-foreground">{readable(turn.answer)}</p>
          {turn.sources.length === 0 ? (
            <p className={`${HINT} m-0`}>
              Keine Quelle gefunden. So ginge es auch Besucher*innen: ergänze ein Notebook oder lege
              eine feste Antwort an.
            </p>
          ) : (
            <ol className="m-0 grid list-decimal gap-xs pl-lg text-sm">
              {turn.sources.map((source) => (
                <li key={source.index} value={Number(source.index)}>
                  {source.source_url ? (
                    <a href={source.source_url} target="_blank" rel="noopener noreferrer">
                      {source.document_title || 'Quelle'}
                      <span className="sr-only"> (öffnet in neuem Tab)</span>
                    </a>
                  ) : (
                    <span>{source.document_title || 'Quelle'}</span>
                  )}
                  <span className={HINT}>
                    {source.notebook ? ` · ${source.notebook}` : ''}
                    {source.source_url ? '' : ' · Besucher*innen sehen nur das Zitat'}
                  </span>
                  {source.cited_text && <q className={`${HINT} block`}>{source.cited_text}</q>}
                </li>
              ))}
            </ol>
          )}
        </div>
      ))}

      <div className="grid gap-xs">
        {busy && (status || draft) && (
          <p className="m-0 whitespace-pre-wrap text-foreground">
            {draft ? readable(draft) : <span className={HINT}>{status}</span>}
          </p>
        )}
        {error && <p className="m-0 text-sm text-red-700 dark:text-red-400">{error}</p>}
      </div>

      {dirty ? (
        <p className={`${HINT} m-0`}>Speichere zuerst: ausprobiert wird der gespeicherte Stand.</p>
      ) : (
        <form
          className="flex flex-wrap items-end gap-xs"
          onSubmit={(e) => {
            e.preventDefault();
            void ask();
          }}
        >
          <div className="grid min-w-0 flex-1 gap-xs">
            <Label htmlFor={`${id}-question`}>Probefrage</Label>
            <Input
              id={`${id}-question`}
              value={question}
              maxLength={SITE_CHATBOT_LIMITS.questionMaxChars}
              onChange={(e) => setQuestion(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={busy || !question.trim()}>
            Fragen
          </Button>
        </form>
      )}
    </section>
  );
}
