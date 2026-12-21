import { type QuizModel } from '../quiz/engine';
import { Quiz } from '../quiz/Quiz';

export function QuizSlide({
  slideId,
  quiz,
  onAnswer,
}: {
  slideId: string;
  quiz: QuizModel;
  onAnswer: (correct: boolean) => void;
}) {
  return <Quiz quiz={quiz} slideId={slideId} onAnswer={onAnswer} />;
}
