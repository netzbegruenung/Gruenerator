/**
 * Repairs for accessibility defects in Univer's own DOM (Univer 1.6.2). The
 * axe lane (`apps/web/tests/e2e/a11y.spec.ts`, „Office-Editoren") found them,
 * every one inside Univer's markup rather than in our wrapper (#6270):
 *
 * - Radix triggers rendered `asChild` onto a `<div>` or an `<a>` without
 *   `href`: `aria-haspopup`/`aria-expanded` on an element without a role
 *   (`aria-allowed-attr`). If the wrapper holds a real control, the popup
 *   state belongs on that control; otherwise the wrapper itself is the button.
 * - `role="track"` on the zoom slider's rail — not an ARIA role.
 * - Icon-only controls without a name: the add-sheet and sheet-list buttons,
 *   the arrow next to the name box, and the name box input itself.
 *
 * Univer re-renders its React tree at will, so the repair runs on every DOM
 * change below the mount node. Every step is idempotent and only touches
 * attributes Univer left empty, so it never fights Univer's own updates.
 */

const INTERACTIVE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

/** Names for icon-only controls, keyed by a selector on Univer's stable hooks. */
const NAMES: ReadonlyArray<readonly [selector: string, name: string]> = [
  [
    '[data-slot="dropdown-menu-trigger"] [data-u-comp="sheet-bar-append-button"]',
    'Alle Tabellenblätter',
  ],
  ['[data-u-comp="sheet-bar-append-button"]', 'Tabellenblatt hinzufügen'],
  ['[data-u-comp="defined-name"] input', 'Zellbezug'],
  ['[data-u-comp="defined-name"] [data-slot="popover-trigger"]', 'Benannte Bereiche'],
];

function hasName(el: Element): boolean {
  return (
    !!el.getAttribute('aria-label')?.trim() ||
    el.hasAttribute('aria-labelledby') ||
    !!el.textContent?.trim()
  );
}

/** Moves the popup state of a role-less trigger wrapper onto the right element. */
function repairTrigger(el: HTMLElement): void {
  if (el instanceof HTMLButtonElement || el.hasAttribute('role')) return;
  const control = el.querySelector<HTMLElement>(INTERACTIVE);
  if (control) {
    for (const attr of ['aria-haspopup', 'aria-expanded'] as const) {
      const value = el.getAttribute(attr);
      if (value === null) continue;
      control.setAttribute(attr, value);
      el.removeAttribute(attr);
    }
    // A text input carrying popup state is a combobox (font family, size).
    if (control instanceof HTMLInputElement && !control.hasAttribute('role')) {
      control.setAttribute('role', 'combobox');
    }
    return;
  }
  el.setAttribute('role', 'button');
  if (!el.hasAttribute('tabindex')) el.tabIndex = 0;
}

export function repairUniverA11y(root: ParentNode): void {
  for (const el of root.querySelectorAll<HTMLElement>('[aria-haspopup], [aria-expanded]')) {
    repairTrigger(el);
  }
  for (const el of root.querySelectorAll('[role="track"]')) el.removeAttribute('role');
  for (const [selector, name] of NAMES) {
    for (const el of root.querySelectorAll(selector)) {
      if (!hasName(el)) el.setAttribute('aria-label', name);
    }
  }
}

/**
 * Radix popover triggers open on `click`. A `<div>`/`<a>` that only became a
 * button through `role` gets no click from Enter or Space, so forward them.
 * Dropdown-menu triggers handle their own keys and are left alone.
 */
function forwardKeyToClick(event: KeyboardEvent): void {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const target = event.target;
  if (!(target instanceof HTMLElement) || target instanceof HTMLButtonElement) return;
  if (target.getAttribute('role') !== 'button') return;
  if (target.getAttribute('data-slot') !== 'popover-trigger') return;
  event.preventDefault();
  target.click();
}

/** Keeps `root` repaired while Univer renders into it. Returns the detach function. */
export function attachUniverA11y(root: HTMLElement): () => void {
  repairUniverA11y(root);
  const observer = new MutationObserver(() => repairUniverA11y(root));
  observer.observe(root, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-expanded', 'aria-haspopup', 'role'],
  });
  root.addEventListener('keydown', forwardKeyToClick);
  return () => {
    observer.disconnect();
    root.removeEventListener('keydown', forwardKeyToClick);
  };
}
