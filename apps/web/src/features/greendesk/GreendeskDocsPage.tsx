import { DocsProvider, DocumentList } from '@gruenerator/docs';
import { Button, SectionHeader } from '@gruenerator/ui';
import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';

import withAuthRequired from '../../components/common/LoginRequired/withAuthRequired';
import PageContainer from '../../components/common/PageContainer';
import { useBoardsTyped } from '../../hooks/useBoardsTyped';
import { webAppDocsAdapter } from '../docs/docsAdapter';
import { useOfficeCreate } from '../docs/useOfficeCreate';

const Boards = () => {
  const { boards, isLoading, error } = useBoardsTyped();

  if (isLoading) {
    return (
      <p role="status" className="m-0 text-sm text-muted-foreground">
        Boards werden geladen…
      </p>
    );
  }
  if (error) {
    return (
      <p role="alert" className="m-0 text-sm text-red-700 dark:text-red-300">
        Die Boards konnten nicht geladen werden.
      </p>
    );
  }
  if (boards.length === 0) {
    return (
      <p className="m-0 text-sm text-muted-foreground">
        Noch keine Boards. Plane Aufgaben in Spalten, allein oder im Projekt.
      </p>
    );
  }
  return (
    <ul className="m-0 grid list-none grid-cols-1 gap-sm p-0 sm:grid-cols-2">
      {boards.map((board) => (
        <li key={board.id}>
          <Link
            to={`/boards/${board.id}`}
            className="block truncate rounded-lg border border-grey-200 p-md font-semibold text-foreground-heading no-underline hover:border-primary-500 dark:border-grey-700"
          >
            {board.title}
          </Link>
        </li>
      ))}
    </ul>
  );
};

const Overview = () => {
  const { createBlankSheet, createBlankPresentation, createBlankBoard } = useOfficeCreate();

  return (
    <div className="flex flex-col gap-xl">
      <div className="flex flex-wrap justify-end gap-sm">
        <Button variant="outline" onClick={() => void createBlankSheet()}>
          <Plus aria-hidden="true" className="mr-xs h-4 w-4" />
          Neue Tabelle
        </Button>
        <Button variant="outline" onClick={() => void createBlankPresentation()}>
          <Plus aria-hidden="true" className="mr-xs h-4 w-4" />
          Neue Präsentation
        </Button>
        <Button variant="outline" onClick={() => createBlankBoard()}>
          <Plus aria-hidden="true" className="mr-xs h-4 w-4" />
          Neues Board
        </Button>
      </div>
      <DocumentList />
      <section>
        <SectionHeader title="Boards" />
        <Boards />
      </section>
    </div>
  );
};

/** `/docs`: the overview of documents, tables, presentations and boards. The Grünerator has its Workplace. */
const GreendeskDocsPage = () => (
  <PageContainer
    title="Dokumente"
    subtitle="Deine Dokumente, Tabellen, Präsentationen und Boards und die, die mit dir geteilt sind."
  >
    <DocsProvider adapter={webAppDocsAdapter}>
      <Overview />
    </DocsProvider>
  </PageContainer>
);

export default withAuthRequired(GreendeskDocsPage, { title: 'Dokumente' });
