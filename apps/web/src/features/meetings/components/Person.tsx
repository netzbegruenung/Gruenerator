/** Somebody the evaluation assigned a task to; the question mark is not only a color. */
export function Person({ name, unsure }: { name: string; unsure: boolean }) {
  if (!unsure) return <>{name}</>;
  return (
    <span className="text-[#8a5200] dark:text-amber-300">
      {name}
      <span aria-hidden>?</span>
      <span className="sr-only">, nicht sicher erkannt</span>
    </span>
  );
}
