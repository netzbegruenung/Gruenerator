import { useCallback, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { FiFileText } from 'react-icons/fi';
import { useNavigate } from 'react-router-dom';

import { OfficeActionPill } from '../workplace/components/ToolsSection';

import { webAppDocsAdapter } from './docsAdapter';

const TOO_LARGE = 'Die Datei ist zu groß (höchstens 50 MB).';
const GENERIC_ERROR = 'Das PDF konnte nicht geöffnet werden.';

async function failureMessage(response: Response): Promise<string> {
  if (response.status === 413) return TOO_LARGE;
  if (response.status === 422) {
    const body: unknown = await response.json().catch(() => null);
    if (body && typeof body === 'object' && 'error' in body && typeof body.error === 'string') {
      return body.error;
    }
  }
  return GENERIC_ERROR;
}

/** Uploads a PDF to the PDF-Editor and resolves with the new document id; throws a user-facing message. */
export async function uploadPdf(file: File): Promise<string> {
  const body = new FormData();
  body.append('file', file);
  let response: Response;
  try {
    response = await webAppDocsAdapter.fetch(`${webAppDocsAdapter.getApiBaseUrl()}/pdf-documents`, {
      method: 'POST',
      body,
    });
  } catch {
    throw new Error(GENERIC_ERROR);
  }
  if (!response.ok) throw new Error(await failureMessage(response));
  const data: unknown = await response.json();
  const id =
    data && typeof data === 'object' && 'id' in data && typeof data.id === 'string'
      ? data.id
      : null;
  if (!id) throw new Error(GENERIC_ERROR);
  return id;
}

/** Uploads a PDF to the PDF-Editor and navigates to it; `open` also serves drag & drop. */
export function usePdfUpload() {
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);

  const open = useCallback(
    async (file: File) => {
      setUploading(true);
      try {
        void navigate(`/office/${await uploadPdf(file)}`);
      } catch (error) {
        const message = error instanceof Error && error.message ? error.message : GENERIC_ERROR;
        const { toast } = await import('sonner');
        toast.error(message);
      } finally {
        setUploading(false);
      }
    },
    [navigate]
  );

  return { open, uploading };
}

/** Wraps the page: dropping a PDF anywhere on it opens it. */
export function PdfDropZone({
  onFile,
  children,
}: {
  onFile: (file: File) => void;
  children: ReactNode;
}) {
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');
  return (
    // Drag target only; the keyboard path is the "PDF öffnen" button.
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onDragOver={(e) => {
        if (hasFiles(e)) e.preventDefault();
      }}
      onDrop={(e) => {
        const file = Array.from(e.dataTransfer.files).find((f) => f.type === 'application/pdf');
        if (!file) return;
        e.preventDefault();
        onFile(file);
      }}
    >
      {children}
    </div>
  );
}

/** The "PDF öffnen" pill for the office action strip (same style as "Leere Präsentation"). */
export function OpenPdfPill({
  onFile,
  uploading,
}: {
  onFile: (file: File) => void;
  uploading: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/pdf"
        aria-label="PDF öffnen"
        className="sr-only"
        tabIndex={-1}
        disabled={uploading}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <OfficeActionPill
        styleKey="office"
        icon={FiFileText}
        title={uploading ? 'PDF wird geladen …' : 'PDF öffnen'}
        disabled={uploading}
        onClick={() => input.current?.click()}
      />
    </>
  );
}
