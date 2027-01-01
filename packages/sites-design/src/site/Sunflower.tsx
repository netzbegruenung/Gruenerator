/** @jsxRuntime automatic @jsxImportSource react */

import { SUNFLOWER_PATH } from '../model/favicon.js';

/** The party sunflower. */
export function Sunflower({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 375 375" aria-hidden="true" focusable="false" className={className}>
      <path fill="currentColor" d={SUNFLOWER_PATH} />
    </svg>
  );
}
