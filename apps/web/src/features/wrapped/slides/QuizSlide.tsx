import { type QuizModel } from '../quiz/engine';
import { Quiz } from '../quiz/Quiz';

import { Eyebrow } from './parts';

export function QuizSlide({
  slideId,
  quiz,
  onAnswer,
}: {
  slideId: string;
  quiz: QuizModel;
  onAnswer: (correct: boolean) => void;
}) {
  return (
    <>
      <Eyebrow>Schätz mal</Eyebrow>
      <Quiz quiz={quiz} slideId={slideId} onAnswer={onAnswer} />
    </>
  );
}
