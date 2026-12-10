/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * Which quizzes of the story have been answered. A slide whose quiz is still
 * open is `forwardBlocked`, so navigation cannot scroll past it.
 */
import { useCallback, useState } from 'react';

export function useQuizGate() {
  const [answers, setAnswers] = useState<Readonly<Record<string, boolean>>>({});
  const record = useCallback(
    (slideId: string, correct: boolean) => setAnswers((prev) => ({ ...prev, [slideId]: correct })),
    []
  );
  return {
    answers,
    record,
    isOpen: (slideId: string) => slideId.startsWith('quiz') && !(slideId in answers),
  };
}
