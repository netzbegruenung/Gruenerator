'use client';

import { type NotebookIndexingState } from '@gruenerator/contracts';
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
import { Cloud, Upload } from 'lucide-react';
import { useState, useEffect, useCallback } from 'react';

import { useFileMentionData } from '../../hooks/useFileMentionData';
import { useConnectProvidersQuery, useDocMentionables } from '../../hooks/useMentionablesQuery';
import { documentToSlug, splitByOrigin } from '../../lib/documentMentionables';
import { productText } from '../../lib/instanceState';

import { MentionFloatingPanel } from './MentionFloatingPanel';

import type {
  CollabDocSelection,
  DocumentMention,
  NotebookCollectionItem,
  DocumentSearchResult,
} from '../../lib/documentMentionables';
import type { CloudSourceHint } from './CloudFileBrowser';

type Level = 'root' | 'documents';

/**
 * Marks a notebook whose sources cannot answer a question yet.
 *
 * Mentioning one is worse than mentioning nothing: the notebook is attached, the
 * search runs, and it finds nothing — which reads as "there is nothing about
 * this in there" rather than "this is not ready". `ready`/`empty` render
 * nothing; an empty notebook already shows its `0` count next to this.
 * Deliberately the same wording as the web notebook cards' badge.
 */
function MentionIndexingHint({ state }: { state: NotebookIndexingState | null }) {
  if (state !== 'indexing' && state !== 'partial' && state !== 'failed') return null;

  const label =
    state === 'indexing'
      ? 'Wird indexiert'
      : state === 'failed'
        ? 'Nicht durchsuchbar'
        : 'Teilweise indexiert';

  return (
    <span
      title={label}
      className={
        state === 'indexing' ? 'text-xs text-foreground-muted' : 'text-xs text-destructive'
      }
    >
      {label}
    </span>
  );
}

export type FileMentionSelection =
  { kind: 'document'; doc: DocumentMention } | { kind: 'collab'; doc: CollabDocSelection };

interface FileMentionPopoverProps {
  visible: boolean;
  onSelect: (selection: FileMentionSelection) => void;
  onDismiss: () => void;
  /** Opens the OS file picker. The "+" menu offers one "Datei hinzufügen" row
   * and lands here, so the local upload has to be reachable from inside. */
  onUploadFile?: () => void;
  /** Opens the cloud browser on one source. Wolke is always offered (the
   * browser explains how to connect it); a drive only once it is connected. */
  onOpenCloud?: (source: CloudSourceHint) => void;
}

const DRIVE_ROWS = [
  { provider: 'microsoft', label: 'OneDrive' },
  { provider: 'google', label: 'Google Drive' },
  { provider: 'microsoft-teams', label: 'Teams' },
  { provider: 'google-mail', label: 'Gmail' },
  { provider: 'microsoft-mail', label: 'Outlook' },
] as const;

export function FileMentionPopover({
  visible,
  onSelect,
  onDismiss,
  onUploadFile,
  onOpenCloud,
}: FileMentionPopoverProps) {
  const [level, setLevel] = useState<Level>('root');
  const [selectedCollection, setSelectedCollection] = useState<NotebookCollectionItem | null>(null);
  const [searchResults, setSearchResults] = useState<DocumentSearchResult[]>([]);
  const [searchQuery, setSearchQuery] = useState('');

  const {
    collections,
    documents,
    texts,
    loadingCollections,
    loadingContent,
    collectionsFailed,
    contentFailed,
    searchInCollection,
  } = useFileMentionData(visible);
  const ownDocs = splitByOrigin(documents);
  const ownTexts = splitByOrigin(texts);
  const sharedItems = [...ownDocs.shared, ...ownTexts.shared];

  const collabDocs = useDocMentionables();
  const { data: connectedDrives } = useConnectProvidersQuery(visible && !!onOpenCloud);

  useEffect(() => {
    if (visible) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- resets navigation state when the panel opens (visibility transition), not a render-derived value
      setLevel('root');
      setSelectedCollection(null);
      setSearchResults([]);
      setSearchQuery('');
    }
  }, [visible]);

  const handleCollectionSelect = useCallback((collection: NotebookCollectionItem) => {
    setSelectedCollection(collection);
    setLevel('documents');
    setSearchResults([]);
    setSearchQuery('');
  }, []);

  const handleDocumentSelect = useCallback(
    (docId: string, docTitle: string) => {
      if (!selectedCollection) return;
      const slug = documentToSlug(docTitle);
      onSelect({
        kind: 'document',
        doc: {
          documentId: docId,
          documentTitle: docTitle,
          collectionId: selectedCollection.id,
          collectionName: selectedCollection.name,
          slug,
          sourceType: 'notebook',
        },
      });
    },
    [selectedCollection, onSelect]
  );

  const handleSearchResultSelect = useCallback(
    (result: DocumentSearchResult) => {
      if (!selectedCollection) return;
      const slug = documentToSlug(result.title);
      onSelect({
        kind: 'document',
        doc: {
          documentId: result.documentId,
          documentTitle: result.title,
          collectionId: selectedCollection.id,
          collectionName: selectedCollection.name,
          slug,
          sourceType: 'notebook',
        },
      });
    },
    [selectedCollection, onSelect]
  );

  const handleUserDocumentSelect = useCallback(
    (docId: string, docTitle: string) => {
      const slug = documentToSlug(docTitle);
      onSelect({
        kind: 'document',
        doc: {
          documentId: docId,
          documentTitle: docTitle,
          collectionId: 'user-documents',
          collectionName: 'Dokumente',
          slug,
          sourceType: 'document',
        },
      });
    },
    [onSelect]
  );

  const handleUserTextSelect = useCallback(
    (textId: string, textTitle: string) => {
      const slug = documentToSlug(textTitle);
      onSelect({
        kind: 'document',
        doc: {
          documentId: textId,
          documentTitle: textTitle,
          collectionId: 'user-texts',
          collectionName: 'Texte',
          slug,
          sourceType: 'text',
        },
      });
    },
    [onSelect]
  );

  const handleCollabDocSelect = useCallback(
    (id: string, slug: string, title: string) => {
      onSelect({ kind: 'collab', doc: { id, slug, title } });
    },
    [onSelect]
  );

  const handleBack = useCallback(() => {
    setLevel('root');
    setSelectedCollection(null);
    setSearchResults([]);
    setSearchQuery('');
  }, []);

  const handleSearchChange = useCallback(
    async (value: string) => {
      setSearchQuery(value);
      if (!selectedCollection || !value.trim()) {
        setSearchResults([]);
        return;
      }
      const results = await searchInCollection(selectedCollection.id, value);
      setSearchResults(results);
    },
    [selectedCollection, searchInCollection]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (level === 'documents') {
          handleBack();
        } else {
          onDismiss();
        }
      }
    },
    [level, handleBack, onDismiss]
  );

  const isRootLevel = level === 'root';

  return (
    <MentionFloatingPanel open={visible} onDismiss={onDismiss} width="w-72">
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape-only capture; Command/CommandList below manage their own keyboard navigation. */}
      <div onKeyDown={handleKeyDown} className="flex min-h-0 flex-1 flex-col">
        <Command className="flex min-h-0 flex-1 flex-col rounded-xl" shouldFilter={isRootLevel}>
          <CommandInput
            placeholder={isRootLevel ? 'Suchen...' : 'In Dokumenten suchen...'}
            value={level === 'documents' ? searchQuery : undefined}
            onValueChange={level === 'documents' ? handleSearchChange : undefined}
          />
          <CommandList className="min-h-0 flex-1">
            <ScrollArea className="h-full">
              {isRootLevel ? (
                <>
                  {/* Section 0: local upload — the "+" menu's single file row
                      lands here, so the OS picker has to be one click away. */}
                  {onUploadFile ? (
                    <CommandGroup>
                      <CommandItem
                        value="Hochladen Foto Datei Gerät"
                        onSelect={() => {
                          onDismiss();
                          onUploadFile();
                        }}
                        className="flex items-center gap-2"
                      >
                        <Upload className="h-4 w-4 flex-shrink-0" />
                        <span className="truncate text-sm">Fotos &amp; Dateien hochladen</span>
                      </CommandItem>
                    </CommandGroup>
                  ) : null}

                  {/* Section 0b: cloud storage — read at send time, never stored. */}
                  {onOpenCloud ? (
                    <CommandGroup heading="Cloud">
                      <CommandItem
                        value="Wolke Nextcloud Cloud"
                        onSelect={() => onOpenCloud('wolke')}
                        className="flex items-center gap-2"
                      >
                        <Cloud className="h-4 w-4 flex-shrink-0" />
                        <span className="truncate text-sm">{productText('Wolke')}</span>
                      </CommandItem>
                      {DRIVE_ROWS.filter((d) =>
                        connectedDrives?.some((c) => c.provider === d.provider)
                      ).map((d) => (
                        <CommandItem
                          key={d.provider}
                          value={`${d.label} Cloud`}
                          onSelect={() => onOpenCloud(d.provider)}
                          className="flex items-center gap-2"
                        >
                          <Cloud className="h-4 w-4 flex-shrink-0" />
                          <span className="truncate text-sm">{d.label}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : null}

                  {/* Section 1: Notebooks */}
                  {loadingCollections ? (
                    <div className="space-y-2 p-3">
                      <Skeleton className="h-8 w-full" />
                      <Skeleton className="h-8 w-full" />
                    </div>
                  ) : collectionsFailed ? (
                    <p className="p-3 text-sm text-destructive">
                      Notebooks konnten nicht geladen werden.
                    </p>
                  ) : collections.length > 0 ? (
                    <CommandGroup heading="Notebooks">
                      {collections.map((collection) => (
                        <CommandItem
                          key={collection.id}
                          value={collection.name}
                          onSelect={() => handleCollectionSelect(collection)}
                          className="flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="text-base flex-shrink-0">📓</span>
                            <span className="truncate text-sm">{collection.name}</span>
                          </div>
                          <div className="flex flex-shrink-0 items-center gap-1.5">
                            <MentionIndexingHint state={collection.indexingState} />
                            <Badge variant="secondary" className="text-xs">
                              {collection.documentCount}
                            </Badge>
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : null}

                  {/* Section 2: Recent Uploaded Documents */}
                  {loadingContent ? (
                    <div className="space-y-2 p-3">
                      <Skeleton className="h-8 w-full" />
                      <Skeleton className="h-8 w-full" />
                    </div>
                  ) : contentFailed ? (
                    <p className="p-3 text-sm text-destructive">
                      Dokumente konnten nicht geladen werden.
                    </p>
                  ) : ownDocs.own.length > 0 ? (
                    <CommandGroup heading="Letzte Dokumente">
                      {ownDocs.own.slice(0, 10).map((doc) => (
                        <CommandItem
                          key={doc.id}
                          value={doc.title}
                          onSelect={() => handleUserDocumentSelect(doc.id, doc.title)}
                          className="flex items-center gap-2"
                        >
                          <span className="text-base flex-shrink-0">📄</span>
                          <span className="truncate text-sm">{doc.title}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : null}

                  {/* Section 3: Saved Texts — same query as section 2, so its
                      failure is already reported there; no second error row. */}
                  {loadingContent || contentFailed ? null : ownTexts.own.length > 0 ? (
                    <CommandGroup heading="Gespeicherte Texte">
                      {ownTexts.own.slice(0, 10).map((text) => (
                        <CommandItem
                          key={text.id}
                          value={text.title}
                          onSelect={() => handleUserTextSelect(text.id, text.title)}
                          className="flex items-center gap-2"
                        >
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
                  ) : null}

                  {/* Section 3b: files and texts others shared into the user's
                      Projekte — a group of their own, so the long own list
                      cannot push them out of the cut. */}
                  {loadingContent || contentFailed ? null : sharedItems.length > 0 ? (
                    <CommandGroup heading="Aus deinen Projekten">
                      {sharedItems.slice(0, 10).map((item) => (
                        <CommandItem
                          key={item.id}
                          value={item.title}
                          onSelect={() =>
                            'documentType' in item
                              ? handleUserTextSelect(item.id, item.title)
                              : handleUserDocumentSelect(item.id, item.title)
                          }
                          className="flex items-center gap-2"
                        >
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
                  ) : null}

                  {/* Section 4: Collaborative Documents */}
                  {collabDocs.length > 0 ? (
                    <CommandGroup heading="Kollaborative Dokumente">
                      {collabDocs.map((doc) => (
                        <CommandItem
                          key={doc.identifier}
                          value={doc.title}
                          onSelect={() =>
                            handleCollabDocSelect(doc.identifier, doc.mention, doc.title)
                          }
                          className="flex items-center gap-2"
                        >
                          <span className="text-base flex-shrink-0">📝</span>
                          <span className="truncate text-sm">{doc.title}</span>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : null}
                </>
              ) : (
                <>
                  <CommandGroup heading={selectedCollection?.name}>
                    <CommandItem onSelect={handleBack} className="text-foreground-muted">
                      <span className="mr-2">←</span> Zurück
                    </CommandItem>
                  </CommandGroup>

                  {searchQuery && searchResults.length > 0 ? (
                    <CommandGroup heading="Suchergebnisse">
                      {searchResults.map((result) => (
                        <CommandItem
                          key={result.documentId}
                          value={result.title}
                          onSelect={() => handleSearchResultSelect(result)}
                          className="flex flex-col items-start gap-0.5"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-base">📄</span>
                            <span className="text-sm font-medium">{result.title}</span>
                          </div>
                          {result.excerpt && (
                            <span className="ml-7 line-clamp-1 text-xs text-foreground-muted">
                              {result.excerpt}
                            </span>
                          )}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  ) : (
                    <CommandGroup heading="Dokumente">
                      {selectedCollection?.documents.map((doc) => (
                        <CommandItem
                          key={doc.id}
                          value={doc.title}
                          onSelect={() => handleDocumentSelect(doc.id, doc.title)}
                          className="flex items-center gap-2"
                        >
                          <span className="text-base">📄</span>
                          <div className="min-w-0 flex-1">
                            <span className="truncate text-sm">{doc.title}</span>
                            {doc.pageCount && (
                              <span className="ml-2 text-xs text-foreground-muted">
                                · {doc.pageCount} Seiten
                              </span>
                            )}
                          </div>
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  )}
                </>
              )}
              <CommandEmpty>Keine Ergebnisse gefunden</CommandEmpty>
            </ScrollArea>
          </CommandList>
        </Command>
      </div>
    </MentionFloatingPanel>
  );
}
