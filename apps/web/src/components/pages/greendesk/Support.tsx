import { canRequestFeedback, requestFeedback } from '@gruenerator/ui';

import { useAuthStore } from '../../../stores/authStore';

import DraftPage from './DraftPage';

const Support = () => {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return (
    <DraftPage title="Support">
      {isAuthenticated && canRequestFeedback() ? (
        <p>
          Schreib uns direkt hier, ein Anliegen je Problem.{' '}
          <button type="button" className="underline" onClick={() => requestFeedback()}>
            Support öffnen
          </button>
        </p>
      ) : (
        <p>Angemeldet erreichst du den Support direkt in Greendesk.</p>
      )}
      <p>Weitere Kontaktwege werden noch ergänzt.</p>
    </DraftPage>
  );
};

export default Support;
