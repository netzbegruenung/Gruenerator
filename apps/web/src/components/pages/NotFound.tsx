import { Button } from '@gruenerator/ui';
import { Link } from 'react-router-dom';

import { FaHome } from '@/config/shellIcons.generated';

const NotFound = () => {
  return (
    <div className="not-found-container">
      {/* The server answers every path with the app shell and status 200, so
          this tag is the only signal that keeps unknown URLs out of search
          indexes. React hoists it into <head> and removes it on unmount. */}
      <meta name="robots" content="noindex" />
      <div className="not-found-content">
        <h1>404</h1>
        <h2>Seite nicht gefunden</h2>
        <p>
          Ups! Diese Seite scheint nicht zu existieren. Vielleicht wurde sie verschoben oder
          gelöscht.
        </p>
        <Button variant="brand" size="brand" asChild>
          <Link to="/">
            <FaHome /> Zurück zur Startseite
          </Link>
        </Button>
      </div>
    </div>
  );
};

export default NotFound;
