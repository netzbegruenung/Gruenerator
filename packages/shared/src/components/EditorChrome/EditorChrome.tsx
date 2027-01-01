import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@gruenerator/ui';
import { forwardRef, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { FiChevronDown, FiMoreHorizontal } from 'react-icons/fi';

import './EditorChrome.css';

const join = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

/** Weiße, schwebende Gruppe mit runden Enden — der Grundbaustein des Editor-Chromes. */
export const FloatingPill = forwardRef<HTMLDivElement, ComponentProps<'div'>>(function FloatingPill(
  { className, ...props },
  ref
) {
  return <div ref={ref} className={join('ec-pill', className)} {...props} />;
});

/**
 * Kopfzeile aus Pillen über der Arbeitsfläche. Der Elterncontainer muss
 * `position: relative` tragen; `start` steht links, `end` rechts.
 */
export function FloatingEditorHeader({
  start,
  end,
  dataTour,
  inline,
  hidden,
}: {
  start?: ReactNode;
  end?: ReactNode;
  dataTour?: string;
  /** In the page flow instead of floating over the surface. */
  inline?: boolean;
  /** Out of the way while the person scrolls down (`useHideOnScroll`). */
  hidden?: boolean;
}) {
  return (
    <header
      className={join(
        'ec-header',
        inline && 'ec-header--inline',
        hidden !== undefined && 'ec-autohide'
      )}
      data-hidden={hidden}
      data-tour={dataTour}
    >
      {start}
      <div className="ec-header__spacer" />
      {end}
    </header>
  );
}

type PillButtonVariant = 'icon' | 'caret' | 'label' | 'primary';

interface PillButtonProps extends ComponentProps<'button'> {
  variant?: PillButtonVariant;
  /** Hervorgehoben, ohne Toggle-Semantik (z. B. „Panel ist offen“). */
  active?: boolean;
}

/** Knopf in einer Pille. Icon-Knöpfe brauchen `aria-label`; `title` wird daraus übernommen. */
export const PillButton = forwardRef<HTMLButtonElement, PillButtonProps>(function PillButton(
  { variant = 'icon', active, className, type = 'button', title, ...props },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      title={title ?? props['aria-label']}
      data-active={active ? 'true' : undefined}
      className={join('ec-btn', variant !== 'icon' && `ec-btn--${variant}`, className)}
      {...props}
    />
  );
});

export function PillDivider() {
  return <span aria-hidden="true" className="ec-divider" />;
}

/**
 * Dokumenttitel in einer Pille. Ein Klick öffnet ein Menü („Umbenennen“,
 * „Duplizieren“); erst „Umbenennen“ macht daraus ein Eingabefeld.
 */
export function PillTitle({
  title,
  editable,
  onTitleChange,
  onDuplicate,
  placeholder = 'Unbenannt',
  menuLabel = 'Dokumentmenü',
  inputLabel = 'Dokumenttitel',
  leadingItems,
  extraItems,
  onMenuCloseAutoFocus,
  iconOnly,
}: {
  title: string;
  editable?: boolean;
  onTitleChange?: (title: string) => void;
  onDuplicate?: () => void;
  placeholder?: string;
  /** Accessible name of the menu, after the title („Board-Menü“). */
  menuLabel?: string;
  /** Accessible name of the rename input. */
  inputLabel?: string;
  /** `PillMenuItem`s in the first group, after „Umbenennen“ and „Duplizieren“. */
  leadingItems?: ReactNode;
  /** Further `PillMenuItem`s, below a separator. */
  extraItems?: ReactNode;
  /**
   * When the menu closes and would hand focus back to the title. An item that opens a popover
   * opens it here and calls `preventDefault()`: opened earlier, the focus return closes it again.
   */
  onMenuCloseAutoFocus?: (event: Event) => void;
  /** „⋯“ statt des Titels, der dann als Überschrift im Menü steht (eingebettetes Editor-Chrome). */
  iconOnly?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  // The menu returns focus to its trigger on close; while starting a rename that
  // would land on a trigger that is about to unmount instead of the input.
  const renamingRef = useRef(false);
  const canRename = !!editable && !!onTitleChange;
  const shown = title || placeholder;

  if (editing) {
    const commit = () => {
      setEditing(false);
      const next = value.trim() || placeholder;
      if (next !== shown) onTitleChange?.(next);
    };
    return (
      <input
        // eslint-disable-next-line jsx-a11y/no-autofocus -- exists only after the person chose „Umbenennen“
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        className="ec-title-input"
        aria-label={inputLabel}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            commit();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            setValue(title);
            setEditing(false);
          }
        }}
      />
    );
  }

  if (!canRename && !onDuplicate && !leadingItems && !extraItems) {
    return <h1 className="ec-title">{shown}</h1>;
  }

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {iconOnly ? (
          <PillButton aria-label={`${shown}, ${menuLabel}`} title={menuLabel}>
            <FiMoreHorizontal aria-hidden="true" />
          </PillButton>
        ) : (
          <button
            type="button"
            className="ec-title ec-title--menu"
            aria-label={`${shown}, ${menuLabel}`}
          >
            <span className="ec-title__text">{shown}</span>
            <FiChevronDown aria-hidden="true" className="ec-title__caret" />
          </button>
        )}
      </DropdownMenuTrigger>
      <PillMenuContent
        align={iconOnly ? 'end' : 'start'}
        onCloseAutoFocus={(e) => {
          if (renamingRef.current) {
            e.preventDefault();
            renamingRef.current = false;
            return;
          }
          onMenuCloseAutoFocus?.(e);
        }}
      >
        {iconOnly && <PillMenuLabel>{shown}</PillMenuLabel>}
        {canRename && (
          <PillMenuItem
            onSelect={() => {
              renamingRef.current = true;
              setValue(title);
              setEditing(true);
            }}
          >
            Umbenennen
          </PillMenuItem>
        )}
        {onDuplicate && <PillMenuItem onSelect={onDuplicate}>Duplizieren</PillMenuItem>}
        {leadingItems}
        {extraItems && (canRename || onDuplicate || leadingItems) && <PillMenuSeparator />}
        {extraItems}
      </PillMenuContent>
    </DropdownMenu>
  );
  return iconOnly ? menu : <h1 className="ec-title-heading">{menu}</h1>;
}

/** Menüfläche im Pillen-Stil; Wurzel und Auslöser kommen aus `@gruenerator/ui` (`DropdownMenu`). */
export function PillMenuContent({
  className,
  align = 'end',
  sideOffset = 14,
  ...props
}: ComponentProps<typeof DropdownMenuContent>) {
  return (
    <DropdownMenuContent
      align={align}
      sideOffset={sideOffset}
      className={join('ec-menu', className)}
      {...props}
    />
  );
}

export function PillMenuItem({ className, ...props }: ComponentProps<typeof DropdownMenuItem>) {
  return <DropdownMenuItem className={join('ec-menu-item', className)} {...props} />;
}

export function PillMenuSeparator() {
  return <DropdownMenuSeparator className="ec-menu-separator" />;
}

export function PillMenuLabel({ children }: { children: ReactNode }) {
  return <DropdownMenuLabel className="ec-menu-label">{children}</DropdownMenuLabel>;
}
