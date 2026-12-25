import {
  type ElementType,
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

export interface EditableTitleHandle {
  startEdit: () => void;
}

interface EditableTitleProps {
  title: string;
  editable?: boolean;
  onTitleChange?: (newTitle: string) => void;
  className?: string;
  inputClassName?: string;
  editableClassName?: string;
  ariaLabel?: string;
  placeholder?: string;
  as?: 'h1' | 'h2' | 'h3' | 'span' | 'div';
  activateOn?: 'click' | 'doubleClick';
  /**
   * doubleClick mode only: what a single click on the title does, e.g. open a
   * card. Runs after the double-click window, so a double click renames
   * instead of doing both.
   */
  onSingleClick?: () => void;
}

/** How long a single click waits for a second one before it counts as single. */
const SINGLE_CLICK_DELAY_MS = 250;

export const EditableTitle = forwardRef<EditableTitleHandle, EditableTitleProps>(
  function EditableTitle(
    {
      title,
      editable = false,
      onTitleChange,
      className,
      inputClassName,
      editableClassName,
      ariaLabel = 'Titel bearbeiten',
      placeholder = 'Unbenannt',
      as = 'h1',
      activateOn = 'click',
      onSingleClick,
    },
    ref
  ) {
    const [isEditing, setIsEditing] = useState(false);
    const [editValue, setEditValue] = useState(title);
    const committedRef = useRef(false);
    const singleClickTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

    const clearSingleClick = useCallback(() => {
      if (singleClickTimer.current !== null) clearTimeout(singleClickTimer.current);
      singleClickTimer.current = null;
    }, []);

    useEffect(() => clearSingleClick, [clearSingleClick]);

    useEffect(() => {
      setEditValue(title);
    }, [title]);

    const commitEdit = useCallback(() => {
      if (committedRef.current) return;
      committedRef.current = true;
      setIsEditing(false);
      const trimmed = editValue.trim();
      const newTitle = trimmed || placeholder;
      const currentTitle = title || placeholder;
      if (newTitle !== currentTitle) {
        onTitleChange?.(newTitle);
      }
    }, [editValue, title, onTitleChange, placeholder]);

    const cancelEdit = useCallback(() => {
      setEditValue(title);
      setIsEditing(false);
    }, [title]);

    const handleKeyDown = useCallback(
      (e: React.KeyboardEvent) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          commitEdit();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          cancelEdit();
        }
      },
      [commitEdit, cancelEdit]
    );

    const canEditTitle = editable && !!onTitleChange;

    const startEdit = useCallback(() => {
      committedRef.current = false;
      setIsEditing(true);
    }, []);

    useImperativeHandle(ref, () => ({ startEdit }), [startEdit]);

    if (isEditing) {
      return (
        <input
          // autoFocus + select-on-focus replaces a post-paint useEffect, which
          // can be dropped under concurrent rendering — EditableTitle is rendered
          // inside dnd-kit kanban cards where that bit it (see AddCardButton fix).
          // eslint-disable-next-line jsx-a11y/no-autofocus -- the input only exists after the user started editing the title (startEdit)
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          className={inputClassName}
          value={editValue}
          onChange={(e) => setEditValue(e.target.value)}
          onBlur={commitEdit}
          onKeyDown={handleKeyDown}
          // Stop the input's own pointer events from reaching a parent drag handler
          // (e.g. a dnd-kit kanban card) so text can be selected while editing.
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={ariaLabel}
        />
      );
    }

    const Tag: ElementType = as;
    const idleClassName =
      canEditTitle && editableClassName
        ? `${className ?? ''} ${editableClassName}`.trim()
        : className;

    // In doubleClick mode the title owns its clicks: they never reach a parent
    // handler (e.g. a card's open-detail onClick), a double click enters edit
    // mode, and a single click runs onSingleClick once the double-click window
    // has passed. Without onSingleClick a single click on the title did nothing,
    // and on a Kanban card the title is most of what there is to click.
    const activationHandlers = !canEditTitle
      ? {}
      : activateOn === 'doubleClick'
        ? {
            onClick: (e: React.MouseEvent) => {
              e.stopPropagation();
              clearSingleClick();
              if (onSingleClick && e.detail <= 1) {
                singleClickTimer.current = setTimeout(() => {
                  singleClickTimer.current = null;
                  onSingleClick();
                }, SINGLE_CLICK_DELAY_MS);
              }
            },
            onDoubleClick: (e: React.MouseEvent) => {
              e.stopPropagation();
              clearSingleClick();
              startEdit();
            },
          }
        : { onClick: startEdit };

    return (
      <Tag
        className={idleClassName}
        {...activationHandlers}
        title={
          canEditTitle
            ? activateOn === 'doubleClick'
              ? 'Doppelklicken zum Umbenennen'
              : 'Klicken zum Umbenennen'
            : undefined
        }
      >
        {title || placeholder}
      </Tag>
    );
  }
);
