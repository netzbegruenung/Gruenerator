import { Button } from '@gruenerator/ui';
import { Link, Navigate } from 'react-router-dom';

import { useAuthBootstrap } from '../../hooks/useAuthBootstrapped';
import { homePath } from '../../utils/startpage';

import { GreendeskLegalLinks } from './GreendeskAuthActions';

const Welcome = () => (
  <div className="flex min-h-dvh flex-col bg-[#f4f8fb] px-6 py-8 font-[Raleway,sans-serif] text-[#12344d] sm:px-12 dark:bg-[#0f1c26] dark:text-[#e3eef6]">
    <p className="m-0 text-xl font-bold">Greendesk</p>
    <div className="flex max-w-2xl flex-1 flex-col justify-center gap-4">
      <h1 className="m-0 font-[Raleway,sans-serif] text-5xl font-bold text-[#1f5f8b] sm:text-7xl dark:text-[#8cc4ea]">
        Hello World
      </h1>
      <p className="m-0 text-lg leading-relaxed">
        Hier entsteht Greendesk, der Arbeitsplatz für Vereine und Verbände: mit Chat, Dokumenten,
        Projekten und Notebooks.
      </p>
      <div className="flex flex-wrap gap-sm">
        <Button asChild variant="brand" size="lg">
          <Link to="/login">Anmelden</Link>
        </Button>
        <Button asChild variant="brand-outline" size="lg">
          <Link to="/register">Konto erstellen</Link>
        </Button>
      </div>
    </div>
    <GreendeskLegalLinks />
  </div>
);

/** Signed-in people have no use for the welcome page. */
const GreendeskStartPage = () => {
  const { isAuthenticated } = useAuthBootstrap();
  return isAuthenticated ? <Navigate to={homePath()} replace /> : <Welcome />;
};

export default GreendeskStartPage;
