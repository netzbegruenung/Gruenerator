import { type DocumentContent } from '@gruenerator/contracts';
import { ApiError, getContractsClient } from '@gruenerator/shared/api';
import { Button } from '@gruenerator/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PiDownloadSimple, PiFilePdf } from 'react-icons/pi';
import { useParams, useNavigate } from 'react-router-dom';
import remarkGfm from 'remark-gfm';
import { toast } from 'sonner';

import { Markdown } from '../../components/common/Markdown';
import ErrorBoundary from '../../components/ErrorBoundary';
import { useDocumentTitle } from '../../components/hooks/useDocumentTitle';
import { resolveApiAssetUrl } from '../../utils/platform';
import { createPdfDocumentFromUpload, openPdfErrorMessage } from '../docs/openPdfInEditor';

const REMARK_PLUGINS = [remarkGfm];

/** Extracted text is Markdown (headings, page markers, tables from spreadsheets). */
const TEXT_CLASSES =
  'bg-background p-lg rounded-lg border border-grey-200 dark:border-grey-700 text-[0.95rem] leading-relaxed text-foreground break-words max-h-[600px] overflow-y-auto max-md:p-md max-md:max-h-[400px] max-[480px]:max-h-[300px] ' +
  '[&_h1]:text-xl [&_h1]:font-semibold [&_h1]:mt-lg [&_h1]:mb-sm [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:mt-lg [&_h2]:mb-sm [&_h3]:font-semibold [&_h3]:mt-md [&_h3]:mb-xs ' +
  '[&_p]:my-sm [&_ul]:list-disc [&_ul]:pl-lg [&_ol]:list-decimal [&_ol]:pl-lg ' +
  '[&_table]:my-md [&_table]:block [&_table]:overflow-x-auto [&_table]:border-collapse [&_th]:border [&_th]:border-grey-200 [&_th]:bg-background-alt [&_th]:px-sm [&_th]:py-xs [&_th]:text-left [&_td]:border [&_td]:border-grey-200 [&_td]:px-sm [&_td]:py-xs dark:[&_th]:border-grey-700 dark:[&_td]:border-grey-700';

const DocumentViewPage = () => {
  const { documentId } = useParams();
  const navigate = useNavigate();
  const [openingPdf, setOpeningPdf] = useState(false);

  const {
    data: document,
    isLoading,
    error,
  } = useQuery<DocumentContent, Error>({
    queryKey: ['document-content', documentId],
    queryFn: async () => {
      const res = await getContractsClient().documents.getContent({
        params: { id: documentId ?? '' },
      });
      if (res.status !== 200) {
        throw new ApiError(res.status, 'Fehler beim Laden des Dokuments');
      }
      return res.body.data;
    },
    enabled: Boolean(documentId),
  });

  useDocumentTitle(document?.title);

  const handleGoBack = () => {
    void navigate(-1);
  };

  const handleOpenInPdfEditor = async () => {
    if (!documentId) return;
    setOpeningPdf(true);
    try {
      void navigate(`/office/${await createPdfDocumentFromUpload(documentId)}`);
    } catch (err: unknown) {
      toast.error(openPdfErrorMessage(err));
      setOpeningPdf(false);
    }
  };

  const errorMessage = !documentId ? 'Keine Dokument-ID angegeben' : error ? error.message : null;

  if (isLoading) {
    return (
      <ErrorBoundary>
        <div className="container with-header">
          <div className="text-center p-2xl bg-background-alt rounded-lg shadow-sm border border-grey-200 dark:border-grey-700">
            <h2>Dokument wird geladen...</h2>
            <p>Bitte warten Sie einen Moment.</p>
          </div>
        </div>
      </ErrorBoundary>
    );
  }

  if (errorMessage) {
    return (
      <ErrorBoundary>
        <div className="container with-header">
          <div className="text-center p-2xl bg-background-alt rounded-lg shadow-sm border border-grey-200 dark:border-grey-700">
            <h2>Fehler beim Laden des Dokuments</h2>
            <p>{errorMessage}</p>
            <button onClick={handleGoBack} className="button-primary">
              Zurück
            </button>
          </div>
        </div>
      </ErrorBoundary>
    );
  }

  if (!document) {
    return (
      <ErrorBoundary>
        <div className="container with-header">
          <div className="text-center p-2xl bg-background-alt rounded-lg shadow-sm border border-grey-200 dark:border-grey-700">
            <h2>Dokument nicht gefunden</h2>
            <p>Das angeforderte Dokument konnte nicht gefunden werden.</p>
            <button onClick={handleGoBack} className="button-primary">
              Zurück
            </button>
          </div>
        </div>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <div className="container with-header">
        <div className="max-w-[1000px] mx-auto p-lg max-md:p-md max-[480px]:p-sm">
          <div className="mb-lg pb-lg border-b border-grey-200 dark:border-grey-700">
            <button
              onClick={handleGoBack}
              className="bg-none border-none text-[var(--primary)] text-base cursor-pointer p-sm max-sm:min-h-11 max-sm:inline-flex max-sm:items-center mb-md rounded-lg transition-all duration-200 hover:bg-hover-alt hover:scale-[1.01]"
            >
              ← Zurück
            </button>
            <h1 className="text-[1.8rem] font-semibold text-foreground-heading m-0 mb-md break-words max-md:text-[1.5rem] max-[480px]:text-[1.3rem]">
              {document.title}
            </h1>
            <div className="flex flex-wrap gap-md text-[0.9rem] text-grey-400 max-md:flex-col max-md:gap-sm">
              <span className="bg-background-alt py-xs px-sm rounded-lg border border-grey-200 dark:border-grey-700">
                Datei: {document.filename}
              </span>
              <span className="bg-background-alt py-xs px-sm rounded-lg border border-grey-200 dark:border-grey-700">
                Seiten: {document.page_count || 'Unbekannt'}
              </span>
              <span className="bg-background-alt py-xs px-sm rounded-lg border border-grey-200 dark:border-grey-700">
                Status: {document.status}
              </span>
              <span className="bg-background-alt py-xs px-sm rounded-lg border border-grey-200 dark:border-grey-700">
                Erstellt: {new Date(document.created_at).toLocaleDateString('de-DE')}
              </span>
            </div>
            {(document.has_pdf_original || document.has_original) && (
              <div className="mt-md flex flex-wrap gap-sm">
                {document.has_pdf_original && (
                  <Button disabled={openingPdf} onClick={() => void handleOpenInPdfEditor()}>
                    <PiFilePdf aria-hidden />
                    {openingPdf ? 'Wird geöffnet …' : 'Im PDF-Editor öffnen'}
                  </Button>
                )}
                {document.has_original && (
                  <Button asChild variant="outline">
                    {/* The browser opens it itself (cookie auth); PDFs and images inline, the rest downloads. */}
                    <a
                      href={resolveApiAssetUrl(
                        `/api/documents/${encodeURIComponent(document.id)}/original`
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <PiDownloadSimple aria-hidden />
                      Original öffnen
                    </a>
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="bg-background-alt p-lg rounded-lg shadow-sm border border-grey-200 dark:border-grey-700 max-md:p-md">
            <h3 className="text-[1.2rem] font-semibold text-foreground-heading m-0 mb-md">
              Dokumentinhalt
            </h3>
            {document.ocr_text ? (
              <Markdown
                className={TEXT_CLASSES}
                remarkPlugins={REMARK_PLUGINS}
                fallback={
                  <div className={`${TEXT_CLASSES} whitespace-pre-wrap`}>{document.ocr_text}</div>
                }
              >
                {document.ocr_text}
              </Markdown>
            ) : (
              <div className="text-center p-xl text-grey-400 italic [&_p]:m-0 [&_p]:mb-sm">
                <p>Für dieses Dokument ist noch kein Textinhalt verfügbar.</p>
                {document.status === 'pending' && (
                  <p>Das Dokument wird noch verarbeitet. Bitte versuchen Sie es später erneut.</p>
                )}
                {document.status === 'failed' && (
                  <p>Die Textextraktion für dieses Dokument ist fehlgeschlagen.</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </ErrorBoundary>
  );
};

export default DocumentViewPage;
