'use client';

import {
  Badge,
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  ScrollArea,
  Skeleton,
} from '@gruenerator/ui';
import { Check } from 'lucide-react';
import { useState, useEffect, useCallback } from 'react';

import { useCombinedContentQuery } from '../../hooks/useFileMentionData';
import { splitByOrigin } from '../../lib/documentMentionables';

import type { UserDocumentItem, UserTextItem } from '../../lib/documentMentionables';

interface DocumentChatPickerProps {
  visible: boolean;
  onConfirm: (ids: string[]) => void;
  onDismiss: () => void;
}

export function DocumentChatPicker({ visible, onConfirm, onDismiss }: DocumentChatPickerProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const {
    data,
    isLoading: loadingContent,
    isError: contentFailed,
  } = useCombinedContentQuery(visible);
  const docsByOrigin = splitByOrigin(data?.documents ?? []);
  const textsByOrigin = splitByOrigin(data?.texts ?? []);
  const documents = docsByOrigin.own;
  const texts = textsByOrigin.own;
  // Shared via a Projekt: a group of its own, so the long own list cannot
  // push these out of the cut.
  const sharedItems = [...docsByOrigin.shared, ...textsByOrigin.shared];

  useEffect(() => {
    if (visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resets selection when the picker opens (visibility transition), not a render-derived value
      setSelectedIds(new Set());
    }
  }, [visible]);

  const toggleSelection = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleConfirm = useCallback(() => {
    if (selectedIds.size === 0) return;
    onConfirm([...selectedIds]);
  }, [selectedIds, onConfirm]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onDismiss();
      }
    },
    [onDismiss]
  );

  if (!visible) return null;

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape-only capture; Command/CommandList below manage their own keyboard navigation.
    <div
      className="absolute z-50 w-80 rounded-xl border border-border bg-background shadow-lg"
      style={{ bottom: '100%', left: 0, marginBottom: '0.5rem' }}
      onKeyDown={handleKeyDown}
    >
      <Command className="rounded-xl">
        <CommandInput placeholder="Dokumente suchen..." />
        <CommandList>
          <ScrollArea className="max-h-72">
            {loadingContent ? (
              <div className="space-y-2 p-3">
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
                <Skeleton className="h-8 w-full" />
              </div>
            ) : (
              <>
                {documents.length > 0 && (
                  <CommandGroup heading="Dokumente">
                    {documents.slice(0, 15).map((doc: UserDocumentItem) => (
                      <CommandItem
                        key={doc.id}
                        value={doc.title}
                        onSelect={() => toggleSelection(doc.id)}
                        className="flex items-center gap-2"
                      >
                        <div className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border border-border">
                          {selectedIds.has(doc.id) && <Check className="h-3 w-3 text-primary" />}
                        </div>
                        <span className="text-base flex-shrink-0">📄</span>
                        <span className="truncate text-sm">{doc.title}</span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                {sharedItems.length > 0 && (
                  <CommandGroup heading="Aus deinen Projekten">
                    {sharedItems.slice(0, 15).map((item) => (
                      <CommandItem
                        key={item.id}
                        value={item.title}
                        onSelect={() => toggleSelection(item.id)}
                        className="flex items-center gap-2"
                      >
                        <div className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border border-border">
                          {selectedIds.has(item.id) && <Check className="h-3 w-3 text-primary" />}
                        </div>
                        <span className="text-base flex-shrink-0">
                          {'documentType' in item ? '📝' : '📄'}
                        </span>
                        <div className="flex min-w-0 flex-col">
                          <span className="truncate text-sm">{item.title}</span>
                          <span className="truncate text-xs text-muted-foreground">
                            {item.sharedViaGroups?.join(', ')}
                          </span>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                {texts.length > 0 && (
                  <CommandGroup heading="Gespeicherte Texte">
                    {texts.slice(0, 15).map((text: UserTextItem) => (
                      <CommandItem
                        key={text.id}
                        value={text.title}
                        onSelect={() => toggleSelection(text.id)}
                        className="flex items-center gap-2"
                      >
                        <div className="flex h-4 w-4 flex-shrink-0 items-center justify-center rounded border border-border">
                          {selectedIds.has(text.id) && <Check className="h-3 w-3 text-primary" />}
                        </div>
                        <span className="text-base flex-shrink-0">📝</span>
                        <div className="min-w-0 flex-1 flex items-center gap-2">
                          <span className="truncate text-sm">{text.title}</span>
                          <Badge variant="secondary" className="flex-shrink-0 text-xs">
                            {text.documentType}
                          </Badge>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}

                {documents.length === 0 && texts.length === 0 && sharedItems.length === 0 && (
                  <div
                    className={
                      contentFailed
                        ? 'p-4 text-center text-sm text-destructive'
                        : 'p-4 text-center text-sm text-foreground-muted'
                    }
                  >
                    {contentFailed
                      ? 'Dokumente konnten nicht geladen werden.'
                      : 'Keine Dokumente vorhanden'}
                  </div>
                )}
              </>
            )}
            <CommandEmpty>Keine Ergebnisse gefunden</CommandEmpty>
          </ScrollArea>
        </CommandList>
      </Command>

      {selectedIds.size > 0 && (
        <div className="border-t border-border p-2">
          <button
            onClick={handleConfirm}
            className="w-full rounded-lg bg-primary-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-600/90"
          >
            Chat starten ({selectedIds.size} Dokument{selectedIds.size !== 1 ? 'e' : ''})
          </button>
        </div>
      )}
    </div>
  );
}
