import { lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';

import { SHOW_SHAREPIC_STUDIO } from '../../config/featureFlags';

import { useOfficeCreate } from './useOfficeCreate';
import { useOfficeTemplates } from './useOfficeTemplates';

const LazyTemplateGalleryModal = lazy(() => import('./TemplateGalleryModal'));

/**
 * The template gallery of the Workplace: documents, boards, sheets, slides, the
 * person's own templates and the Sharepic-Vorlagen. Needs a `DocsProvider` above it.
 */
export function OfficeTemplateGallery({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const create = useOfficeCreate();
  const pick = useOfficeTemplates();
  // Every choice opens an editor, which unmounts the page with the gallery. It must
  // not close itself first: the create hooks live here, and `mutate` drops its
  // `onSuccess` once its component is gone.

  return (
    <Suspense fallback={null}>
      <LazyTemplateGalleryModal
        onClose={onClose}
        onCreateBlank={(kind) => {
          if (kind === 'doc') void create.createBlankDocument();
          else if (kind === 'board') create.createBlankBoard();
          else if (kind === 'sheet') void create.createBlankSheet();
          else if (kind === 'sharepic') void navigate('/studio/sharepic/neu?format=post-portrait');
          else void create.createBlankPresentation();
        }}
        onSelectDocTemplate={(id) => void pick.selectDocTemplate(id)}
        onSelectBoardTemplate={pick.selectBoardTemplate}
        onSelectSheetTemplate={(id) => void pick.selectSheetTemplate(id)}
        onSelectPresentationTemplate={(id) => void pick.selectPresentationTemplate(id)}
        onSelectUserTemplate={(tpl) => void pick.selectUserTemplate(tpl)}
        sharepicEnabled={SHOW_SHAREPIC_STUDIO}
        onSelectSharepicTemplate={(id) => void navigate(`/studio/vorlage/${id}`)}
      />
    </Suspense>
  );
}
