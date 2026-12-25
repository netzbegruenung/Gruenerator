import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Without this, tailwind-merge takes `text-widget` for a colour and drops it next to
// `text-foreground`, and it would not see that `rounded-widget` replaces `rounded-lg`.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['widget', 'widget-title'],
      radius: ['widget', 'control'],
      font: ['body'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
