/**
 * TemplatePickerFlyout - Flyout for selecting a template when adding a new page
 */

import { cn } from '@ggraphic/editor/internal/utils/cn';
import { getCanvasFormatOrDefault, isSlideFormat } from '@ggraphic/editor/templates';
import type React from 'react';
import { useCallback, useState, useRef, useEffect, memo } from 'react';
import { createPortal } from 'react-dom';
import {
  HiOutlineDuplicate,
  HiX,
  HiTemplate,
  HiBookOpen,
  HiStop,
  HiSparkles,
} from 'react-icons/hi';

import { type BrandLocale } from '../brand/theme';
import { SlideLayoutPicker } from '../slides/SlideLayoutPicker';
import { type SlideLayoutId } from '../slides/slideLayouts';
import {
  getTemplatesForLocale,
  TEMPLATE_REGISTRY,
  templateFitsFormat,
  type TemplateCategory,
  type TemplateInfo,
} from '../utils/templateRegistry';

import type { CanvasConfigId } from '../templates/registry';

interface TemplatePickerFlyoutProps {
  onSelectTemplate: (configId: CanvasConfigId) => void;
  onDuplicateCurrent?: () => void;
  onClose: () => void;
  currentTemplateId?: CanvasConfigId;
  isOpen: boolean;
  anchorRef?: React.RefObject<HTMLElement | null>;
  onAddSliderVariant?: (variant: 'cover' | 'content' | 'last') => void;
  /** Restrict shown templates to one category (e.g. 'sharepic'). Undefined shows all. */
  templateFilter?: TemplateCategory;
  /** The document's format: only templates that fit it are offered. */
  formatId?: string;
  /**
   * 'add' (default) adds a new page; 'replace' converts an existing page —
   * different title, no duplicate entry, no slider variants.
   */
  mode?: 'add' | 'replace';
  /** Präsentationen: eine Seite mit diesem Folienlayout anhängen. Nur bei Folienformaten gezeigt. */
  onAddSlideLayout?: (layoutId: SlideLayoutId) => void;
  /** The host's fitting Vorlagen, shown first. */
  suggestions?: React.ReactNode;
  /** „Mit KI hinzufügen", beside the duplicate; the picker stays open while it runs. */
  onAddWithAi?: () => void;
  /** What the AI page is doing while it is written; null when it is not. */
  aiStatus?: string | null;
  /** Something the host runs is not done: nothing else can be picked meanwhile. */
  busy?: boolean;
}

interface TemplateCardProps {
  template: TemplateInfo;
  onSelect: (configId: CanvasConfigId) => void;
  isCurrent: boolean;
  disabled: boolean;
}

const footerButton =
  'flex items-center justify-center gap-2 w-full py-2.5 px-3 bg-background-alt border border-border rounded-lg cursor-pointer text-[13px] font-medium text-foreground transition-[background-color,border-color] duration-150 hover:bg-hover-alt hover:border-editor-border-strong disabled:cursor-wait disabled:opacity-60 [&>svg]:size-[18px] [&>svg]:text-foreground-muted';

export const templateCardBase =
  'flex flex-col items-center p-1.5 bg-background-alt border-2 border-transparent rounded-md cursor-pointer transition-[border-color,transform,box-shadow] duration-150 hover:border-primary-600 hover:-translate-y-0.5 hover:shadow-[0_4px_12px_rgba(70,150,43,0.15)]';

const TemplateCard = memo(function TemplateCard({
  template,
  onSelect,
  isCurrent,
  disabled,
}: TemplateCardProps) {
  const handleClick = useCallback(() => {
    onSelect(template.id);
  }, [onSelect, template.id]);

  return (
    <button
      className={cn(
        templateCardBase,
        isCurrent && 'border-primary-600 bg-primary-50',
        'disabled:cursor-wait disabled:opacity-60'
      )}
      onClick={handleClick}
      disabled={disabled}
      type="button"
    >
      <div className="w-full aspect-square rounded overflow-hidden mb-1">
        <img
          src={template.previewImage}
          alt={template.label}
          loading="lazy"
          className="w-full h-full object-cover"
        />
      </div>
      <div className="flex flex-col items-center gap-0.5">
        <span className="text-[10px] font-medium text-foreground text-center leading-tight line-clamp-1">
          {template.label}
        </span>
        {isCurrent && (
          <span className="text-[9px] font-medium text-primary-600 bg-primary-50 px-1.5 py-px rounded">
            Aktuell
          </span>
        )}
      </div>
    </button>
  );
});

export function TemplatePickerFlyout({
  onSelectTemplate,
  onDuplicateCurrent,
  onClose,
  currentTemplateId,
  isOpen,
  anchorRef,
  onAddSliderVariant,
  templateFilter,
  formatId,
  mode = 'add',
  onAddSlideLayout,
  suggestions,
  onAddWithAi,
  aiStatus = null,
  busy = false,
}: TemplatePickerFlyoutProps) {
  const isReplace = mode === 'replace';
  const showSlideLayouts =
    !!onAddSlideLayout &&
    !isReplace &&
    !!formatId &&
    isSlideFormat(getCanvasFormatOrDefault(formatId));
  const flyoutRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ top: number; left: number; maxHeight?: number }>({
    top: 0,
    left: 0,
  });
  // Audience-gate by the template currently being edited: an AT document only
  // offers AT templates, a DE document only DE ones — so a locale's CI can't
  // leak into the other's project. Derived from currentTemplateId (the flyout
  // has no user-locale context of its own).
  const currentAudience = currentTemplateId
    ? (TEMPLATE_REGISTRY[currentTemplateId]?.audience ?? 'de-DE')
    : 'de-DE';
  const locale: BrandLocale = currentAudience === 'de-AT' ? 'de-AT' : 'de-DE';
  // New pages are freeform only: the retired template types stay editable on
  // the pages that already use them, but are no longer offered. Layouts come
  // from the Grünerator-Vorlagen and the Sharepic-Creator instead.
  // A GRÜNE-JUGEND page offers its own blank page instead of the party's.
  const blankIds: readonly string[] =
    currentTemplateId === 'freeform-gj' || currentTemplateId === 'freeform-gj-at'
      ? [currentTemplateId]
      : ['freeform', 'freeform-at'];
  const allTemplates = getTemplatesForLocale(locale).filter(
    (t) => blankIds.includes(t.id) && templateFitsFormat(t.id, formatId)
  );
  const templates = templateFilter
    ? allTemplates.filter((t) => t.category === templateFilter)
    : allTemplates;

  useEffect(() => {
    if (isOpen && anchorRef?.current && flyoutRef.current) {
      const anchorRect = anchorRef.current.getBoundingClientRect();
      const flyoutRect = flyoutRef.current.getBoundingClientRect();
      const padding = 16;
      const gap = 12;

      let left = anchorRect.left + anchorRect.width / 2 - flyoutRect.width / 2;
      if (left < padding) left = padding;
      if (left + flyoutRect.width > window.innerWidth - padding) {
        left = window.innerWidth - flyoutRect.width - padding;
      }

      const spaceAbove = anchorRect.top - gap - padding;
      const spaceBelow = window.innerHeight - anchorRect.bottom - gap - padding;

      // When the anchor sits in a bottom bar (chevron in the page navigator),
      // we'd rather let the flyout overlap the bar than pin it to top with a
      // wasted gap above the anchor. So if "above" fits naturally, use it;
      // else allow the flyout to extend from top-padding all the way down to
      // the anchor's bottom — overlapping whatever is below.
      let top: number;
      let maxHeight: number | undefined;

      if (spaceAbove >= flyoutRect.height) {
        top = anchorRect.top - flyoutRect.height - gap;
      } else if (spaceBelow >= flyoutRect.height) {
        top = anchorRect.bottom + gap;
      } else if (spaceAbove >= spaceBelow) {
        top = padding;
        // Extend down to anchor's bottom so the flyout uses every available
        // pixel above and around the anchor — the bottom bar is allowed to
        // be covered.
        maxHeight = anchorRect.bottom - padding;
      } else {
        top = anchorRect.bottom + gap;
        maxHeight = spaceBelow;
      }

      setPosition({ top, left, maxHeight });
    }
  }, [isOpen, anchorRef]);

  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (e: MouseEvent) => {
      if (
        flyoutRef.current &&
        !flyoutRef.current.contains(e.target as Node) &&
        anchorRef?.current &&
        !anchorRef.current.contains(e.target as Node)
      ) {
        onClose();
      }
    };

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen, onClose, anchorRef]);

  const handleTemplateSelect = useCallback(
    (configId: CanvasConfigId) => {
      onSelectTemplate(configId);
      onClose();
    },
    [onSelectTemplate, onClose]
  );

  const handleSlideLayout = useCallback(
    (layoutId: SlideLayoutId) => {
      onAddSlideLayout?.(layoutId);
      onClose();
    },
    [onAddSlideLayout, onClose]
  );

  const handleDuplicate = useCallback(() => {
    onDuplicateCurrent?.();
    onClose();
  }, [onDuplicateCurrent, onClose]);

  const handleAddCover = useCallback(() => {
    onAddSliderVariant?.('cover');
    onClose();
  }, [onAddSliderVariant, onClose]);

  const handleAddContent = useCallback(() => {
    onAddSliderVariant?.('content');
    onClose();
  }, [onAddSliderVariant, onClose]);

  const handleAddLast = useCallback(() => {
    onAddSliderVariant?.('last');
    onClose();
  }, [onAddSliderVariant, onClose]);

  if (!isOpen) return null;

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={flyoutRef}
      className="bg-background-pure border border-border rounded-xl shadow-lg p-3 z-[1000] min-w-[360px] max-w-[440px] max-h-[calc(100vh-32px)] overflow-y-auto scrollbar-thin animate-[flyout-enter_0.15s_ease-out] max-[480px]:!fixed max-[480px]:!bottom-0 max-[480px]:!left-0 max-[480px]:!top-auto max-[480px]:!right-0 max-[480px]:min-w-full max-[480px]:max-w-full max-[480px]:rounded-t-2xl max-[480px]:rounded-b-none max-[480px]:max-h-[70vh]"
      style={{
        position: 'fixed',
        top: position.top,
        left: position.left,
        ...(position.maxHeight != null && {
          maxHeight: position.maxHeight,
          overflowY: 'auto' as const,
        }),
      }}
    >
      <div className="flex justify-between items-center mb-3">
        <h3 className="m-0 text-base font-semibold text-foreground-heading">
          {isReplace ? 'Vorlage ändern' : 'Seite hinzufügen'}
        </h3>
        <button
          className="flex items-center justify-center size-7 p-0 bg-transparent border-none rounded-md cursor-pointer text-foreground-muted transition-[background-color,color] duration-150 hover:bg-hover-alt hover:text-foreground"
          onClick={onClose}
          type="button"
          aria-label="Schließen"
        >
          <HiX />
        </button>
      </div>

      {suggestions}

      {showSlideLayouts && <SlideLayoutPicker locale={locale} onSelect={handleSlideLayout} />}

      {templates.length === 0 && !(onAddSliderVariant && !isReplace) && (
        <p className="m-0 mb-3 text-[13px] text-foreground-muted">
          Für dieses Format gibt es keine weiteren Vorlagen.
        </p>
      )}

      <div className="grid grid-cols-4 gap-1.5 mb-3 max-[480px]:grid-cols-3 max-[480px]:gap-2">
        {templates.map((template) => (
          <TemplateCard
            key={template.id}
            template={template}
            onSelect={handleTemplateSelect}
            isCurrent={template.id === currentTemplateId}
            disabled={busy}
          />
        ))}

        {onAddSliderVariant && !isReplace && (
          <>
            <button className={templateCardBase} onClick={handleAddCover} type="button">
              <div className="w-full aspect-square rounded overflow-hidden mb-1.5 flex items-center justify-center bg-background-alt [&>svg]:size-7 [&>svg]:text-foreground-muted">
                <HiTemplate />
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <span className="text-[11px] font-medium text-foreground text-center leading-tight">
                  Slider Start
                </span>
              </div>
            </button>
            <button className={templateCardBase} onClick={handleAddContent} type="button">
              <div className="w-full aspect-square rounded overflow-hidden mb-1.5 flex items-center justify-center bg-background-alt [&>svg]:size-7 [&>svg]:text-foreground-muted">
                <HiBookOpen />
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <span className="text-[11px] font-medium text-foreground text-center leading-tight">
                  Slider Text
                </span>
              </div>
            </button>
            <button className={templateCardBase} onClick={handleAddLast} type="button">
              <div className="w-full aspect-square rounded overflow-hidden mb-1.5 flex items-center justify-center bg-background-alt [&>svg]:size-7 [&>svg]:text-foreground-muted">
                <HiStop />
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <span className="text-[11px] font-medium text-foreground text-center leading-tight">
                  Slider Ende
                </span>
              </div>
            </button>
          </>
        )}
      </div>

      {!isReplace && (onDuplicateCurrent || onAddWithAi) && (
        <>
          <div className="h-px bg-border my-3" />

          <div
            className={cn(
              'grid gap-2',
              onDuplicateCurrent && onAddWithAi && 'grid-cols-2 max-[480px]:grid-cols-1'
            )}
          >
            {onDuplicateCurrent && (
              <button
                className={footerButton}
                onClick={handleDuplicate}
                disabled={busy}
                type="button"
              >
                <HiOutlineDuplicate />
                <span>Aktuelle Seite duplizieren</span>
              </button>
            )}
            {onAddWithAi && (
              <button
                className={footerButton}
                onClick={onAddWithAi}
                disabled={busy}
                aria-busy={aiStatus !== null}
                type="button"
              >
                {aiStatus !== null ? (
                  <span
                    aria-hidden="true"
                    className="size-4 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent"
                  />
                ) : (
                  <HiSparkles />
                )}
                <span>{aiStatus ?? 'Mit KI hinzufügen'}</span>
              </button>
            )}
          </div>
        </>
      )}
    </div>,
    document.body
  );
}

export default TemplatePickerFlyout;
