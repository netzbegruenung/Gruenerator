/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * The question beside four answer cards (under it on a phone). Once answered, the options stay and show the result, the
 * result is announced in a polite status region, and the story moves on by
 * itself after a pause (a hit reads faster than a miss).
 */
import { useAnnouncement } from '@gruenerator/ui';
import { motion } from 'motion/react';
import { use, useEffect, useId } from 'react';

import { ENTER } from '../engine/motion';
import { StoryContext } from '../engine/StoryContext';
import { Eyebrow, Stage } from '../slides/parts';

import { type QuizModel, useQuizEngine } from './engine';
import { QuizChoice } from './QuizChoice';

const ADVANCE_MS = { right: 1500, wrong: 2600 };

export function Quiz({
  quiz,
  slideId,
  onAnswer,
}: {
  quiz: QuizModel;
  slideId: string;
  onAnswer: (correct: boolean) => void;
}) {
  const { next } = use(StoryContext);
  const engine = useQuizEngine(quiz, onAnswer);
  const questionId = useId();
  const answered = engine.answered;
  const right = engine.isCorrect;
  useAnnouncement(answered ? `${engine.spoken} Weiter geht es mit der nächsten Folie.` : '');

  useEffect(() => {
    if (!answered) return;
    const timer = setTimeout(() => next(slideId), right ? ADVANCE_MS.right : ADVANCE_MS.wrong);
    return () => clearTimeout(timer);
  }, [answered, right, next, slideId]);

  return (
    <Stage
      art={
        <div role="group" aria-labelledby={questionId} className="wr-quiz__tiles">
          {engine.options.map((option) => (
            <QuizChoice key={option.letter} option={option} answered={answered} />
          ))}
        </div>
      }
    >
      <Eyebrow>Schätz mal</Eyebrow>
      <motion.h2 id={questionId} variants={ENTER.rise} className="wr-display wr-quiz__question">
        {quiz.question}
      </motion.h2>
      <p className="wr-quiz__verdict" aria-hidden="true">
        {answered ? engine.verdict : 'Tipp auf eine Karte.'}
      </p>
    </Stage>
  );
}
