/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * Quiz state, independent of how it looks. Options are identified by index, so
 * two options with the same label cannot be confused.
 */
import { useState } from 'react';

import { playSound } from '../sound/sounds';

export interface QuizModel {
  question: string;
  options: string[];
  /** Index into `options`. */
  answer: number;
}

export type OptionStatus = 'idle' | 'correct' | 'wrong' | 'other';

export interface QuizOption {
  text: string;
  /** A, B, C … shown as a visual index, never as the accessible name. */
  letter: string;
  status: OptionStatus;
  /** "richtig" / "falsch" once answered. */
  statusWord: string | null;
  select: () => void;
}

export interface QuizEngine {
  quiz: QuizModel;
  options: QuizOption[];
  answered: boolean;
  isCorrect: boolean;
  /** Visible line under a miss; a hit needs none, its bar says "richtig". */
  verdict: string | null;
  /** Full sentence for the live region. */
  spoken: string;
}

const LETTERS = 'ABCD';

export function useQuizEngine(quiz: QuizModel, onAnswer: (correct: boolean) => void): QuizEngine {
  const [selected, setSelected] = useState<number | null>(null);
  const answered = selected !== null;
  const isCorrect = selected === quiz.answer;
  const correctText = quiz.options[quiz.answer] ?? '';

  const options = quiz.options.map((text, index): QuizOption => {
    const status: OptionStatus = !answered
      ? 'idle'
      : index === quiz.answer
        ? 'correct'
        : selected === index
          ? 'wrong'
          : 'other';
    return {
      text,
      letter: LETTERS[index] ?? String(index + 1),
      status,
      statusWord: status === 'correct' ? 'richtig' : status === 'wrong' ? 'falsch' : null,
      select: () => {
        if (answered) return;
        setSelected(index);
        playSound(index === quiz.answer ? 'correct' : 'wrong');
        onAnswer(index === quiz.answer);
      },
    };
  });

  return {
    quiz,
    options,
    answered,
    isCorrect,
    verdict: isCorrect ? null : `Diesmal nicht. Richtig ist: ${correctText}`,
    spoken: isCorrect
      ? 'Deine Antwort ist richtig.'
      : `Deine Antwort ist falsch. Richtig ist: ${correctText}.`,
  };
}
