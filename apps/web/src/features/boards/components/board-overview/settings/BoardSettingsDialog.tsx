import { memo } from 'react';

import { SettingsDialog } from '../../../../../components/common/SettingsDialog';

import { DangerZoneSection } from './DangerZoneSection';
import { FieldsSection } from './FieldsSection';
import { GeneralSection } from './GeneralSection';
import { ShareSection } from './ShareSection';
import { ViewsSection } from './ViewsSection';

import type { BoardView, Field, ViewLayout } from '../../../types';

export type BoardSettingsSection = 'general' | 'fields' | 'views' | 'share' | 'danger';

const SECTIONS: readonly { id: BoardSettingsSection; label: string; description: string }[] = [
  { id: 'general', label: 'Allgemein', description: 'Name und Beschreibung dieses Boards.' },
  {
    id: 'fields',
    label: 'Felder',
    description:
      'Spalten dieses Boards. Systemfelder sind gesperrt; Auswahlfelder haben benannte, farbige Optionen.',
  },
  {
    id: 'views',
    label: 'Ansichten',
    description:
      'Verschiedene Darstellungen derselben Karten. Jedes Layout kann nur einmal vorkommen.',
  },
  { id: 'share', label: 'Teilen', description: 'Verwalte, wer auf dieses Board zugreifen kann.' },
  { id: 'danger', label: 'Gefahrenzone', description: 'Archivieren, duplizieren oder löschen.' },
];

interface BoardSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  section: BoardSettingsSection;
  onSectionChange: (section: BoardSettingsSection) => void;

  boardId: string;
  boardTitle: string;
  description: string;
  isArchived: boolean;

  fields: Field[];
  views: BoardView[];
  addField: (field: Field) => void;
  updateField: (fieldId: string, updates: Partial<Field>) => void;
  removeField: (fieldId: string) => void;
  onAddView: (layout: ViewLayout) => void;
  onRemoveView: (viewId: string) => void;

  onRename: (title: string) => void;
  onSaveDescription: (value: string) => void;
  onArchiveToggle: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

/**
 * Board-Einstellungen im selben Dialog wie die Projekteinstellungen. Gerendert
 * im Board, damit der schon geladene Yjs-Zustand wiederverwendet wird (keine
 * zweite Collab-Verbindung).
 */
export const BoardSettingsDialog = memo(function BoardSettingsDialog({
  open,
  onOpenChange,
  section,
  onSectionChange,
  boardId,
  description,
  isArchived,
  fields,
  views,
  addField,
  updateField,
  removeField,
  onAddView,
  onRemoveView,
  boardTitle,
  onRename,
  onSaveDescription,
  onArchiveToggle,
  onDuplicate,
  onDelete,
}: BoardSettingsDialogProps) {
  const current = SECTIONS.find((s) => s.id === section);

  return (
    <SettingsDialog
      open={open}
      onOpenChange={onOpenChange}
      groups={[{ label: boardTitle, items: SECTIONS }]}
      active={section}
      onSection={onSectionChange}
      description={
        <p className="m-0 mb-3 text-[13.5px] text-muted-foreground">{current?.description}</p>
      }
    >
      {section === 'general' && (
        <GeneralSection
          boardTitle={boardTitle}
          description={description}
          onRename={onRename}
          onSaveDescription={onSaveDescription}
        />
      )}
      {section === 'fields' && (
        <FieldsSection
          fields={fields}
          addField={addField}
          updateField={updateField}
          removeField={removeField}
        />
      )}
      {section === 'views' && (
        <ViewsSection views={views} onAddView={onAddView} onRemoveView={onRemoveView} />
      )}
      {section === 'share' && <ShareSection boardId={boardId} />}
      {section === 'danger' && (
        <DangerZoneSection
          isArchived={isArchived}
          onArchiveToggle={onArchiveToggle}
          onDuplicate={onDuplicate}
          onDelete={onDelete}
        />
      )}
    </SettingsDialog>
  );
});
