import { buildNotebookSlug } from '@gruenerator/shared/utils';
import {
  Button,
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
  SectionHeader,
} from '@gruenerator/ui';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../components/common/PageContainer';
import { useSharedNotebookCollections } from '../notebook/hooks/useSharedNotebookCollections';
import { useNotebookCollections } from '../profile/hooks/useProfileData';

import type { NotebookCollection } from '../../types/notebook';

const NotebookLinks = ({ notebooks }: { notebooks: readonly NotebookCollection[] }) => (
  <ul className="m-0 grid list-none grid-cols-1 gap-sm p-0 sm:grid-cols-2">
    {notebooks.map((notebook) => (
      <li key={notebook.id}>
        <Link
          to={`/notebooks/${
            notebook.slug_suffix
              ? buildNotebookSlug(notebook.name, notebook.slug_suffix)
              : notebook.id
          }`}
          className="block rounded-lg border border-grey-200 p-md no-underline hover:border-primary-500 dark:border-grey-700"
        >
          <span className="block truncate font-semibold text-foreground-heading">
            {notebook.name}
          </span>
          {notebook.description && (
            <span className="block truncate text-sm text-muted-foreground">
              {notebook.description}
            </span>
          )}
        </Link>
      </li>
    ))}
  </ul>
);

/** `/notebooks`: own and shared notebooks. The Grünerator lists them in its Marktplatz instead. */
const GreendeskNotebooksPage = () => {
  const { query: own } = useNotebookCollections({ isActive: true });
  const shared = useSharedNotebookCollections();
  const ownNotebooks = own.data ?? [];
  const sharedNotebooks = shared.data ?? [];

  return (
    <PageContainer title="Notebooks" subtitle="Quellen sammeln und befragen.">
      <div className="flex flex-col gap-lg">
        <div className="flex justify-end">
          <Button asChild variant="brand">
            <Link to="/notebooks/neu">
              <Plus aria-hidden="true" className="mr-xs h-4 w-4" />
              Neues Notebook
            </Link>
          </Button>
        </div>

        {own.isPending ? (
          <p role="status" className="m-0 text-center text-sm text-muted-foreground">
            Notebooks werden geladen…
          </p>
        ) : own.isError ? (
          <p role="alert" className="m-0 text-center text-sm text-red-700 dark:text-red-300">
            Die Notebooks ließen sich nicht laden.
          </p>
        ) : ownNotebooks.length > 0 ? (
          <NotebookLinks notebooks={ownNotebooks} />
        ) : (
          <Empty>
            <EmptyHeader>
              <EmptyTitle>Noch keine Notebooks</EmptyTitle>
              <EmptyDescription>Lege eines an und füge deine Quellen hinzu.</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}

        {sharedNotebooks.length > 0 && (
          <section>
            <SectionHeader title="Mit dir geteilt" />
            <NotebookLinks notebooks={sharedNotebooks} />
          </section>
        )}
      </div>
    </PageContainer>
  );
};

export default withAuthRequired(GreendeskNotebooksPage, { title: 'Notebooks' });
