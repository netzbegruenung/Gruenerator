import { DocsProvider, DocumentList } from '@gruenerator/docs';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../components/common/PageContainer';
import { webAppDocsAdapter } from '../docs/docsAdapter';

/** `/docs`: the document overview. The Grünerator lists documents in its Workplace instead. */
const GreendeskDocsPage = () => (
  <PageContainer title="Dokumente" subtitle="Deine Dokumente und die, die mit dir geteilt sind.">
    <DocsProvider adapter={webAppDocsAdapter}>
      <DocumentList />
    </DocsProvider>
  </PageContainer>
);

export default withAuthRequired(GreendeskDocsPage, { title: 'Dokumente' });
