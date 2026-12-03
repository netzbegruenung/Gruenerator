import { useState, useRef, useEffect } from 'react';
import { HiX, HiExclamationCircle, HiTrash } from 'react-icons/hi';

import Spinner from './Spinner';

import type React from 'react';

/**
 * BulkDeleteConfirmModal component - provides safe confirmation for bulk delete operations
 * @param {Object} props
 * @param {boolean} props.isOpen - Whether modal is open
 * @param {Function} props.onClose - Close modal callback
 * @param {Function} props.onConfirm - Confirm deletion callback
 * @param {number} props.itemCount - Number of items to be deleted
 * @param {string} props.itemType - Type of items being deleted (for display)
 * @param {boolean} props.isDeleting - Whether deletion is in progress
 * @returns {JSX.Element|null} Confirmation modal or null if not open
 */
interface BulkDeleteConfirmModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  itemCount: number;
  itemType?: string;
  isDeleting?: boolean;
}

const BulkDeleteConfirmModal = ({
  isOpen,
  onClose,
  onConfirm,
  itemCount,
  itemType = 'Elemente',
  isDeleting = false,
}: BulkDeleteConfirmModalProps) => {
  const modalRef = useRef<HTMLDivElement>(null);
  const [confirmText, setConfirmText] = useState('');

  const isConfirmValid = confirmText.trim().toLowerCase() === 'löschen';

  // Reset the confirmation text each time the modal opens. The input itself uses
  // autoFocus (below) instead of a setTimeout focus — more reliable than racing
  // the portal mount, which the old 100ms timeout was working around.
  useEffect(() => {
    // Reset the field as a reaction to the modal opening (isOpen toggle), not a
    // render-derived value.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isOpen) setConfirmText('');
  }, [isOpen]);

  if (!isOpen) return null;

  const handleOverlayClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget && !isDeleting) {
      onClose();
    }
  };

  const handleConfirm = () => {
    if (isConfirmValid && !isDeleting) {
      onConfirm();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && isConfirmValid && !isDeleting) {
      handleConfirm();
    } else if (e.key === 'Escape' && !isDeleting) {
      onClose();
    }
  };

  const getItemTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      document: 'Dokument',
      documents: 'Dokumente',
      text: 'Text',
      texts: 'Texte',
      notebook: 'Notebook',
      qas: 'Notebooks',
      template: 'Vorlage',
      templates: 'Vorlagen',
    };
    return labels[type] || type;
  };

  const getSingularType = () => {
    const singular: Record<string, string> = {
      documents: 'document',
      texts: 'text',
      qas: 'notebook',
      templates: 'template',
    };
    return singular[itemType] || itemType;
  };

  const displayType =
    itemCount === 1 ? getItemTypeLabel(getSingularType()) : getItemTypeLabel(itemType);

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- Hintergrund schließt per Klick, Escape schließt bereits über das Eingabefeld (handleKeyDown unten)
    <div className="citation-modal-overlay" onClick={handleOverlayClick}>
      {/* eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- fängt nur den Klick ab, damit er nicht den Hintergrund schließt */}
      <div
        className="citation-modal bulk-delete-modal"
        ref={modalRef}
        onClick={(e: React.MouseEvent) => e.stopPropagation()}
      >
        <div className="citation-modal-header">
          <div className="bulk-delete-modal-title">
            <HiExclamationCircle className="bulk-delete-warning-icon" />
            <h4>Bulk-Löschen bestätigen</h4>
          </div>
          <button
            className="citation-modal-close"
            onClick={onClose}
            aria-label="Schließen"
            disabled={isDeleting}
          >
            <HiX />
          </button>
        </div>

        <div className="citation-modal-content bulk-delete-content">
          {/* Warning Section */}
          <div className="bulk-delete-warning">
            <div className="bulk-delete-warning-text">
              <p>
                <strong>Achtung:</strong> Du bist dabei,{' '}
                <strong>
                  {itemCount} {displayType}
                </strong>{' '}
                zu löschen.
              </p>
              <p>
                Diese Aktion kann <strong>nicht rückgängig gemacht werden</strong> und alle Daten
                gehen dauerhaft verloren.
              </p>
            </div>
          </div>

          {/* Confirmation Input Section */}
          <div className="bulk-delete-confirmation">
            <label className="bulk-delete-confirmation-label" htmlFor="bulk-delete-confirm-input">
              Um fortzufahren, gib <strong>"löschen"</strong> ein:
            </label>
            <input
              id="bulk-delete-confirm-input"

              // eslint-disable-next-line jsx-a11y/no-autofocus -- inside the confirm dialog, opened by the user
              autoFocus
              type="text"
              className={`form-input bulk-delete-confirmation-input ${isConfirmValid ? 'valid' : ''}`}
              value={confirmText}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setConfirmText(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="löschen"
              disabled={isDeleting}
              autoComplete="off"
            />
            {confirmText && !isConfirmValid && (
              <div className="bulk-delete-hint">
                Gib genau "löschen" ein (ohne Anführungszeichen)
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="bulk-delete-actions">
            <button className="bulk-delete-cancel-button" onClick={onClose} disabled={isDeleting}>
              Abbrechen
            </button>
            <button
              className={`bulk-delete-confirm-button ${isConfirmValid ? 'enabled' : 'disabled'}`}
              onClick={handleConfirm}
              disabled={!isConfirmValid || isDeleting}
            >
              {isDeleting ? (
                <>
                  <Spinner size="small" />
                  Lösche...
                </>
              ) : (
                <>
                  <HiTrash />
                  {itemCount} {displayType} löschen
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BulkDeleteConfirmModal;
