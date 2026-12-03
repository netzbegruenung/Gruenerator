/**
 * Declarative slide plans. A group is shown only when its `when` holds, so an
 * intro or reveal can never survive without the data (or quiz) it belongs to.
 */
export interface SlideGroup<D> {
  when: (data: D) => boolean;
  slides: readonly SlideEntry<D>[];
}
export type SlideEntry<D> = string | SlideGroup<D>;

export function buildSlidePlan<D>(template: readonly SlideEntry<D>[], data: D): string[] {
  const ids = template.flatMap((entry): string[] =>
    typeof entry === 'string' ? [entry] : entry.when(data) ? buildSlidePlan(entry.slides, data) : []
  );
  return ids.filter((id, i) => ids.indexOf(id) === i);
}
