import { Announcer } from '@gruenerator/ui';
import { MotionConfig } from 'motion/react';
import { describe, expect, it } from 'vitest';

import { axe, render, screen, userEvent, waitFor, within } from '../../../test-utils';
import { QuizSlide } from '../slides/QuizSlide';

import { ScrollContainer } from './ScrollContainer';
import { SlideSection } from './SlideSection';
import { useQuizGate } from './useQuizGate';

const QUIZ = { question: 'Welche Zahl ist richtig?', options: ['Eins', 'Zwei', 'Drei'], answer: 1 };

function Story() {
  const gate = useQuizGate();
  return (
    <MotionConfig reducedMotion="always">
      <div data-wrapped>
        <Announcer />
        <ScrollContainer>
          <SlideSection key="intro" id="intro">
            <h1>Start</h1>
          </SlideSection>
          <SlideSection key="quiz-eins" id="quiz-eins" forwardBlocked={gate.isOpen('quiz-eins')}>
            <QuizSlide
              slideId="quiz-eins"
              quiz={QUIZ}
              onAnswer={(c) => gate.record('quiz-eins', c)}
            />
          </SlideSection>
          <SlideSection key="reveal-ende" id="reveal-ende">
            <h2>Ende</h2>
          </SlideSection>
        </ScrollContainer>
      </div>
    </MotionConfig>
  );
}

// The central announcer clears, then sets its text after 50 ms.
const spoken = (text: string) =>
  waitFor(() =>
    expect(document.querySelector('[data-announcer="polite"]')).toHaveTextContent(text)
  );
const onSlide = (n: number) => spoken(`Folie ${n} von 3`);

describe('ScrollContainer', () => {
  it('starts on the first slide and hides the others from assistive tech', () => {
    render(<Story />);
    expect(screen.getByRole('heading', { name: 'Start' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Ende' })).not.toBeInTheDocument();
  });

  it('moves with the arrow keys', async () => {
    const user = userEvent.setup();
    render(<Story />);
    await user.keyboard('{ArrowDown}');
    await onSlide(2);
    await user.keyboard('{ArrowUp}');
    await onSlide(1);
  });

  it('cannot scroll past an unanswered quiz until it is answered', async () => {
    const user = userEvent.setup();
    render(<Story />);
    await user.keyboard('{ArrowDown}{ArrowDown}{ArrowDown}');
    await onSlide(2);
    expect(
      screen.queryByRole('button', { name: 'Weiter zur nächsten Folie' })
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Zwei/ }));
    await spoken('Deine Antwort ist richtig.');
    await user.keyboard('{ArrowDown}');
    await onSlide(3);
  });

  it('shows Weiter only after the cover and goes back with Zurück', async () => {
    const user = userEvent.setup();
    render(<Story />);
    expect(screen.queryByRole('button', { name: 'Zurück' })).not.toBeInTheDocument();
    await user.keyboard('{ArrowDown}');
    await user.click(screen.getByRole('button', { name: 'Zurück' }));
    await onSlide(1);
  });

  it('marks a wrong answer in words, not colour alone', async () => {
    const user = userEvent.setup();
    render(<Story />);
    await user.keyboard('{ArrowDown}');
    await user.click(screen.getByRole('button', { name: /Eins/ }));
    expect(screen.getByRole('button', { name: /Eins.*falsch/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Zwei.*richtig/ })).toBeInTheDocument();
    await spoken('Richtig ist: Zwei');
  });

  it('has no axe violations on the shell and on the quiz', async () => {
    const user = userEvent.setup();
    const { container } = render(<Story />);
    expect(await axe(container)).toHaveNoViolations();
    await user.keyboard('{ArrowDown}');
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole('button', { name: /Zwei/ }));
    expect(await axe(container)).toHaveNoViolations();
    expect(within(container).getByRole('group', { name: QUIZ.question })).toBeInTheDocument();
  });
});
