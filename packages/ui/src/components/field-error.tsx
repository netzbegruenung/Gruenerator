import { cn } from '../lib/cn';

import { useEffect } from 'react';

import { announce } from './announcer';

import type * as React from 'react';

/**
 * The error text under a form field (WCAG 3.3.1). Give the field
 * `aria-invalid` and `aria-describedby={id}`: then the error is read whenever
 * the field gets focus, and it is announced once when it appears — through the
 * app's announcer, not a live region of its own.
 */
function FieldError({
  id,
  children,
  className,
}: {
  id: string;
  children: string | null | undefined | false;
  className?: string;
}): React.JSX.Element | null {
  const text = children || '';
  // Also on mount: callers usually render this only once there is an error.
  useEffect(() => {
    if (text) announce(text, 'assertive');
  }, [text]);
  if (!children) return null;
  return (
    <p id={id} data-slot="field-error" className={cn('mt-1 text-sm text-destructive', className)}>
      {children}
    </p>
  );
}

export { FieldError };
