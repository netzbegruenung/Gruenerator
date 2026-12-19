import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from '@gruenerator/ui';
import { forwardRef, type ComponentProps, type ReactNode } from 'react';

import { EditableTitle } from '../EditableTitle';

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
}: {
  start?: ReactNode;
  end?: ReactNode;
  dataTour?: string;
}) {
  return (
    <header className="ec-header" data-tour={dataTour}>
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

/** Dokumenttitel in einer Pille, inline umbenennbar. */
export function PillTitle({
  title,
  editable,
  onTitleChange,
}: {
  title: string;
  editable?: boolean;
  onTitleChange?: (title: string) => void;
}) {
  return (
    // eslint-disable-next-line jsx-a11y/heading-has-content -- false positive from `as="h1"`: the heading text is the `title` prop, EditableTitle renders it
    <EditableTitle
      title={title}
      editable={editable}
      onTitleChange={onTitleChange}
      className="ec-title"
      editableClassName="ec-title--editable"
      inputClassName="ec-title-input"
      ariaLabel="Dokumenttitel bearbeiten"
      as="h1"
    />
  );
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
