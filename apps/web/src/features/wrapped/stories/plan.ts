/**
 * Declarative slide plans. A group is shown only when its `when` holds, so an
 * intro or reveal can never survive without the data (or quiz) it belongs to.
 */
export interface SlideGroup<D> {
  when: (data: D) => boolean;
  slides: readonly SlideEntry<D>[];
}
export type SlideEntry<D> = string | SlideGroup<D>;

/**
 * Spotify's rhythm: a reveal never opens cold. Its quiz leads in when there is
 * one; without it, a transition slide (`intro-…`) does.
 */
export function leadIn<D>(
  quiz: string,
  hasQuiz: (data: D) => boolean,
  teaser: string
): SlideEntry<D>[] {
  return [
    { when: hasQuiz, slides: [quiz] },
    { when: (data) => !hasQuiz(data), slides: [teaser] },
  ];
}

/**
 * A reveal opens a chapter and needs a lead-in right before it. An `info-`
 * slide carries on the chapter before it (the comparison after the top
 * topics), so a second lead-in there would interrupt.
 */
export const needsLeadIn = (id: string): boolean => id.startsWith('reveal-');
export const isLeadIn = (id: string): boolean => /^(quiz|intro)-/.test(id);

export function buildSlidePlan<D>(template: readonly SlideEntry<D>[], data: D): string[] {
  const ids = template.flatMap((entry): string[] =>
    typeof entry === 'string' ? [entry] : entry.when(data) ? buildSlidePlan(entry.slides, data) : []
  );
  return ids.filter((id, i) => ids.indexOf(id) === i);
}
