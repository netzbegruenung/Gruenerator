import { type ReactNode } from 'react';
import { Link } from 'react-router-dom';

/** Frame of Greendesk's legal pages until the real texts exist. */
const DraftPage = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="mx-auto flex w-full max-w-[42rem] flex-col gap-md px-6 py-8">
    <p className="m-0">
      <Link to="/" className="underline">
        Zur Startseite
      </Link>
    </p>
    <h1 className="m-0">{title}</h1>
    <p
      role="note"
      className="m-0 rounded-md border-2 border-dashed border-grey-500 p-md font-semibold"
    >
      Entwurf, noch nicht gültig
    </p>
    {children}
  </div>
);

export default DraftPage;
