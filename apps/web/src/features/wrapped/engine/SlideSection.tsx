/**
 * Ported from Bundestag Wrapped (github.com/Movm/Bundestag_Wrapped, AGPL-3.0)
 *
 * One slide. Off-screen slides are `inert` and hidden from assistive tech;
 * the entrance plays whenever the slide becomes the active one.
 */
import { motion } from 'motion/react';
import { use, type ReactNode } from 'react';

import { Gear } from '../slides/shapes';

import { STAGGER } from './motion';
import { SlideActiveContext, StoryContext } from './StoryContext';
import { slideRole, surfaceForSlide } from './surfaces';

export interface SlideSectionProps {
  id: string;
  /** Spoken name of the slide, e.g. "Folie: Quiz". */
  label?: string;
  /** True while a quiz on this slide is unanswered. Read by ScrollContainer. */
  forwardBlocked?: boolean;
  children: ReactNode;
}

export function SlideSection({ id, label, children }: SlideSectionProps) {
  const { activeId } = use(StoryContext);
  const active = activeId === id;
  const role = slideRole(id);
  return (
    <section
      id={`wr-${id}`}
      data-slide-id={id}
      data-surface={surfaceForSlide(id)}
      data-role={role}
      data-active={active}
      tabIndex={-1}
      inert={!active}
      aria-hidden={!active}
      aria-label={
        label ?? `Folie: ${id.replace(/^(intro|info|quiz|reveal)-/, '').replaceAll('-', ' ')}`
      }
      className="wr-section"
    >
      {role === 'finale' && (
        // Clipped to the visible slide, so the decoration never makes it scroll.
        <div className="wr-backdrop" aria-hidden="true">
          <Gear className="wr-outro-gear" />
        </div>
      )}
      <motion.div
        className="wr-section__inner"
        variants={STAGGER}
        initial="hidden"
        animate={active ? 'visible' : 'hidden'}
      >
        <SlideActiveContext value={active}>{children}</SlideActiveContext>
      </motion.div>
    </section>
  );
}
