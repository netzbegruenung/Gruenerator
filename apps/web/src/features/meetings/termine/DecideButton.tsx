import { cn } from '@gruenerator/ui';

export function DecideButton({
  when,
  isBest,
  className,
  onClick,
}: {
  when: string;
  isBest: boolean;
  className?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={`${when} festlegen`}
      onClick={onClick}
      className={cn(
        'min-h-11 cursor-pointer rounded-full border border-solid border-primary-600 px-4.5 font-[inherit] text-[15px] font-bold',
        isBest
          ? 'bg-primary-600 text-white hover:bg-primary-600/90'
          : 'bg-transparent text-primary-700 hover:bg-primary-50 dark:border-primary-300 dark:text-primary-200 dark:hover:bg-primary-900',
        className
      )}
    >
      Festlegen
    </button>
  );
}
